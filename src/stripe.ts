/**
 * Optional seller integration. Only import on a trusted merchant server.
 * Stripe's SDK, credentials, confirmation and webhook handling stay with the seller.
 */
import type Stripe from 'stripe';
import { isDeepStrictEqual } from 'node:util';
import { type OrderBook, type Ticket, type MerchantResult } from './book.js';
import { type Delivery } from './checkout/delivery.js';
import { type Terms, type Quote, quoteSchema, verifiedTerms, fingerprint } from './checkout/terms.js';
import { ensure } from './types.js';
import { digest } from './vault.js';

export type Offer = Omit<Quote, 'terms'> & { terms: Omit<Terms, 'paymentLabel'> };
export type SavedCard = {
  customer: string;
  paymentMethod: string;
  /** The merchant holds prior, specific off-session consent for this use. */
  offSessionConsent: true;
  /** This is a one-time sale. No subscription or automatic renewal is created. */
  oneTime: true;
};
export interface Settlement {
  book: OrderBook;
  mode: 'test' | 'live';
  webhookSecret: string;
  /** Revalidate the buyer's account, exact price, stock, terms and saved method on each call. */
  authorize: (account: string, offer: Offer) => Promise<SavedCard | null>;
  /** Use the same license and order IDs for every delivery of a given payment reference. */
  deliver: (ticket: Ticket, receipt: { charge: string; live: boolean }) => Promise<Delivery>;
}
const binding = (customer: string, method: string) => digest(JSON.stringify([customer, method]));
const supported = new Set(['USD', 'CAD', 'EUR', 'GBP', 'CHF', 'AUD', 'NZD', 'DKK', 'NOK', 'SEK']);
function samePayment(pi: Stripe.PaymentIntent, ticket: Ticket, live: boolean) {
  const { quote, reference } = ticket;
  const { amount, currency } = quote.terms.total;
  return (
    pi.id === reference &&
    pi.livemode === live &&
    pi.confirmation_method === 'manual' &&
    pi.amount === amount &&
    pi.currency === currency.toLowerCase() &&
    typeof pi.customer === 'string' &&
    typeof pi.payment_method === 'string' &&
    ticket.binding === binding(pi.customer, pi.payment_method) &&
    pi.metadata.buyfont_quote === quote.id &&
    pi.metadata.buyfont_terms === fingerprint(quote.terms)
  );
}

