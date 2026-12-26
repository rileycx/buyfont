import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  askAgentReview,
  claimReview,
  newReview,
  readReview,
  reportOrder,
  transition,
} from '../src/checkout/ledger.js';
import { sample, isolated } from './fixtures.js';

test('no price estimates, unresolved owners or payment credentials', async (t) => {
  await isolated(t);
  for (const bad of [
    { ownerConfirmed: false },
    { final: false },
    { paymentLabel: '4242 4242 4242 4242' },
    { productUrl: 'https://a.example/checkout/abc' },
    { tax: 9900 },
    { total: { amount: 20.46, currency: 'USD' } },
    { card: 'test' },
  ])
    await assert.rejects(askAgentReview({ ...sample(), ...bad }));
});
test('exact approval, single claim even in a race, and order proof kept separate', async (t) => {
  await isolated(t);
  const terms = sample();
  const { id } = await askAgentReview(terms);
  assert.equal((await askAgentReview(terms)).id, id);
  await assert.rejects(claimReview(id, terms));
  await transition(id, ['pending'], 'approved');
  const race = await Promise.allSettled([claimReview(id, terms), claimReview(id, terms)]);
  assert.equal(race.filter((x) => x.status === 'fulfilled').length, 1);
  await assert.rejects(askAgentReview(terms));
  await assert.rejects(
    reportOrder(id, { orderId: 'wrong-total', total: { amount: 8751, currency: 'USD' } }),
  );
  assert.equal((await readReview(id)).phase, 'claimed');
  const record = await reportOrder(id, { orderId: 'sale-101', total: terms.total });
  assert.equal(record.phase, 'reported');
  assert.equal(record.kitId, undefined);
});
test('changing a single detail invalidates the grant permanently', async (t) => {
  await isolated(t);
  const terms = sample();
  for (const patch of [
    { tax: 0 },
    { renewal: 'Annual' },
    { termsVersion: '2' },
    { total: { amount: 8800, currency: 'USD' } },
    { paymentLabel: 'Different wallet' },
    { scope: { ...terms.scope, licensee: 'Different client' } },
    { scope: { ...terms.scope, styles: ['Light'] } },
    { scope: { ...terms.scope, domain: 'bad.test' } },
  ]) {
    const { id } = await askAgentReview(terms);
    await transition(id, ['pending'], 'approved');
    await assert.rejects(claimReview(id, { ...terms, ...patch }));
    assert.equal((await readReview(id)).phase, 'changed');
    await assert.rejects(claimReview(id, terms));
  }
});
test('a declined or expired checkout cannot be claimed', async (t) => {
  await isolated(t);
  const terms = sample();
  const review = await askAgentReview(terms);
  await transition(review.id, ['pending'], 'declined');
  await assert.rejects(claimReview(review.id, terms));
  await assert.rejects(
    newReview({ ...review.quote, expiresAt: new Date(0).toISOString() }, review.channel),
  );
  const id = (await askAgentReview(terms)).id;
  await transition(id, ['pending'], 'approved');
  const clock = Date.now();
  const stub = t.mock.method(Date, 'now', () => clock + 901_000);
  await assert.rejects(claimReview(id, terms));
  assert.equal((await readReview(id)).phase, 'expired');
  stub.mock.restore();
});

test('payment choice must be unique, masked and selected by the buyer on a single pending decision', async (t) => {
  await isolated(t);
  const { decide } = await import('../src/checkout/seller.js');
  const terms = { ...sample(), paymentLabel: undefined };
  for (const paymentChoices of [
    undefined,
    [],
    ['A', 'a'],
    ['Example Card', 'Example  CARD'],
    ['ABC 1234 5678'],
    ['Card １２３４５６'],
    ['pm_hidden'],
    ['https://example.com'],
  ]) {
    await assert.rejects(askAgentReview({ ...terms, paymentChoices }));
  }
  const paymentChoices = ['Card ending 0001', 'Card ending 0002'];
  await assert.rejects(askAgentReview({ ...sample(), paymentChoices }));
  const input = { ...terms, paymentChoices };
  const { id } = await askAgentReview(input);
  assert.equal((await askAgentReview(input)).id, id);
  await assert.rejects(decide(id, true));
  await assert.rejects(decide(id, true, undefined, 'Other card'));
  assert.equal((await readReview(id)).phase, 'pending');
  const attempts = await Promise.allSettled(
    paymentChoices.map((label) => decide(id, true, undefined, label)),
  );
  assert.equal(attempts.filter((x) => x.status === 'fulfilled').length, 1);
  const r = await readReview(id);
  const chosen = r.quote.terms.paymentLabel;
  assert.ok(paymentChoices.includes(chosen));
  const other = paymentChoices.find((v) => v !== chosen)!;
  await assert.rejects(claimReview(id, { ...sample(), paymentLabel: other }), /changed/);
  assert.equal((await readReview(id)).phase, 'changed');
  await assert.rejects(claimReview(id, { ...sample(), paymentLabel: chosen }));
});
test('updated payment options invalidate a stale pending review and a fixed method cannot be replaced', async (t) => {
  await isolated(t);
  const { decide } = await import('../src/checkout/seller.js');
  const terms = { ...sample(), paymentLabel: undefined };
  const first = await askAgentReview({ ...terms, paymentChoices: ['A', 'B'] });
  const second = await askAgentReview({ ...terms, paymentChoices: ['A', 'C'] });
  assert.notEqual(first.id, second.id);
  await assert.rejects(decide(first.id, true, undefined, 'A'));
  assert.equal((await readReview(first.id)).phase, 'changed');
  assert.equal((await decide(second.id, false)).phase, 'declined');
  const fixed = await askAgentReview(sample());
  await assert.rejects(decide(fixed.id, true, undefined, 'C'));
  assert.equal((await readReview(fixed.id)).phase, 'pending');
});
