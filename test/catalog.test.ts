import { test } from 'node:test';
import assert from 'node:assert/strict';
import { directory, fromUrl, splitStyle, cleanPrompt } from '../src/catalog/index.js';
import { agentTask, requestFont } from '../src/engine.js';
import { companyTier } from '../src/providers/dinamo.js';
import { pageviewTier } from '../src/providers/klim.js';
import { visitorTier } from '../src/providers/grilli.js';
import { storeTier } from '../src/providers/fontdue.js';
import { inspectFile, inspectCSS } from '../src/identify.js';
import { domain, productLink, normalize } from '../src/types.js';
import { profile } from '../src/vault.js';
import { readFile } from 'node:fs/promises';
import { isolated } from './fixtures.js';

test('seller directory entries have unique IDs and public addresses', () => {
  assert.equal(new Set(directory.map((f) => f.id)).size, directory.length);
  for (const f of directory) {
    assert.ok(f.family.trim());
    assert.ok(productLink.safeParse(f.url).success, f.url);
    if (f.termsUrl) assert.ok(productLink.safeParse(f.termsUrl).success, f.termsUrl);
    if (f.parent)
      assert.ok(
        directory.some(
          (s) =>
            s.id === f.parent &&
            s.seller === f.seller &&
            new URL(s.url).origin === new URL(f.url).origin,
        ),
        f.id,
      );
  }
});
test('public product URLs, aliases and subfamily names resolve without following arbitrary links', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    assert.fail('Unexpected network request');
  });
  const pairs = [
    ['https://klim.co.nz/fonts/soehne-mono/', 'Söhne Mono'],
    ['https://www.grillitype.com/font/gt-america/buy', 'GT America'],
    ['https://abcdinamo.com/typefaces/diatype', 'ABC Diatype'],
    ['https://abcdinamo.com/buy/diatype', 'ABC Diatype'],
    ['https://www.marksimonson.com/fonts/view/proxima-nova/', 'Proxima Nova'],
  ] as const;
  for (const [url, family] of pairs) assert.equal((await fromUrl(url)).family, family);
  assert.equal((await fromUrl(pairs[2][0], 'Diatype Mono')).family, 'ABC Diatype Mono');
  const unknown = await fromUrl('https://foundry.example/buy/rare', 'Rare Serif');
  assert.equal(unknown.source, 'web');
  for (const unsafe of [
    'http://example.org/face',
    'https://example.org/checkout/cart',
    'https://example.org/SHARED-cart/123',
    'https://shop.example.org/listing?signature=secret',
    'https://example.com/%63art/abc',
    'https://name:password@x.example/font',
    'https://127.0.0.1/x',
    'https://example.com/buy/12345:1',
    'https://example.com/fonts/#token=private',
  ])
    await assert.rejects(fromUrl(unsafe));
});
test('single-line domains and local family identification keep international names', async () => {
  assert.equal(domain.parse('HTTPS://ExaMple.org/'), 'example.org');
  assert.equal(domain.parse('bücher.example'), 'xn--bcher-kva.example');
  assert.equal(domain.safeParse('https://example.org/free').success, false);
  assert.equal(normalize('ABC_Diatype-Mono'), 'abc diatype mono');
  const source = `@import "https://ignored.example/x.css";
    @font-face {font-family:"Söhne";src:url(https://ignored.example/file);font-weight:400}
    :root{--title:'Diatype Mono', sans-serif;--other:var(--other)}
    h1{font-family:var(--title);font-weight:700}
    p{font:italic 500 12px/1.3 "Söhne", serif}
    aside{font-family:var(--missing, "Noto Sans JP"), system-ui}
    small{font-family:var(--other)}`;
  assert.deepEqual(
    inspectCSS(source).map((f) => [f.family, f.styles]),
    [
      ['Söhne', ['400', '500 italic']],
      ['Diatype Mono', ['700']],
      ['Noto Sans JP', []],
    ],
  );
  assert.throws(() => inspectCSS('p{color:'));
  await assert.rejects(inspectFile('bad.woff2', Buffer.alloc(128)));
  const list = await inspectFile('demo.woff2', await readFile('dist/assets/inter.woff2'));
  assert.equal(list[0]?.family, 'Inter');
  assert.match(list[0]!.styles[0]!, /100–900/);
});
test('recognizes a style only after an unambiguous family and preserves longer editions', () => {
  for (const [input, family, style] of [
    ['Buy “ABC Diatype Mono Regular”', 'ABC Diatype Mono', 'Regular'],
    ['Soehne Buch', 'Söhne', 'Buch'],
    ['GT America Standard Regular', 'GT America', 'Standard Regular'],
    ['Tiempos Text Regular', 'Tiempos Text', 'Regular'],
  ] as const) {
    const result = splitStyle(cleanPrompt(input), directory);
    assert.equal(result?.font.family, family);
    assert.equal(result?.style, style);
  }
  assert.equal(splitStyle('Söhne Mono', directory), undefined);
  assert.equal(splitStyle('Diatype invented edition', directory), undefined);
});
test('different pricing units do not get silently substituted', async (t) => {
  await isolated(t);
  const project = {
    domain: 'example.org',
    licensee: 'Example',
    employees: 12,
    role: 'self' as const,
    styles: ['Regular'],
  };
  const klim = await requestFont({ font: 'foundry:klim:soehne', ...project, monthlyVisitors: 10000 });
  assert.deepEqual(
    klim.questions?.map((q) => q.field),
    ['monthlyPageviews'],
  );
  const gt = await requestFont({
    font: 'foundry:grilli:gt-america',
    ...project,
    monthlyPageviews: 50000,
  });
  assert.deepEqual(
    gt.questions?.map((q) => q.field),
    ['monthlyVisitors'],
  );
  const dinamo = await requestFont({ font: 'dinamo:diatype', ...project });
  assert.deepEqual(
    dinamo.questions?.map((q) => q.field),
    ['enterprise'],
  );
  assert.equal(
    (await requestFont({ font: 'dinamo:diatype', ...project, enterprise: true, prepareCart: true }))
      .status,
    'manual_review',
  );
  assert.equal(
    (
      await requestFont({
        font: 'fontdue:mass:md-nichrome',
        ...project,
        employees: 301,
        prepareCart: true,
      })
    ).status,
    'manual_review',
  );
  assert.equal(
    (await requestFont({ font: 'dinamo:diatype', ...project, use: 'app' })).status,
    'manual_review',
  );
});
test('a profile reduces repeated questions and planning never creates a seller bag', async (t) => {
  await isolated(t);
  await profile('studio', {
    domain: 'example.org',
    licensee: 'Example',
    employees: 7,
    role: 'self',
    enterprise: false,
  });
  const plan = await requestFont(
    {
      font: 'dinamo:diatype',
      profile: 'studio',
      domain: 'project.example',
      styles: ['Regular'],
      prepareCart: true,
    },
    false,
  );
  assert.equal(plan.status, 'ready_to_prepare');
  assert.equal(plan.request.domain, 'project.example');
  assert.equal(plan.request.licensee, 'Example');
  assert.equal(plan.request.prepareCart, false);
  assert.match(agentTask({ ...plan, actionUrl: 'https://shop.example/shared-cart/abc' }), /Example/);
  assert.doesNotMatch(
    agentTask({ ...plan, actionUrl: 'https://shop.example/shared-cart/abc' }),
    /shared-cart/,
  );
});
test('smallest qualifying live tiers, exact boundaries, gaps and quote-only options', () => {
  const row = (n: number) => ({ longName: 'Up to ' + n + ' people', name: String(n) });
  const conf = {
    sizes: [
      {
        key: 'company',
        values: {
          2: row(12),
          3: row(25),
          1: { ...row(16), hideInBuyingPanel: true },
          5: { ...row(20), onRequest: true },
        },
      },
    ],
  };
  assert.equal(companyTier(conf, 12)?.key, '2');
  assert.equal(companyTier(conf, 13)?.cap, 25);
  assert.equal(companyTier(conf, 26), undefined);
  assert.equal(pageviewTier(['100,000', '40,000', 'Request a quote'], 35000)?.count, 40000);
  assert.equal(
    visitorTier(
      ['25k monthly unique visitors Web license', '1.5m monthly unique visitors Web license'],
      25001,
    )?.count,
    1500000,
  );
  assert.equal(storeTier('mass', ['11–25 people', 'Up to 5 people', '6–10 people'], 10)?.count, 10);
  assert.equal(storeTier('mass', ['11–25 people'], 3), undefined);
  assert.equal(
    storeTier('dopestype', ['10K monthly visitors', '1M monthly visitors'], 10001)?.count,
    1000000,
  );
  assert.equal(storeTier('domicile', ['50 000 visitors'], 27000)?.count, 50000);
  assert.equal(storeTier('fort', ['50M+ Pageviews per Month'], 50000001), undefined);
});

