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
