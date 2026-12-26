import test from 'node:test';
import assert from 'node:assert/strict';
import { isolated } from '../fixtures.js';
import { requestFont, fontOptions } from '../../src/engine.js';

const options = { skip: process.env.BUYFONT_TEST_SELECTIONS !== '1', timeout: 90000 };
const buyer = { licensee: 'Example Studio', domain: 'example.org' };
test(
  'DJR reads a package and an individual style with the current tier, no submissions',
  options,
  async (t) => {
    await isolated(t);
    const font = 'foundry:djr:forma';
    const choices = await fontOptions(font);
    assert.ok(choices.options?.styles.includes('Forma DJR Starter Pack'), choices.message);
    assert.ok(choices.options?.styles.includes('Forma DJR Regular'));
    for (const [style, visitors, tier] of [
      ['Forma DJR Starter Pack', 20000, 'Small'],
      ['Regular', 15000, 'Mini'],
    ] as const) {
      const p = await requestFont({
        ...buyer,
        font,
        monthlyVisitors: visitors,
        desktopComputers: 0,
        styles: [style],
      });
      assert.equal(p.status, 'manual_review', p.message);
      assert.equal(p.selection?.tier, tier, p.message);
      assert.ok(p.selection?.lines[0]?.includes(style));
      assert.match(p.selection?.lines[0] ?? '', /\$\d+/);
      assert.equal(p.offer, undefined);
      assert.equal(p.reviewId, undefined);
    }
  },
);
test('Lineto reads exact cuts, omits base prices, never submits', options, async (t) => {
  await isolated(t);
  const p = await requestFont({
    ...buyer,
    font: 'foundry:lineto:circular',
    monthlyPageviews: 15000,
    styles: ['Regular', 'Bold'],
  });
  assert.equal(p.status, 'manual_review', p.message);
  assert.deepEqual(p.selection?.lines, ['Circular Regular', 'Circular Bold'], p.message);
  assert.equal(p.offer, undefined);
  assert.equal(p.reviewId, undefined);
  assert.equal(p.actionUrl, 'https://lineto.com/typefaces/circular/pricing');
});

test(
  'Pangram Pangram checks web prices per style, never the default print price',
  options,
  async (t) => {
    await isolated(t);
    const result = await requestFont({
      ...buyer,
      font: 'foundry:pangram:neue-montreal',
      styles: ['Regular', 'Bold'],
      monthlyPageviews: 22500,
    });
    assert.equal(result.status, 'manual_review');
    assert.equal(result.selection?.tier, 'Web License', result.message);
    assert.equal(result.selection?.coverage, 'Up to 25,000 combined monthly pageviews');
    assert.match(result.selection!.lines[0]!, /^Regular · \$[\d,]+ USD$/);
    assert.match(result.selection!.lines[1]!, /^Bold · \$[\d,]+ USD$/);
    assert.equal(result.offer, undefined);
    assert.equal(result.reviewId, undefined);
  },
);
test('Swiss Typefaces filters the live style list to the selected subfamily', options, async (t) => {
  await isolated(t);
  const p = await fontOptions('foundry:swiss:euclid:circular-b');
  assert.ok(p.options?.styles.includes('Regular'), p.message);
  assert.ok(p.options?.styles.includes('Euclid Circular B (10 styles)'));
  assert.ok(!p.options?.styles.some((n) => n.includes('Circular A')));
  assert.equal(p.offer, undefined);
});