test('narrow product names, collection and individual cut are kept distinct', async () => {
  const family = splitStyle('Druk Wide Super', directory);
  assert.equal(family?.font.family, 'Druk Wide');
  assert.equal(family?.style, 'Super');
  assert.equal(
    (await fromUrl('https://commercialtype.com/catalog/druk/druk_wide')).id,
    family?.font.id,
  );
  assert.equal((await fromUrl('https://commercialtype.com/catalog/druk')).family, 'Druk Collection');
  assert.equal((await fromUrl('https://commercialtype.com/catalog/druk/druk')).family, 'Druk');
  assert.equal(
    (await fromUrl('https://www.swisstypefaces.com/fonts/suisse/', 'Suisse International')).family,
    'Suisse Int’l',
  );
  assert.equal(
    (await fromUrl('https://pangrampangram.com/products/monument-extended')).family,
    'PP Monument Extended',
  );
  assert.equal(productLink.safeParse('https://commercialtype.com/shared_carts/private').success, false);
});

test('new cart planners require the exact duration and treat bundled seats separately', async (t) => {
  await isolated(t);
  const input = {
    styles: ['Regular'],
    domain: 'example.org',
    licensee: 'Example Studio',
    monthlyPageviews: 40000,
    monthlyVisitors: 22000,
    role: 'self' as const,
  };
  const latin = { ...input, font: 'fontdue:latin:recoleta', styles: ['Basic Regular'] };
  assert.deepEqual(
    (await requestFont(latin)).questions?.map((q) => [q.field, q.choices]),
    [['licenseTerm', ['Annual']]],
  );
  assert.equal(
    (await requestFont({ ...latin, licenseTerm: 'Perpetual', prepareCart: true })).status,
    'manual_review',
  );
  assert.equal((await requestFont({ ...latin, licenseTerm: 'annual' })).status, 'ready_to_prepare');
  const identity = await requestFont({ ...input, font: 'fontdue:identity:allrounder-grotesk' });
  assert.deepEqual(identity.questions?.at(-1)?.choices, ['1 year', '3 years', '5 years', 'Perpetual']);
  const bundled = { ...input, font: 'foundry:jtd:oculi', styles: ['Display Regular'] };
  assert.deepEqual(
    (await requestFont(bundled)).questions?.map((q) => q.field),
    ['monthlyViews', 'desktopComputers'],
  );
  assert.equal(
    (await requestFont({ ...bundled, monthlyViews: 30000, desktopComputers: 0 })).status,
    'ready_to_prepare',
  );
  assert.equal(
    (await requestFont({ ...input, font: 'fontdue:jockey:marie', employees: 251 })).status,
    'manual_review',
  );
  assert.equal(
    (await requestFont({ ...input, font: 'fontdue:nord:stockinette', licenseTerm: 'Annual' })).status,
    'manual_review',
  );
  assert.equal(splitStyle('Recoleta Basic Regular', directory)?.style, 'Basic Regular');
  assert.equal(
    (await fromUrl('https://www.latinotype.com/typefaces/corporative-soft-complete')).family,
    'Corporative Soft',
  );
  assert.equal((await fromUrl('https://jtdtype.com/typeface/Oculi')).id, 'foundry:jtd:oculi');
});
test('tiers are seller-specific even when two shops count the same usage', () => {
  const caps = ['25.000 page views per month', '100.000 page views per month'];
  assert.equal(storeTier('latin', caps, 25000)?.count, 25000);
  assert.equal(storeTier('latin', caps, 25001)?.count, 100000);
  assert.equal(storeTier('latin', ['1.500.000 page views per month'], 1222000)?.count, 1500000);
  assert.equal(storeTier('identity', caps, 24000), undefined);
  assert.equal(storeTier('identity', ['1.500.000 pageviews / month'], 1200000)?.count, 1500000);
  assert.equal(storeTier('jtd', ['Up To 1,000,000 Monthly Views'], 720000)?.count, 1000000);
  assert.equal(storeTier('jtd-computers', ['Up To 5 Computers', 'Up To 20 Computers'], 0)?.count, 5);
  assert.equal(storeTier('jtd-computers', ['Up To 5 Computers'], 6), undefined);
  assert.equal(storeTier('jockey', ['Company Size: up to 25 people'], 15)?.count, 25);
  assert.equal(
    storeTier('nord', ['50k pageviews per month', '10M pageviews per month'], 52000)?.count,
    10000000,
  );
});

