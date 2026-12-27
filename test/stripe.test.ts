import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import Stripe from 'stripe';
import { isolated, sample } from './fixtures.js';
import { openOrderBook } from '../src/book.js';
import { stripePayments, type Offer } from '../src/stripe.js';
import type { Delivery } from '../src/checkout/delivery.js';
import { sampleDelivery } from '../examples/foundry.mjs';

const account = 'fixture-account';
async function setup(t: TestContext) {
  const secret = randomUUID();
  const directory = join(await isolated(t), 'merchant');
  const book = await openOrderBook(directory);
  t.after(() => book.close());
  const { paymentLabel: _, ...terms } = sample();
  terms.scope.family = 'Instrument Serif';
  terms.scope.styles = ['Regular'];
  const offer: Offer = {
    id: randomUUID(),
    expiresAt: new Date(Date.now() + 300000).toISOString(),
    terms,
  };
  const key = 'buyfont-' + offer.id;
  const sdk = new Stripe(randomUUID(), { maxNetworkRetries: 0 });
  const auth = {
    customer: 'cus_test',
    paymentMethod: 'pm_saved',
    offSessionConsent: true as const,
    oneTime: true as const,
  };
  let confirms = 0,
    deliveries = 0;
  const control = { consent: true, live: false, status: 'succeeded', lost: false };
  let response: Record<string, any>;
  const stub = {
    webhooks: sdk.webhooks,
    paymentMethods: {
      retrieve: async (id: string) => ({
        id,
        type: 'card',
        card: { brand: 'visa', last4: '4242' },
        customer: auth.customer,
        livemode: control.live,
      }),
    },
    paymentIntents: {
      create: async (input: Record<string, any>, options: Record<string, unknown>) => {
        assert.equal(input.confirm, false);
        assert.equal(input.confirmation_method, 'manual');
        assert.equal(options.idempotencyKey, 'buyfont-prepare-' + offer.id);
        assert.deepEqual(Object.keys(input.metadata).sort(), ['buyfont_quote', 'buyfont_terms']);
        assert.ok(!JSON.stringify(input).includes(offer.terms.scope.licensee));
        response = {
          ...input,
          id: 'pi_fixture',
          livemode: control.live,
          status: 'requires_confirmation',
        };
        return structuredClone(response);
      },
      retrieve: async () => structuredClone(response),
      confirm: async (id: string, params: Record<string, any>, options: Record<string, any>) => {
        confirms++;
        assert.equal(id, 'pi_fixture');
        assert.deepEqual(params, { off_session: true });
        assert.deepEqual(options, { idempotencyKey: key, maxNetworkRetries: 0 });
        Object.assign(response, {
          status: control.status,
          amount_received: response.amount,
          latest_charge: {
            id: 'ch_sample',
            payment_intent: id,
            customer: response.customer,
            payment_method: response.payment_method,
            paid: true,
            captured: true,
            amount_captured: response.amount,
            amount_refunded: 0,
            disputed: false,
            currency: response.currency,
            livemode: false,
          },
        });
        if (control.lost) throw new Error('Disconnected');
        return structuredClone(response);
      },
    },
  };
  const payments = stripePayments(stub as unknown as Stripe, {
    book,
    mode: 'test',
    webhookSecret: secret,
    authorize: async (owner) => (owner === account && control.consent ? auth : null),
    deliver: async (ticket, { charge, live }) => {
      assert.equal(ticket.account, account);
      assert.equal(charge, 'ch_sample');
      assert.equal(live, false);
      deliveries++;
      return (await sampleDelivery(ticket.quote)) as Delivery;
    },
  });
  function event(type = 'payment_intent.succeeded', settings: Record<string, unknown> = {}) {
    const payload = JSON.stringify({
      id: 'evt_fixture',
      object: 'event',
      type,
      livemode: false,
      data: { object: structuredClone(response) },
      ...settings,
    });
    const signature = sdk.webhooks.generateTestHeaderString({ payload, secret });
    return [Buffer.from(payload), signature] as const;
  }
  return {
    offer,
    payments,
    control,
    book,
    auth,
    key,
    directory,
    event,
    pi: () => response,
    counts: () => [confirms, deliveries],
  };
}

test('payment and delivery wait for consent and a verified event, including across restarts', async (t) => {
  const { offer, payments, book, counts, event, key, directory } = await setup(t);
  const q = await payments.prepare(account, offer);
  assert.equal(q.terms.paymentLabel, 'Test · Visa ending 4242');
  assert.equal(await payments.current('someone-else', q.id), null);
  assert.equal(await payments.status(account, q.id), null);
  assert.equal(await payments.webhook(...event()), 'ignored');
  assert.deepEqual(counts(), [0, 0]);
  await assert.rejects(payments.issueOnce(account, q, 'other'));
  const [a, b] = await Promise.all([
    payments.issueOnce(account, q, key),
    payments.issueOnce(account, q, key),
  ]);
  assert.deepEqual(a, { status: 'processing' });
  assert.deepEqual(b, a);
  const process2 = await openOrderBook(directory);
  t.after(() => process2.close());
  assert.equal(process2.reserve(account, q, key), null);
  assert.equal(process2.pending('pi_fixture')?.quote.id, q.id);
  assert.equal(process2.status('someone-else', q.id), null);
  assert.deepEqual(counts(), [1, 0]);
  const [bytes, signature] = event();
  await assert.rejects(payments.webhook(Buffer.from(' ' + bytes), signature));
  await assert.rejects(payments.webhook(...event(undefined, { livemode: true })));
  await assert.rejects(payments.webhook(...event(undefined, { account: 'another' })));
  assert.deepEqual(counts(), [1, 0]);
  assert.equal(await payments.webhook(bytes, signature), 'issued');
  assert.equal(await payments.webhook(bytes, signature), 'ignored');
  assert.deepEqual(counts(), [1, 1]);
  assert.deepEqual(await payments.issueOnce(account, q, key), process2.status(account, q.id));
  assert.equal(book.pending('pi_fixture'), null);
  assert.equal(process2.status(account, q.id)?.status, 'issued');
  assert.equal(await payments.webhook(...event('payment_intent.payment_failed')), 'ignored');
  assert.deepEqual(counts(), [1, 1]);
});

