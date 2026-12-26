import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { saveKit } from '../src/vault.js';
import { serve } from '../src/http.js';
import { askAgentReview, readReview } from '../src/checkout/ledger.js';
import { demoRequest, requestFont } from '../src/engine.js';
import { isolated, sample } from './fixtures.js';

function local(server: Awaited<ReturnType<typeof serve>>) {
  return (operation: string, input: unknown, origin = server.origin) =>
    fetch(server.origin + '/api/' + operation, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Buyfont': '1', Origin: origin },
      body: JSON.stringify(input),
    });
}

test('review-only server scopes data and decisions to the buyer link', async (t) => {
  await isolated(t);
  const results: string[] = [];
  const server = await serve({ reviewOnly: true, onDecision: (id) => results.push(id) });
  t.after(() => server.close());
  assert.match(server.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const page = await fetch(server.origin);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(await page.text(), /name="review-only"/);
  const post = local(server);
  const first = await askAgentReview(sample());
  const second = await askAgentReview({
    ...sample(),
    scope: { ...sample().scope, domain: 'another.example' },
  });
  const id = first.id;
  assert.equal(server.reviewLink(id), server.origin + '/#review/' + id);
  assert.equal((await post('kits', {})).ok, false);
  assert.equal((await post('review', { id: second.id })).ok, false);
  assert.equal((await post('decision', { id, approved: true }, 'https://shop.example')).status, 403);
  assert.equal((await post('decision', { id, approved: 'yes' })).ok, false);
  assert.equal((await post('decision', { id: second.id, approved: true })).ok, false);
  assert.equal((await readReview(id)).phase, 'pending');
  const before = await (await post('review', { id })).json();
  assert.deepEqual(before.quote.terms, sample());
  const decided = await (await post('decision', { id, approved: false })).json();
  assert.equal(decided.phase, 'declined');
  assert.equal((await post('decision', { id, approved: true })).ok, false);
  assert.deepEqual(results, [id]);
  assert.equal((await readReview(second.id)).phase, 'pending');
});
test('a local simulation delivers only a sample and never appears as a commercial purchase', async (t) => {
  await isolated(t);
  const server = await serve();
  t.after(() => server.close());
  const post = local(server);
  const plan = await requestFont(demoRequest());
  const id = plan.reviewId!;
  const r = await (await post('decision', { id, approved: true })).json();
  assert.equal(r.phase, 'simulated');
  assert.equal(r.kit.kind, 'demo');
  assert.equal((await post('decision', { id, approved: true })).ok, false);
  const my = await (await post('kits', {})).json();
  assert.equal(my.kits.length, 1);
  assert.equal(my.reviews.length, 0);
  const full = await post('download', { id });
  assert.equal(full.headers.get('content-type'), 'application/zip');
  await full.arrayBuffer();
  assert.equal((await post('download', { id, webOnly: true })).ok, false);
});
test('local app requires a matching browser request and rejects malformed inputs', async (t) => {
  await isolated(t);
  const server = await serve();
  t.after(() => server.close());
  const post = local(server);
  assert.equal((await fetch(server.origin + '/api/config')).status, 404);
  assert.equal(
    (await fetch(server.origin + '/api/config', { method: 'POST', body: '{}' })).status,
    403,
  );
  assert.equal(
    (await post('preview', { id: 'dinamo:diatype', style: 'Regular', subset: 'latin' })).status,
    400,
  );
  assert.equal((await post('config', {})).ok, true);
  assert.equal((await post('buy', { font: '', prepareCart: true })).ok, false);
  assert.equal((await post('plan', { font: 'dinamo:diatype', prepareCart: true })).ok, true);
});

test('an agent can share exactly one open web kit without its private folder, full archive or other kits', async (t) => {
  await isolated(t);
  const server = await serve({ reviewOnly: true });
  t.after(() => server.close());
  const post = local(server);
  const info = {
    family: 'Instrument Serif',
    kind: 'open' as const,
    styles: ['400'],
    license: 'OFL-1.1',
    source: 'https://fontsource.org/fonts/instrument-serif',
  };
  const face = await readFile('dist/assets/instrument.woff2');
  const files = {
    'font.woff2': face,
    'source.json': Buffer.from('{"subsets":["latin"]}'),
    'LICENSE.txt': await readFile('dist/assets/instrument.LICENSE.txt'),
    'fonts.css': Buffer.from('/* CSS */'),
  };
  const { id } = await saveKit(info, files);
  const other = await saveKit(info, files);
  const privateKit = await saveKit({ ...info, kind: 'imported' }, files);
  await assert.rejects(server.websiteLink(privateKit.id));
  assert.equal((await post('website', { id })).ok, false);
  assert.equal(await server.websiteLink(id), server.origin + '/#web/' + id);
  const web = await (await post('website', { id })).json();
  assert.equal(web.family, info.family);
  assert.equal(web.location, undefined);
  assert.deepEqual(web.subsets, ['latin']);
  assert.deepEqual(Buffer.from(await (await post('face', { id, index: 0 })).arrayBuffer()), face);
  assert.equal((await post('face', { id, index: 1 })).ok, false);
  assert.equal((await post('website', { id: other.id })).ok, false);
  assert.equal((await post('face', { id: other.id, index: 0 })).ok, false);
  assert.equal((await post('kits', {})).ok, false);
  assert.equal((await post('download', { id })).ok, false);
  assert.equal((await post('download', { id: other.id, webOnly: true })).ok, false);
  const zip = await post('download', { id, webOnly: true });
  const saved = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  assert.deepEqual(Object.keys(saved).sort(), ['LICENSE.txt', 'font.woff2', 'fonts.css']);
});
