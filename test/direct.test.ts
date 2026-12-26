import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { encodeAttachments } from '../src/checkout/delivery.js';
import { decide, reconcile, type Seller } from '../src/checkout/seller.js';
import { newReview } from '../src/checkout/ledger.js';
import { saveKit, uid, zipKit } from '../src/vault.js';
import { isolated, sample } from './fixtures.js';
import { unzipSync } from 'fflate';

async function scenario() {
  const quote = { terms: sample(), id: uid(), expiresAt: new Date(Date.now() + 300000).toISOString() };
  const review = await newReview(quote, {
    type: 'direct',
    store: 'seller',
    origin: 'https://seller.example',
    sku: 'sample',
  });
  const file = await readFile(
    'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2',
  );
  const response = {
    status: 'issued',
    quote,
    order: { orderId: 'sale-123', licenseId: 'abc', total: quote.terms.total },
    faces: [{ file: 'sample.woff2', selection: 'Bold', weight: 700, slant: 'normal' }],
    files: encodeAttachments({
      'receipt.txt': Buffer.from('fixture'),
      'license.txt': Buffer.from('test'),
      'sample.woff2': file,
    }),
  };
  const calls = { submit: 0, status: 0 };
  const seller: Seller = {
    quote: async () => quote,
    refresh: async () => quote,
    submit: async () => {
      calls.submit++;
      return response;
    },
    status: async () => {
      calls.status++;
      return response;
    },
  };
  return { id: review.id, seller, calls, quote, response };
}

test('two approval tabs can place at most one order', async (t) => {
  await isolated(t);
  const { id, seller, calls } = await scenario();
  await Promise.allSettled([decide(id, true, seller), decide(id, true, seller)]);
  assert.equal(calls.submit, 1);
  const r = await reconcile(id, seller);
  assert.equal(r.phase, 'issued');
  assert.ok(r.kitId);
  const files = unzipSync(await zipKit(r.kitId));
  for (const f of [
    'order.json',
    'fonts.css',
    'receipt.txt',
    'license.txt',
    'sample.woff2',
    'manifest.json',
  ])
    assert.ok(files[f]);
});
test('price changed on refresh means no order', async (t) => {
  await isolated(t);
  const { id, seller, calls, quote } = await scenario();
  seller.refresh = async () => ({
    ...quote,
    terms: { ...quote.terms, total: { amount: 9999, currency: 'USD' } },
  });
  assert.equal((await decide(id, true, seller)).phase, 'changed');
  assert.equal(calls.submit, 0);
});
test('lost response recovers through status only', async (t) => {
  await isolated(t);
  const { id, seller, calls } = await scenario();
  seller.submit = async () => {
    calls.submit++;
    throw Error('timeout');
  };
  assert.equal((await decide(id, true, seller)).phase, 'unknown');
  await assert.rejects(decide(id, true, seller));
  assert.equal((await reconcile(id, seller)).phase, 'issued');
  assert.deepEqual(calls, { submit: 1, status: 1 });
});
test('incomplete seller delivery never reports a license', async (t) => {
  await isolated(t);
  const { id, seller, response } = await scenario();
  response.files[0]!.sha256 = '0'.repeat(64);
  assert.equal((await decide(id, true, seller)).phase, 'unknown');
  const r = await reconcile(id, seller);
  assert.equal(r.phase, 'unknown');
  assert.equal(r.kitId, undefined);
});
test('incomplete binary delivery is discarded', async (t) => {
  await isolated(t);
  const info = {
    kind: 'open' as const,
    family: 'Demo',
    styles: ['Regular'],
    license: 'OFL-1.1',
    source: 'https://example.org',
  };
  await assert.rejects(saveKit(info, { 'bad.woff2': Buffer.from('<html>Access denied</html>') }));
  await assert.rejects(saveKit(info, { '../out.txt': Buffer.from('invalid') }));
});

test('seller delivery must cover the exact requested style, with a valid asset mapping', async (t) => {
  await isolated(t);
  const { id, seller, response } = await scenario();
  response.faces[0]!.selection = 'Light';
  assert.equal((await decide(id, true, seller)).phase, 'unknown');
  assert.equal((await reconcile(id, seller)).phase, 'unknown');
  response.faces[0]!.selection = 'Bold';
  assert.equal((await reconcile(id, seller)).phase, 'issued');
});
