import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolated } from './fixtures.js';
import { requestFont, draftInquiry } from '../src/engine.js';
import { composeInquiry } from '../src/inquiry.js';

test('an enterprise request stays a draft and discloses only the relevant pricing metric', async (t) => {
  await isolated(t);
  const plan = await requestFont({
    font: 'dinamo:diatype',
    styles: ['Regular'],
    prepareCart: true,
    licensee: 'Example Studio',
    domain: 'example.org',
    role: 'client',
    employees: 1400,
    enterprise: true,
    monthlyPageviews: 54500,
    monthlyVisitors: 292,
  });
  assert.equal(plan.status, 'manual_review');
  assert.equal(plan.reviewId, undefined);
  assert.equal(plan.offer, undefined);
  assert.equal(plan.inquiry?.subject, 'Enterprise license quote for ABC Diatype on the web');
  for (const phrase of [
    'Example Studio',
    'example.org',
    'Regular',
    '1,400',
    'client',
    'renewal',
    'taxes',
    'WOFF2',
  ])
    assert.ok(plan.inquiry!.body.includes(phrase), phrase);
  assert.doesNotMatch(
    plan.inquiry!.body,
    /54500|54,500|292|revenue|publicly|review_checkout|agent|pending|paymentLabel/,
  );
});
test('a custom public product page generates an unsent message without tracking or guesses', async (t) => {
  await isolated(t);
  const url = 'https://foundry.example/products/my-type?utm_source=my-project#offer';
  const plan = await requestFont({ font: url });
  assert.equal(plan.inquiry?.subject, 'License quote for a website');
  assert.ok(plan.inquiry!.body.includes('https://foundry.example/products/my-type'));
  assert.doesNotMatch(plan.inquiry!.body, /my-project|#offer|License owner|Regular|my-type in/);
  const named = await requestFont({
    font: 'A & B',
    sellerUrl: url,
    styles: ['Ⅲ Italic'],
    domain: 'example.com',
    licensee: 'Équipe',
    use: 'desktop',
  });
  assert.match(named.inquiry!.body, /A & B in a desktop project/);
  assert.match(named.inquiry!.body, /Ⅲ Italic/);
  assert.doesNotMatch(named.inquiry!.body, /example\.com|WOFF2|my-project|#offer/);
});
test('open font kits and simulations do not send the buyer to a commercial licensing desk', () => {
  for (const source of ['open', 'demo'] as const) {
    assert.equal(
      composeInquiry(
        { source, id: 'example', family: 'Sample', seller: 'Demo', url: 'https://example.org' },
        { use: 'web' },
      ),
      undefined,
    );
  }
});
test('a request for a known listing never prepares a cart when only drafting', async (t) => {
  await isolated(t);
  const result = await draftInquiry({
    font: 'foundry:swiss:suisse:intl',
    styles: ['Regular'],
    companyEmployees: 21,
    employees: 392,
    swissPlan: 'company',
    sharingExtension: false,
    prepareCart: true,
    monthlyVisitors: 267,
    licensee: 'Example',
    domain: 'example.org',
  });
  assert.equal(result.status, 'manual_review');
  assert.ok(result.inquiry!.body.includes('Suisse Int’l'));
  assert.ok(result.inquiry!.body.includes('21'));
  assert.ok(!result.inquiry!.body.includes('267'));
  assert.match(result.inquiry!.body, /Sharing Extension — exclude/);
  assert.doesNotMatch(result.inquiry!.body, /392/);
  assert.equal(result.request.prepareCart, false);
});
