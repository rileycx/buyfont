import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lookupPrefix, lookupIndexSchema, lookupSchema } from '../src/registry.js';
import { productLink } from '../src/types.js';
import { offlineFamilies } from '../src/catalog/public.js';

async function lookup(name: string) {
  const prefix = lookupPrefix(name);
  const page = lookupSchema.parse(
    JSON.parse(await readFile('registry/v1/lookup/' + prefix + '.json', 'utf8')),
  );
  assert.equal(prefix, page.prefix);
  return page.entries.filter((e) => e.name === name);
}
test('single-request name index offers exact, ambiguous, related, open and reference results independently', async () => {
  const index = lookupIndexSchema.parse(
    JSON.parse(await readFile('registry/v1/lookup/index.json', 'utf8')),
  );
  assert.equal(
    index.entries,
    index.files.reduce((n, file) => n + file.entries, 0),
  );
  assert.equal(new Set(index.files.map((f) => f.path)).size, index.files.length);
  assert.ok(index.entries > 5000);
  assert.equal(lookupPrefix('Söhne'), 'so');
  assert.equal(lookupPrefix(' GT America'), 'gt');
  assert.equal(lookupPrefix('A–B'), 'ab');
  assert.equal(lookupPrefix('بينالي عربي'), 'other');
  assert.ok((await lookup('بينالي عربي')).some((x) => x.match === 'alias'));
  assert.equal((await lookup('Aperçu'))[0]?.match, 'alias');
  assert.equal((await lookup('Helvetica Neue'))[0]?.match, 'related');
  assert.equal((await lookup('SF Pro'))[0]?.capability, 'reference_only');
  const gotham = (await lookup('Gotham'))[0]!;
  assert.equal(gotham.match, 'family');
  assert.equal(gotham.seller, 'MyFonts');
  assert.equal(gotham.publisher, 'Hoefler & Co.');
  assert.equal(gotham.metric, 'monthlyPageviews');
  assert.deepEqual(
    (await lookup('Futura')).map((e) => e.publisher),
    ['Linotype', 'URW Type Foundry'],
  );
  const swiss = (await lookup('Suisse Int’l'))[0]!;
  assert.equal(swiss.companyMetric, 'companyEmployees');
  assert.equal(swiss.metric, undefined);
  assert.ok(
    (await lookup('Berkeley Mono'))[0]?.webTiers?.options.some((t) => t.billing === 'recurring'),
  );
  const inter = (await lookup('Inter'))[0]!;
  assert.equal(inter.capability, 'open_catalog');
  assert.equal(inter.license, 'OFL-1.1');
  assert.equal(inter.termsUrl, 'https://fontsource.org/fonts/inter/about#license');
});
test('public Fontsource license pages work for the family named Share, with no generic sharing links', () => {
  for (const entry of offlineFamilies()) {
    assert.equal(productLink.parse(entry.url), entry.url);
    assert.equal(productLink.parse(entry.termsUrl), entry.url + '/about#license');
  }
  for (const link of [
    'https://fontsource.org/fonts/share?key=hidden',
    'https://fontsource.org/fonts/share/id',
    'https://other.example/share/about#license',
    'https://fontsource.org/share',
  ])
    assert.equal(productLink.safeParse(link).success, false);
});
