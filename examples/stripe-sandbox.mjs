// Test-only reference shop. Supply an isolated Stripe sandbox SDK, a private
// order book and the signing secret for that sandbox's webhook destination.
import { randomUUID } from 'node:crypto';
import { merchantApi } from 'buyfont/merchant';
import { stripePayments } from 'buyfont/stripe';
import { manifest, sampleDelivery, sampleQuote } from './foundry.mjs';

export async function stripeTestFoundry(stripe, book, webhookSecret) {
  const test = await stripe.paymentMethods.retrieve('pm_card_visa');
  if (test.livemode !== false) throw new Error('Use an isolated test sandbox.');
  const customer = await stripe.customers.create({ description: 'Fictional Buyfont sandbox customer' });
  if (customer.livemode !== false) throw new Error('Test customer required.');
  const setup = await stripe.setupIntents.create({
    customer: customer.id,
    payment_method: 'pm_card_visa',
    usage: 'off_session',
    confirm: true,
    automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
  });
  if (
    setup.livemode !== false ||
    setup.status !== 'succeeded' ||
    typeof setup.payment_method !== 'string'
  )
    throw new Error('Sandbox card setup failed.');
  const accountId = 'test-account';
  const token = randomUUID();
  let deliveries = 0;
  const payments = stripePayments(stripe, {
    mode: 'test',
    book,
    webhookSecret,
    // This permission is only for a test fixture. In a real store check the customer's
    // prior consent, the current license price and your account's purchase policy here.
    async authorize(account, offer) {
      if (
        account !== accountId ||
        offer.terms.total.amount !== 6480 ||
        offer.terms.total.currency !== 'USD'
      )
        return null;
      return {
        customer: customer.id,
        paymentMethod: setup.payment_method,
        offSessionConsent: true,
        oneTime: true,
      };
    },
    async deliver({ quote }, receipt) {
      if (receipt.live) throw new Error('Test receipts only.');
      const delivery = await sampleDelivery(quote);
      deliveries++;
      return delivery;
    },
  });
  const handle = merchantApi(
    {
      authenticate: async (req) =>
        req.headers.get('authorization') === 'Bearer ' + token ? accountId : null,
      async quote(account, sku, scope) {
        const draft = sampleQuote(account, sku, scope);
        if (!draft) return null;
        const { paymentLabel: _, ...terms } = draft.terms;
        return payments.prepare(account, { ...draft, terms });
      },
      current: payments.current,
      status: payments.status,
      issueOnce: payments.issueOnce,
    },
    manifest,
  );
  return {
    token,
    handle,
    webhook: payments.webhook,
    count: () => deliveries,
    async testPayments() {
      const page = await stripe.paymentIntents.list({ customer: customer.id, limit: 10 });
      return page.data.map((p) => ({
        test: p.livemode === false,
        status: p.status,
        amount: p.amount_received,
        currency: p.currency,
      }));
    },
    close: async () => stripe.customers.del(customer.id),
  };
}