// Only one-time, final, already-taxed quotes with a previously authorized card.
// The first payment request is a reservation. Only a verified success event can issue files.
export function stripePayments(stripe: Stripe, options: Settlement) {
  const { book, mode, webhookSecret, authorize, deliver } = options;
  ensure(
    (mode === 'test' || mode === 'live') && !!webhookSecret,
    'Explicit mode and webhook secret required.',
  );
  const live = mode === 'live';
  const status = async (account: string, id: string) => book.status(account, id);
  async function cardFor(account: string, offer: Offer) {
    const approved = await authorize(account, structuredClone(offer));
    ensure(
      approved?.offSessionConsent === true && approved.oneTime === true,
      'No existing payment authorization for a one-time order.',
    );
    const { customer, paymentMethod } = approved;
    const pm = await stripe.paymentMethods.retrieve(paymentMethod);
    ensure(
      pm.id === paymentMethod &&
        pm.customer === customer &&
        pm.livemode === live &&
        pm.type === 'card' &&
        pm.card &&
        /^\d{4}$/.test(pm.card.last4),
      'Check the authorized customer and card.',
    );
    const brand = pm.card.brand;
    const label =
      (live ? '' : 'Test · ') +
      brand.charAt(0).toUpperCase() +
      brand.slice(1) +
      ' ending ' +
      pm.card.last4;
    return { paymentMethod, customer, label };
  }
  async function prepare(account: string, draft: Offer) {
    const offer = structuredClone(draft);
    const { label, customer, paymentMethod } = await cardFor(account, offer);
    const terms = verifiedTerms({ ...offer.terms, paymentLabel: label });
    const quote = quoteSchema.parse({ ...offer, terms });
    const { amount, currency } = terms.total;
    ensure(supported.has(currency) && amount <= 99999999, 'Unsupported currency or total.');
    ensure(Date.parse(quote.expiresAt) > Date.now(), 'Offer expired.');
    const pi = await stripe.paymentIntents.create(
      {
        amount,
        currency: currency.toLowerCase(),
        customer,
        payment_method: paymentMethod,
        confirmation_method: 'manual',
        capture_method: 'automatic',
        confirm: false,
        metadata: { buyfont_quote: quote.id, buyfont_terms: fingerprint(terms) },
      },
      { idempotencyKey: 'buyfont-prepare-' + quote.id },
    );
    const ticket = { account, quote, reference: pi.id, binding: binding(customer, paymentMethod) };
    ensure(
      pi.status === 'requires_confirmation' && samePayment(pi, ticket, live),
      'Cannot prepare this payment.',
    );
    book.offer(ticket);
    return quote;
  }

  async function current(account: string, id: string) {
    const ticket = book.lookup(account, id);
    if (!ticket || book.status(account, id) || Date.parse(ticket.quote.expiresAt) <= Date.now())
      return null;
    const { paymentLabel, ...terms } = ticket.quote.terms;
    const method = await cardFor(account, { ...ticket.quote, terms });
    if (
      method.label !== paymentLabel ||
      ticket.binding !== binding(method.customer, method.paymentMethod)
    )
      return null;
    const pi = await stripe.paymentIntents.retrieve(ticket.reference);
    if (pi.status !== 'requires_confirmation' || !samePayment(pi, ticket, live)) return null;
    return ticket.quote;
  }
  async function issueOnce(account: string, quote: Quote, key: string): Promise<MerchantResult> {
    const earlier = book.status(account, quote.id);
    if (earlier) {
      ensure(isDeepStrictEqual(book.lookup(account, quote.id)?.quote, quote), 'Quote changed.');
      return earlier;
    }
    const checked = await current(account, quote.id);
    ensure(checked && isDeepStrictEqual(checked, quote), 'Recheck this payment.');
    const ticket = book.reserve(account, checked, key);
    if (ticket) {
      // Never create a second intent or repeat confirmation on an uncertain result.
      // The seller processes a verified webhook even if the caller disconnects.
      const pi = await stripe.paymentIntents.confirm(
        ticket.reference,
        { off_session: true },
        {
          idempotencyKey: key,
          maxNetworkRetries: 0,
        },
      );
      if (pi.status === 'requires_action') book.attention(ticket.reference, 'authentication_required');
      else if (pi.status === 'requires_payment_method' || pi.status === 'canceled')
        book.attention(ticket.reference, 'payment_failed');
      else if (!samePayment(pi, ticket, live)) book.attention(ticket.reference, 'seller_review');
    }
    return book.status(account, quote.id) ?? { status: 'processing' };
  }
  async function webhook(
    payload: Buffer,
    signature: string,
  ): Promise<'ignored' | 'attention' | 'issued'> {
    const event = stripe.webhooks.constructEvent(payload, signature, webhookSecret);
    ensure(event.livemode === live && !event.account, 'Event belongs to another payment environment.');
    if (
      event.type !== 'payment_intent.succeeded' &&
      event.type !== 'payment_intent.payment_failed' &&
      event.type !== 'payment_intent.requires_action' &&
      event.type !== 'payment_intent.canceled'
    )
      return 'ignored';
    const ref = event.data.object.id;
    const ticket = book.pending(ref);
    if (!ticket) return 'ignored';
    if (event.type !== 'payment_intent.succeeded') {
      const authenticate =
        event.type === 'payment_intent.requires_action' ||
        event.data.object.last_payment_error?.code === 'authentication_required';
      book.attention(ref, authenticate ? 'authentication_required' : 'payment_failed');
      return 'attention';
    }
    // Re-read the current capture. Do not fulfill a stale event after a refund or dispute.
    const pi = await stripe.paymentIntents.retrieve(ref, { expand: ['latest_charge'] });
    const charge = pi.latest_charge;
    if (
      !samePayment(event.data.object, ticket, live) ||
      !samePayment(pi, ticket, live) ||
      pi.status !== 'succeeded' ||
      pi.amount_received !== pi.amount ||
      !charge ||
      typeof charge === 'string' ||
      !charge.paid ||
      !charge.captured ||
      charge.amount_captured !== pi.amount ||
      charge.amount_refunded !== 0 ||
      charge.disputed ||
      charge.currency !== pi.currency ||
      charge.payment_intent !== pi.id ||
      charge.customer !== pi.customer ||
      charge.payment_method !== pi.payment_method ||
      charge.livemode !== live
    ) {
      book.attention(ref, 'seller_review');
      return 'attention';
    }
    return book.issueOnce(ref, (current) => deliver(current, { charge: charge.id, live }));
  }
  return { prepare, current, status, issueOnce, webhook };
}
