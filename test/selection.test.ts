import test from 'node:test';
import assert from 'node:assert/strict';
import { directory, exact, fromUrl, nameMatches, splitStyle } from '../src/catalog/index.js';
import { cartProvider, selectionProvider } from '../src/capabilities.js';
import { djrTier, matchCuts, verifyTiers } from '../src/providers/selection.js';
import { agentTask, requestFont } from '../src/engine.js';
import { isolated } from './fixtures.js';

const forma = directory.find((f) => f.id === 'foundry:djr:forma')!;
const circular = directory.find((f) => f.id === 'foundry:lineto:circular')!;

test('a related edition gets a suggestion only, never an exact name or a substituted script', async () => {
  for (const s of ['Circular Std', 'CircularStd', 'Circular Std Bold', 'Circular Standard']) {
    assert.ok(nameMatches(circular, s));
    assert.equal(exact(circular, s), false);
    assert.equal(splitStyle(s, [circular]), undefined);
  }
  assert.ok(exact(circular, 'LL Circular'));
  assert.equal((await fromUrl(circular.url + '/pricing')).id, circular.id);
  const link = 'https://lineto.com/typefaces/brown?set=brown-grk';
  const script = await fromUrl(link);
  assert.equal(script.source, 'web');
  assert.equal(script.url, link);
  assert.equal((await fromUrl('https://djr.com/forma')).id, forma.id);
  const berkeley = await fromUrl('https://usgraphics.com/products/berkeley-mono');
  assert.ok(exact(berkeley, 'TX-02'));
  assert.match(berkeley.notes!.join(' '), /MX-012/);
});

test('live style checks ask for missing facts together, never enable cart preparation', async (t) => {
  await isolated(t);
  for (const font of [forma, circular]) {
    assert.equal(cartProvider(font), undefined);
    assert.ok(selectionProvider(font));
    const p = await requestFont({ font: font.id, prepareCart: true });
    assert.equal(p.status, 'needs_info');
    assert.deepEqual(
      p.questions?.map((q) => q.field),
      [
        'styles',
        'licensee',
        'domain',
        ...(font === forma ? ['monthlyVisitors', 'desktopComputers'] : ['monthlyPageviews']),
      ],
    );
    assert.equal(p.reviewId, undefined);
    assert.equal(p.offer, undefined);
  }
  const custom = await requestFont({
    font: forma.id,
    styles: ['Regular'],
    licensee: 'Example Studio',
    domain: 'example.org',
    monthlyVisitors: 2000001,
    desktopComputers: 0,
  });
  assert.equal(custom.status, 'manual_review');
  assert.match(custom.message, /custom quote/);
  assert.match(custom.inquiry!.body, /2,000,001/);
  assert.ok(!custom.selection);
  const task = agentTask({
    ...custom,
    selection: { tier: 'Custom', lines: ['Ask DJR'], checkedAt: new Date().toISOString() },
  });
  assert.match(task, /Tier to verify — Custom/);
  assert.match(task, /Ask DJR/);
});
test('select both desktop and web capacity with inclusive boundaries and no student or test rates', () => {
  for (const [visitors, workstations, tier] of [
    [15000, 3, 'Mini'],
    [15001, 0, 'Small'],
    [1, 8, 'Small'],
    [1, 9, 'Medium'],
    [500000, 15, 'Medium'],
    [500001, 15, 'Large'],
    [1000000, 30, 'Large'],
    [1, 31, 'Extra Large'],
    [2000000, 60, 'Extra Large'],
    [2000001, 0, undefined],
    [50, 61, undefined],
  ] as const) {
    assert.equal(djrTier(visitors, workstations)?.tier, tier);
  }
  const rows = ['Mini', 'Small', 'Medium', 'Large', 'Extra Large'].map((title, i) => ({
    id: 'license-' + title.toLowerCase().replace(' ', '-'),
    text:
      title +
      ' For use not exceeding: ' +
      [3, 8, 15, 30, 60][i] +
      ' workstations for print/desktop use ' +
      ['15,000', '100,000', '500,000', '1\u00a0million', '2 million'][i] +
      ' monthly unique web visitors and other uses',
  }));
  verifyTiers(rows);
  assert.throws(() => verifyTiers(rows.slice(1)), /changed/);
  rows[0]!.text = rows[0]!.text.replace('visitors', 'pageviews');
  assert.throws(() => verifyTiers(rows), /changed/);
});
test('a request for one style cannot switch to a package or combine ambiguous rows', () => {
  const rows = [
    { name: 'Forma DJR Regular' },
    { name: 'Forma DJR Regular Starter Pack' },
    { name: 'Forma DJR UI Regular' },
  ];
  assert.deepEqual(matchCuts(forma, rows, ['Regular']), [rows[0]]);
  assert.deepEqual(matchCuts(forma, rows, ['Forma DJR UI Regular']), [rows[2]]);
  assert.equal(matchCuts(forma, rows.slice(1), ['Regular']), undefined);
  assert.equal(matchCuts(forma, [...rows, { name: 'Regular' }], ['Regular']), undefined);
  assert.equal(matchCuts(forma, rows, ['Regular', 'Forma DJR Regular']), undefined);
  assert.equal(matchCuts(forma, rows, ['Regular', 'Bold']), undefined);
});

test('pageview selection checks the entire list and never rounds a request down', async () => {
  const { pageviewTier } = await import('../src/providers/pageviews.js');
  const a = ['500k monthly page views', '2M monthly page views', '5M monthly page views'];
  const b = ['50k pageviews per month', '500k pageviews per month', '1M pageviews per month'];
  assert.equal(pageviewTier(a, 500000, 'ohno')?.limit, 500000);
  assert.equal(pageviewTier(a, 500001, 'ohno')?.limit, 2000000);
  assert.equal(pageviewTier(a, 5000001, 'ohno'), undefined);
  assert.equal(pageviewTier(b, 500000, 'general')?.index, 1);
  assert.equal(pageviewTier(b, 500001, 'general')?.label, '1M pageviews per month');
  assert.equal(pageviewTier([...a, '1M monthly page views'], 10, 'ohno'), undefined);
  assert.equal(pageviewTier([...a, '2M monthly visitors'], 10, 'ohno'), undefined);
  assert.equal(pageviewTier(b, 1200, 'ohno'), undefined);
  assert.equal(
    pageviewTier(['50k pageviews per month', '50k pageviews per month'], 10, 'general'),
    undefined,
  );
});
