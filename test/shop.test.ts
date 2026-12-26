import test from 'node:test';
import assert from 'node:assert/strict';
import { checkVariant, nextTier, planShop, shopHandoff } from '../src/providers/shop.js';
import type { Font } from '../src/types.js';

const listing: Font = {
  id: 'shop:Example:1234567890abcdef',
  family: 'Example Sans Book',
  seller: 'MyFonts',
  url: 'https://www.myfonts.com/products/example-sans-book',
  source: 'shop',
  metric: 'monthlyPageviews',
  webOffer: true,
};
const volume = '25,000 pageviews per month';
const options = [
  { name: 'License tier', label: 'Webfonts' },
  { name: 'License volume', label: volume },
];
const testVariant = {
  id: 'gid://shopify/ProductVariant/12345',
  title: listing.family,
  url: listing.url,
  options,
  availability: { available: true },
  requires: { shipping: false, selling_plan: false },
  price: { amount: 4900, currency: 'USD' },
  seller: {
    name: 'MyFonts',
    domain: 'myfonts-production.myshopify.com',
    url: 'https://www.myfonts.com',
  },
  checkout_url: 'https://www.myfonts.com/buy/12345:1',
};
test('a MyFonts web link requires the listing, tier, quantity and actual variant to agree', () => {
  assert.deepEqual(checkVariant(testVariant, volume, listing), {
    url: testVariant.checkout_url,
    subtotal: testVariant.price,
  });
  for (const patch of [
    { options: [{ ...options[0]!, label: 'Desktop' }, options[1]!] },
    { options: [{ ...options[0]!, label: 'Electronic Doc' }, options[1]!] },
    { options: [options[0]!, { ...options[1]!, label: '100,000 pageviews per month' }] },
    { title: 'Example Sans Demi' },
    { availability: { available: false } },
    { requires: { shipping: true, selling_plan: false } },
    { requires: { shipping: false, selling_plan: true } },
    { price: { amount: 0, currency: 'USD' } },
    { url: 'https://www.myfonts.com/products/example-sans-other' },
    { checkout_url: 'https://www.myfonts.com/buy/12345:2' },
    { checkout_url: 'https://www.myfonts.com/buy/54321:1' },
    { seller: { ...testVariant.seller, domain: 'different.example' } },
    { checkout_url: 'https://shop.example/buy/12345:1' },
  ])
    assert.throws(() => checkVariant({ ...testVariant, ...patch }, volume, listing));
});
test('volume selection ignores unavailable, differently metered and invented tiers', () => {
  const values = [
    { label: '1,000,000 pageviews per month', available: true },
    { label: volume, available: true },
    { label: '5,000 pageviews per month', available: false },
    { label: '2,500 pageviews per month', available: true, exists: false },
    { label: '200 visitors', available: true },
    { label: '10,00 pageviews per month', available: true },
  ];
  const p = { options: [{ name: 'License volume', values }] };
  assert.equal(nextTier(p, 1)?.cap, 25000);
  assert.equal(nextTier(p, 25000)?.cap, 25000);
  assert.equal(nextTier(p, 25001)?.cap, 1000000);
  assert.equal(nextTier(p, 1000001), undefined);
});
test('different styles or missing pageviews stop before a Shop lookup', async () => {
  const request = { font: listing.id, use: 'web' as const, prepareCart: false, monthlyVisitors: 12500 };
  const plan = await planShop(request, listing);
  assert.equal(plan.status, 'needs_info');
  assert.deepEqual(
    plan.questions?.map((q) => q.field),
    ['licensee', 'domain', 'monthlyPageviews'],
  );
  const named = await planShop({ ...request, licensee: 'Owner', monthlyPageviews: 12000 }, listing);
  assert.deepEqual(
    named.questions?.map((q) => q.field),
    ['domain'],
  );
  assert.equal((await planShop({ ...request, styles: ['Bold'] }, listing)).status, 'manual_review');
  assert.equal((await planShop(request, { ...listing, webOffer: false })).status, 'manual_review');
});

test('Shop handoff keeps the exact web variant, US context and explicit human review', () => {
  const { createCheckout } = shopHandoff(testVariant);
  assert.equal(createCheckout.shop, testVariant.seller.domain);
  assert.deepEqual(createCheckout.checkout, {
    line_items: [{ item: { id: testVariant.id }, quantity: 1 }],
    context: { address_country: 'US', currency: 'USD', reviewer: 'human' },
  });
  assert.ok(createCheckout.meta['idempotency-key']);
  assert.notEqual(
    createCheckout.meta['idempotency-key'],
    shopHandoff(testVariant).createCheckout.meta['idempotency-key'],
  );
  assert.doesNotMatch(
    JSON.stringify(createCheckout),
    /payment|licensee|example\.org|email|pageviews|secret/,
  );
  assert.throws(() =>
    shopHandoff({ ...testVariant, seller: { ...testVariant.seller, domain: 'other.example' } }),
  );
});