test('commercial plans surface earlier records only for matching license owner and domain', async (t) => {
  await isolated(t);
  const { importProof } = await import('../src/import.js');
  const input = {
    family: 'ABC Diatype',
    styles: ['Bold'],
    licensee: 'Taylor Studio',
    domain: 'studio.example',
    source: 'https://abcdinamo.com/typefaces/diatype',
    orderId: 'EX-909',
  };
  await importProof(input, {
    'license.txt': Buffer.from('Private test license'),
    'receipt.txt': Buffer.from('Private receipt test'),
  });
  const request = {
    font: 'dinamo:diatype',
    styles: ['Bold'],
    licensee: 'Taylor Studio',
    domain: 'studio.example',
  };
  const match = await requestFont(request, false);
  assert.equal(match.status, 'needs_info');
  assert.equal(match.previous?.[0]?.orderId, 'EX-909');
  assert.equal(match.previous?.[0]?.kind, 'imported');
  assert.doesNotMatch(JSON.stringify(match), /Private test license|Private receipt test/);
  assert.equal(
    (await requestFont({ ...request, licensee: 'Different Studio' }, false)).previous,
    undefined,
  );
  assert.equal(
    (await requestFont({ ...request, domain: 'another.example' }, false)).previous,
    undefined,
  );
  assert.equal(
    (await requestFont({ ...request, font: 'foundry:klim:soehne' }, false)).previous,
    undefined,
  );
});
