import test from 'node:test';
import assert from 'node:assert/strict';
import { directory, splitStyle } from '../src/catalog/index.js';
import { cartProvider, selectionProvider } from '../src/capabilities.js';
import { matchCuts } from '../src/providers/selection.js';
import { packages, webTier } from '../src/providers/pangram.js';
import { requestFont } from '../src/engine.js';
import { isolated } from './fixtures.js';

test('Pangram Pangram filters old generated options and preserves package contents', () => {
  const items = packages([
    ' Hairline  ',
    'Regular',
    'Regular (D#EXAMPLE)',
    'Essentials (Regular, Italic, Bold, Bold Italic)',
    'Choose family',
    '  ',
  ]);
  assert.deepEqual(
    items.map((i) => i.name),
    ['Hairline', 'Regular', 'Essentials'],
  );
  assert.equal(items[2]!.detail, 'Regular, Italic, Bold, Bold Italic');
  const f = directory.find((e) => e.id === 'foundry:pangram:neue-montreal')!;
  assert.equal(selectionProvider(f), 'pangram');
  assert.equal(cartProvider(f), undefined);
  assert.equal(matchCuts(f, items, ['Bold']), undefined);
  assert.equal(matchCuts(f, items, ['Essentials'])?.length, 1);
  assert.equal(matchCuts(f, [...items, ...items], ['Regular']), undefined);
  assert.equal(splitStyle('PP Editorial New Bold', directory)?.font.seller, f.seller);
  assert.equal(
    splitStyle('PP Neue Montreal Arabic Regular', directory)?.font.id,
    'foundry:pangram:neue-montreal-arabic',
  );
});

test('Pangram tiers use only known web counts and their matching price', () => {
  const options = [
    'Up to 10k Pageviews/Month +$40',
    'Up to 25k Pageviews/Month +$90',
    'Up to 1M Pageviews/Month +$880',
    'Up to 2.5M Pageviews/Month +$1,100',
  ];
  assert.equal(webTier(options, 10000)?.limit, 10000);
  assert.equal(webTier(options, 10001)?.price, '$90');
  assert.equal(webTier(options, 25000)?.price, '$90');
  assert.equal(webTier(options, 2500000)?.limit, 2500000);
  assert.equal(webTier(options, 2500001), undefined);
  for (const v of [
    options.toReversed(),
    [options[0]!, ...options],
    ...[
      '1 workstation +$40',
      'Up to 10k Active Users/Month +$40',
      'Up to 10k Pageviews/Month +€40',
    ].map((x) => [x, ...options]),
  ])
    assert.equal(webTier(v, 15000), undefined);
});
test('Pangram asks for combined pageviews and never treats visitors as pageviews', async (t) => {
  await isolated(t);
  const p = await requestFont({
    font: 'foundry:pangram:editorial-new',
    styles: ['Bold'],
    licensee: 'Example',
    domain: 'example.org',
    monthlyVisitors: 17999,
    prepareCart: true,
  });
  assert.equal(p.status, 'needs_info');
  assert.deepEqual(
    p.questions?.map((q) => q.field),
    ['monthlyPageviews'],
  );
  assert.match(p.questions![0]!.prompt, /combined/);
  assert.equal(p.actionUrl, 'https://pangrampangram.com/products/editorial-new');
  assert.equal(p.offer, undefined);
});
