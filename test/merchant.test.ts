import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isolated } from './fixtures.js';
import { testFoundry, listing } from '../examples/foundry.mjs';
import { requestFont } from '../src/engine.js';
import { readReview } from '../src/checkout/ledger.js';
import { decide, reconcile, view } from '../src/checkout/seller.js';

const buy = {
  font: 'direct:fixture:specimen',
  licensee: 'Example Studio',
  domain: 'example.org',
  employees: 29,
  monthlyPageviews: 11000,
  prepareCart: true,
  styles: ['Regular'],
};
async function setup(t: TestContext, drop = false) {
  const home = await isolated(t);
  const shop = await testFoundry();
  const key = listing.tokenEnv;
  const prior = process.env[key];
  process.env[key] = shop.token;
  t.after(() => {
    if (prior) process.env[key] = prior;
    else delete process.env[key];
  });
  await writeFile(join(home, 'sellers.json'), JSON.stringify([listing]));
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const request = new Request(url, init);
    assert.equal(new URL(request.url).origin, listing.origin);
    assert.equal(init.redirect, 'error');
    if (url.endsWith('/quotes'))
      assert.equal((await request.clone().json()).scope.employees, undefined);
    calls.push(request.method + ' ' + new URL(request.url).pathname);
    const reply = await shop.handle(request);
    if (drop && url.endsWith('/orders')) throw Error('Lost response');
    return reply;
  });
  return { shop, calls, home };
}
test('real HTTP contract from configured SKU to license files, using an in-process seller', async (t) => {
  const { shop, calls } = await setup(t);
  const plan = await requestFont(buy);
  assert.equal(plan.status, 'awaiting_approval');
  const id = plan.reviewId!;
  assert.equal(shop.count(), 0);
  const r = await readReview(id);
  assert.equal(r.quote.terms.total.amount, 6480);
  assert.equal(r.quote.terms.scope.licensee, 'Example Studio');
  const result = await view(await decide(id, true));
  assert.equal(result.phase, 'issued');
  assert.doesNotMatch(JSON.stringify(result), new RegExp(shop.token));
  const css = await readFile(join(result.kit!.location, 'fonts.css'), 'utf8');
  assert.match(css, /font-style: normal/);
  assert.match(css, /regular\.woff2/);
  assert.equal(shop.count(), 1);
  assert.deepEqual(calls, [
    'POST /buyfont/v1/quotes',
    'GET /buyfont/v1/quotes/' + r.quote.id,
    'POST /buyfont/v1/orders',
  ]);
});
test('a dropped response cannot trigger a second charge after restart', async (t) => {
  const { shop, calls } = await setup(t, true);
  const id = (await requestFont(buy)).reviewId!;
  assert.equal((await decide(id, true)).phase, 'unknown');
  await assert.rejects(requestFont(buy), /unresolved/);
  assert.equal((await reconcile(id)).phase, 'issued');
  assert.equal(shop.count(), 1);
  assert.equal(calls.filter((c) => c === 'POST /buyfont/v1/orders').length, 1);
  assert.match(calls.at(-1)!, /GET .*by-quote/);
});
test('changing seller origin after review stops the order', async (t) => {
  const { shop, home } = await setup(t);
  const id = (await requestFont(buy)).reviewId!;
  await writeFile(join(home, 'sellers.json'), '[]');
  await assert.rejects(decide(id, true), /configuration changed/);
  assert.equal(shop.count(), 0);
});
test('merchant rejects missing access, different terms, and absent idempotency key', async (t) => {
  const { shop } = await setup(t);
  const plan = await requestFont(buy);
  const q = (await readReview(plan.reviewId!)).quote;
  const order = (terms: unknown, token?: string, key?: string) =>
    shop.handle(
      new Request('https://foundry.example/buyfont/v1/orders', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: 'Bearer ' + token } : {}),
          ...(key ? { 'idempotency-key': key } : {}),
        },
        body: JSON.stringify({ terms, quoteId: q.id }),
      }),
    );
  assert.equal((await order(q.terms)).status, 401);
  assert.equal((await order(q.terms, shop.token)).status, 400);
  assert.equal(
    (await order({ ...q.terms, renewal: 'Yearly' }, shop.token, 'buyfont-' + q.id)).status,
    409,
  );
  assert.equal(shop.count(), 0);
});
