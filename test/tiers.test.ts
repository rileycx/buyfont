import test from 'node:test';
import assert from 'node:assert/strict';
import { planFonts } from '../src/plan.js';
import { requestFont } from '../src/engine.js';
import { profile } from '../src/vault.js';
import { planWebTiers } from '../src/catalog/tiers.js';
import { manifestSchema, publishedListings } from '../src/discovery.js';
import { purchaseSchema } from '../src/types.js';
import { isolated } from './fixtures.js';

const scope = {
  font: 'Berkeley Mono',
  domain: 'studio.example',
  licensee: 'Example Studio',
  styles: ['Regular'],
  prepareCart: true,
};
test('Berkeley Mono distinguishes personal and commercial web modules, exemptions and monthly billing', async (t) => {
  await isolated(t);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    throw Error('offline');
  });
  const unknown = await requestFont({ ...scope, employees: 3 });
  assert.equal(unknown.status, 'needs_info');
  assert.deepEqual(
    unknown.questions?.map((q) => q.field),
    ['licenseClass'],
  );
  assert.equal(unknown.webTier, undefined);
  const personal = await requestFont({ ...scope, licenseClass: 'personal' });
  assert.equal(personal.status, 'manual_review');
  assert.equal(personal.webTier?.webModule, 'MX-012');
  assert.equal(personal.actionUrl, 'https://usgraphics.com/catalog/FX-102');
  const ambiguous = await requestFont({ ...scope, licenseClass: 'personal', companyEmployees: 3 });
  assert.equal(ambiguous.webTier, undefined);
  const commercial = { ...scope, licenseClass: 'commercial' as const };
  const incomplete = await requestFont({ ...commercial, employees: 5 });
  assert.deepEqual(
    incomplete.questions?.map((q) => q.field),
    ['companyEmployees'],
  );
  for (const [n, sku, web] of [
    [1, 'FX-202', 'MX-013'],
    [2, 'FX-400', 'MX-014'],
    [6, 'FX-400', 'MX-014'],
    [8, 'FX-600', 'MX-015'],
    [49, 'FX-600', 'MX-015'],
    [51, 'FX-700', undefined],
  ] as const) {
    const plan = await requestFont({ ...commercial, companyEmployees: n });
    assert.equal(plan.status, 'manual_review');
    assert.equal(plan.webTier?.webModule, web);
    assert.equal(plan.actionUrl, 'https://usgraphics.com/catalog/' + sku);
    assert.equal(plan.offer, undefined);
    assert.equal(plan.reviewId, undefined);
    if (sku === 'FX-600') assert.equal(plan.webTier?.billing, 'recurring');
    if (sku === 'FX-700') assert.equal(plan.webTier?.billing, 'quote');
    assert.ok(plan.inquiry?.body.includes('commercial'));
  }
  for (const n of [0, 7, 50]) {
    const plan = await requestFont({ ...commercial, companyEmployees: n });
    assert.equal(plan.status, 'manual_review');
    assert.match(plan.message, n === 0 ? /No published/ : /overlap/);
    assert.equal(plan.webTier, undefined);
    assert.equal(plan.reviewId, undefined);
  }
  assert.equal(calls, 0);
});
test('project planning uses only the matching metric and keeps the profile out of catalog-only results', async (t) => {
  await isolated(t);
  await profile('example', {
    licensee: 'Private Owner',
    domain: 'private.example',
    companyEmployees: 38,
    employees: 314,
  });
  const args = {
    fonts: ['TX-02'],
    offline: true,
    licenseClass: 'commercial' as const,
    profile: 'example',
  };
  const original = await planFonts(args);
  const first = original.items[0]!;
  assert.ok('webTier' in first && first.webTier?.webModule === 'MX-015');
  assert.ok(!JSON.stringify(original).includes('Private Owner'));
  const only = await planFonts(args, true);
  assert.ok(only.missing.includes('companyEmployees'));
  const other = (await planFonts({ ...args, usage: { companyEmployees: 3 } }, true)).items[0]!;
  assert.ok('webTier' in other && other.webTier?.webModule === 'MX-014');
});
test('any static catalog can publish inclusive tiers without authorizing checkout', () => {
  const origin = 'https://studio.example';
  const option = {
    name: 'Web',
    url: origin + '/buy',
    range: { metric: 'monthlyVisitors', min: 1, max: 25000 },
  };
  const tiers = { checkedOn: '2026-12-01', source: origin + '/info', options: [option] };
  const listing = {
    sku: 'text',
    family: 'Local Text',
    url: origin + '/text',
    styles: ['Regular'],
    webTiers: tiers,
  };
  const catalog = { version: 1, id: 'local', name: 'Local Type', origin, products: [listing] };
  const font = publishedListings(catalog)[0]!;
  const request = purchaseSchema.parse({ ...scope, font: font.id, monthlyVisitors: 25000 });
  const result = planWebTiers(font, request);
  assert.equal(result.webTier?.name, 'Web');
  assert.equal(result.status, 'manual_review');
  assert.equal(result.reviewId, undefined);
  assert.equal(planWebTiers(font, { ...request, monthlyVisitors: 25001 }).webTier, undefined);
  assert.equal(
    planWebTiers(font, { ...request, monthlyPageviews: 1, monthlyVisitors: undefined }).questions?.[0]
      ?.field,
    'monthlyVisitors',
  );
  assert(!manifestSchema.safeParse({ ...catalog, checkout: 'buyfont-v1' }).success);
  assert(
    !manifestSchema.safeParse({ ...catalog, products: [{ ...listing, metric: 'employees' }] }).success,
  );
  for (const invalid of [
    { ...option, url: 'https://other.example/font' },
    { ...option, range: { ...option.range, min: 50000 } },
  ])
    assert(
      !manifestSchema.safeParse({
        ...catalog,
        products: [{ ...listing, webTiers: { ...tiers, options: [invalid] } }],
      }).success,
    );
});