test('a processor timeout cannot initiate another payment', async (t) => {
  const { offer, payments, control, key, counts, event } = await setup(t);
  const q = await payments.prepare(account, offer);
  control.lost = true;
  await assert.rejects(payments.issueOnce(account, q, key), /Disconnected/);
  assert.deepEqual(await payments.issueOnce(account, q, key), { status: 'processing' });
  assert.deepEqual(counts(), [1, 0]);
  assert.equal(await payments.webhook(...event()), 'issued');
  assert.deepEqual(counts(), [1, 1]);
});

test('a revoked mandate, altered price or changed customer stops before confirmation', async (t) => {
  const { offer, payments, control, key, auth, pi, counts } = await setup(t);
  control.live = true;
  await assert.rejects(payments.prepare(account, offer));
  control.live = false;
  const quote = await payments.prepare(account, offer);
  control.consent = false;
  await assert.rejects(payments.issueOnce(account, quote, key));
  control.consent = true;
  const altered = structuredClone(quote);
  altered.terms.scope.licensee = 'Another buyer';
  await assert.rejects(payments.issueOnce(account, altered, key));
  pi().amount++;
  await assert.rejects(payments.issueOnce(account, quote, key));
  pi().amount--;
  auth.customer = 'cus_another';
  await assert.rejects(payments.issueOnce(account, quote, key));
  assert.deepEqual(counts(), [0, 0]);
});

test('authentication requires the buyer, and declined payments never release files', async (t) => {
  const { offer, payments, control, key, counts, event } = await setup(t);
  control.status = 'requires_action';
  const q = await payments.prepare(account, offer);
  const response = await payments.issueOnce(account, q, key);
  assert.deepEqual(response, { status: 'attention', reason: 'authentication_required' });
  assert.equal(await payments.webhook(...event('payment_intent.payment_failed')), 'attention');
  assert.equal((await payments.issueOnce(account, q, key)).status, 'attention');
  assert.deepEqual(counts(), [1, 0]);
});

for (const field of [
  'amount_refunded',
  'disputed',
  'amount_captured',
  'currency',
  'payment_method',
] as const) {
  test('a changed capture blocks fulfillment · ' + field, async (t) => {
    const { offer, payments, key, pi, event, counts } = await setup(t);
    const q = await payments.prepare(account, offer);
    await payments.issueOnce(account, q, key);
    const success = event();
    pi().latest_charge[field] =
      field === 'disputed'
        ? true
        : field === 'currency'
          ? 'eur'
          : field === 'payment_method'
            ? 'pm_other'
            : 1;
    assert.equal(await payments.webhook(...success), 'attention');
    assert.deepEqual(await payments.status(account, q.id), {
      status: 'attention',
      reason: 'seller_review',
    });
    assert.deepEqual(counts(), [1, 0]);
  });
}

test('competing workers cannot generate two licenses from one paid intent', async (t) => {
  const { offer, payments, event, key, book, directory, counts } = await setup(t);
  const q = await payments.prepare(account, offer);
  await payments.issueOnce(account, q, key);
  const worker = await openOrderBook(directory);
  t.after(() => worker.close());
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = worker.issueOnce('pi_fixture', async (ticket) => {
    await gate;
    return (await sampleDelivery(ticket.quote)) as Delivery;
  });
  try {
    await assert.rejects(payments.webhook(...event()), /in progress/);
    assert.equal(book.status(account, q.id)?.status, 'processing');
    assert.deepEqual(counts(), [1, 0]);
  } finally {
    release();
  }
  assert.equal(await first, 'issued');
  assert.equal(await payments.webhook(...event()), 'ignored');
  assert.equal(book.status(account, q.id)?.status, 'issued');
  assert.deepEqual(counts(), [1, 0]);
});

test('a failed fulfillment can process the original event again without another payment', async (t) => {
  const { offer, payments, event, key, book, counts } = await setup(t);
  const q = await payments.prepare(account, offer);
  await payments.issueOnce(account, q, key);
  await assert.rejects(
    book.issueOnce('pi_fixture', async () => {
      throw Error('temporary failure');
    }),
    /temporary/,
  );
  assert.equal(await payments.webhook(...event()), 'issued');
  assert.deepEqual(counts(), [1, 1]);
});

test('a saved method without explicit one-time sale confirmation is insufficient', async (t) => {
  const { offer, payments, auth, counts } = await setup(t);
  Object.assign(auth, { oneTime: false });
  await assert.rejects(payments.prepare(account, offer), /one-time/);
  assert.deepEqual(counts(), [0, 0]);
});
