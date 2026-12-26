import test from 'node:test';
import assert from 'node:assert/strict';
import { directory, fromUrl, splitStyle } from '../src/catalog/index.js';
import {
  planSwiss,
  companyTier,
  swissChoices,
  chooseSwiss,
  verifySwissCart,
  chfPrice,
  swissShare,
} from '../src/providers/swiss.js';
import { agentTask, requestFont } from '../src/engine.js';
import { profile } from '../src/vault.js';
import { isolated } from './fixtures.js';
import { productLink, purchaseSchema } from '../src/types.js';

const swiss = directory.find((f) => f.id === 'foundry:swiss:suisse:intl')!;
const complete = { font: swiss.id, domain: 'example.org', licensee: 'Example', styles: ['Regular'] };

test('Swiss company sizes use the licensed company alone, never a saved group count', async (t) => {
  await isolated(t);
  await profile('client', { employees: 510, licensee: 'Example', domain: 'example.org' });
  const project = { profile: 'client', font: swiss.id, styles: ['Regular'] };
  const noPlan = await requestFont(project);
  assert.deepEqual(
    noPlan.questions?.map((q) => q.field),
    ['swissPlan'],
  );
  const company = await requestFont({ ...project, swissPlan: 'company' });
  assert.deepEqual(
    company.questions?.map((q) => q.field),
    ['companyEmployees', 'sharingExtension'],
  );
  const ready = await requestFont({
    ...project,
    swissPlan: 'company',
    companyEmployees: 33,
    sharingExtension: false,
  });
  assert.equal(ready.status, 'ready_to_prepare');
  assert.equal(ready.offer, undefined);
  assert.match(agentTask(ready), /Employees of licensed company — 33/);
  assert.match(agentTask(ready), /Sharing Extension — exclude/);
  assert.doesNotMatch(agentTask(ready), /510/);
  assert.equal((await requestFont({ ...project, swissPlan: 'personal' })).status, 'ready_to_prepare');
  assert.equal(
    (await requestFont({ ...project, swissPlan: 'personal', sharingExtension: true })).status,
    'manual_review',
  );
  const group = await requestFont({ ...complete, swissPlan: 'group', prepareCart: true });
  assert.equal(group.status, 'manual_review');
  assert.ok(group.inquiry?.body.includes('group'));
  assert.equal(group.offer, undefined);
  const mixed = await requestFont({
    ...complete,
    font: 'dinamo:diatype',
    swissPlan: 'company',
    prepareCart: true,
  });
  assert.equal(mixed.status, 'manual_review');
  assert.equal(mixed.offer, undefined);
});
test('a group and a contradiction stop even with permission to prepare a cart', async () => {
  const p = await planSwiss(
    purchaseSchema.parse({
      ...complete,
      swissPlan: 'personal',
      companyEmployees: 9,
      prepareCart: true,
    }),
    swiss,
  );
  assert.equal(p.status, 'manual_review');
  assert.equal(p.offer, undefined);
  assert.equal(p.reviewId, undefined);
  assert.equal(purchaseSchema.safeParse({ ...complete, companyEmployees: -1 }).success, false);
  assert.equal(purchaseSchema.safeParse({ ...complete, sharingExtension: 'false' }).success, false);
});
test('Swiss Typefaces headcount boundaries are inclusive and contiguous', () => {
  for (const [count, value] of [
    [0, 25],
    [25, 25],
    [26, 100],
    [100, 100],
    [101, 300],
    [300, 300],
    [301, 750],
    [751, 1500],
    [1501, 2500],
    [2501, 9999],
    [21000, 9999],
  ] as const)
    assert.equal(companyTier(count)?.value, String(value));
  assert.equal(companyTier(75)?.text, '26 - 100 employees');
  assert.equal(companyTier(-1), undefined);
  assert.equal(companyTier(0.2), undefined);
});
test('Swiss subfamilies on one page never sell other cuts or an extra package by accident', async () => {
  for (const [name, slug] of [
    ['Euclid Circular A', 'euclid'],
    ['Euclid Circular B', 'euclid'],
    ['Only Extended', 'only-extended'],
    ['SangBleu OG Sans', 'sangbleu-og'],
    ['TheW NYC', 'thew'],
    ['Simplon Mono', 'simplon'],
  ] as const) {
    const p = await fromUrl('https://www.swisstypefaces.com/fonts/' + slug + '/', name);
    assert.equal(p.family, name);
    assert.equal(splitStyle(name + ' Regular', directory)?.font.id, p.id);
  }
  const all = directory.find((f) => f.id === swiss.parent)!;
  const rows = [
    { title: 'Suisse', detail: 'Family of 6 subfamilies, 61 styles', id: '1' },
    { title: swiss.family, detail: 'Subfamily of 18 styles', id: '4', pack: swiss.family },
    { title: 'Regular', id: '15', pack: swiss.family },
    { title: 'Bold', id: '18', pack: swiss.family },
    { title: 'Suisse Works', detail: 'Subfamily of 8 styles', id: '15', pack: 'Suisse Works' },
    { title: 'Regular', id: '31', pack: 'Suisse Works' },
  ];
  assert.equal(chooseSwiss(swissChoices(all, rows), ['Regular']), undefined);
  const cuts = swissChoices(swiss, rows);
  assert.deepEqual(
    cuts.map((c) => c.name),
    [swiss.family + ' (18 styles)', 'Regular', 'Bold'],
  );
  assert.equal(chooseSwiss(cuts, ['Suisse Works Regular']), undefined);
  const packageName = swiss.family + ' (18 styles)';
  assert.equal(chooseSwiss(cuts, [swiss.family]), undefined);
  assert.equal(chooseSwiss(cuts, [packageName])?.length, 1);
  assert.equal(chooseSwiss(cuts, ['Regular', packageName]), undefined);
  assert.equal(directory.find((f) => f.id === 'foundry:swiss:only-extended')?.family, 'Only Extended');
  assert.equal(chooseSwiss(cuts, ['Regular', "Suisse Int'l Regular"]), undefined);
  const chosen = chooseSwiss(cuts, ['Regular', 'Bold'])!;
  const cart = [
    { title: "Suisse Int'l Regular", detail: '1 style', price: '225 CHF' },
    { title: "Suisse Int'l Bold", detail: '1 style', price: '225 CHF' },
  ];
  verifySwissCart(chosen, cart, '450 CHF', 45000);
  assert.throws(() => verifySwissCart(chosen, [...cart, cart[0]!], '675 CHF', 67500));
  assert.throws(() => verifySwissCart(chosen, [cart[0]!, cart[0]!], '450 CHF', 45000));
  assert.throws(() => verifySwissCart(chosen, cart, '450 CHF', 22500));
  assert.throws(() => verifySwissCart(chosen, cart, '399 CHF', 45000));
  assert.throws(() =>
    verifySwissCart(chosen, [cart[0]!, { ...cart[1]!, detail: '2 styles' }], '450 CHF', 45000),
  );
});
test('CHF amounts and private share links never become product links or public prices', () => {
  assert.equal(chfPrice('1,045.50\u00a0CHF'), 104550);
  for (const invalid of ['CHF 50', '50 EUR', '0 CHF', 'NaN CHF', '12,5 CHF'])
    assert.throws(() => chfPrice(invalid));
  const copy = 'https://swisstypefaces.com/cart/copy/ABCDEFGH';
  assert.equal(swissShare(copy), copy);
  assert.equal(productLink.safeParse(copy).success, false);
  for (const wrong of [
    copy + '?ref=buyer',
    copy.replace('https:', 'http:'),
    copy.replace('copy', 'view'),
    copy.replace('.com', '.com.example'),
  ])
    assert.throws(() => swissShare(wrong));
});
