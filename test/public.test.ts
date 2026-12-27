import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { writeFile, readFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { publicCatalog } from '../src/registry.js';
import { inspectFoundry, manifestSchema, discoveryPath, publishedListings } from '../src/discovery.js';
import { planFonts } from '../src/plan.js';
import { profile } from '../src/vault.js';
import { manifest, testFoundry } from '../examples/foundry.mjs';
import { isolated } from './fixtures.js';

test('public data matches the package directory and cannot enable unreviewed checkout', async () => {
  const c = publicCatalog();
  assert.deepEqual(c, JSON.parse(await readFile('registry/v1/catalog.json', 'utf8')));
  const process = c.listings.find((x) => x.family === 'Klavika');
  assert.equal(process?.capability, 'link');
  assert.equal(process?.metric, 'monthlyPageviews');
  const shop = publishedListings(manifest)[0]!;
  assert.equal(shop.source, 'foundry');
  assert.equal(shop.id, 'community:fixture:specimen');
  assert.throws(() => manifestSchema.parse({ ...manifest, tokenEnv: 'BUYFONT_TOKEN_EXAMPLE' }));
  assert.throws(() => manifestSchema.parse({ ...manifest, origin: 'https://wrong.example' }));
  assert.throws(() =>
    manifestSchema.parse({ ...manifest, products: manifest.products.concat(manifest.products) }),
  );
  assert.throws(() =>
    manifestSchema.parse({ ...manifest, products: [{ ...manifest.products[0], styles: undefined }] }),
  );
});
test('research without network access handles mixed requests, project facts and separate traffic measures', async (t) => {
  await isolated(t);
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    attempts++;
    throw Error('No network');
  });
  await profile('studio', {
    licensee: 'Example Studio',
    domain: 'studio.example',
    monthlyPageviews: 1000,
    employees: 3,
  });
  const { items, missing } = await planFonts({
    fonts: [
      'Söhne Buch',
      'GT America',
      'Suisse Intl',
      'Klavika',
      'Inter Bold',
      'open:fraunces',
      'https://studio.example/missing',
      'No such font',
    ],
    offline: true,
    profile: 'studio',
    swissPlan: 'company',
  });
  assert.deepEqual(
    items.map((x) => x.status),
    [
      'commercial',
      'commercial',
      'commercial',
      'verify_seller',
      'open_catalog',
      'open_catalog',
      'choose_font',
      'choose_font',
    ],
  );
  assert(!missing.includes('licensee') && !missing.includes('monthlyPageviews'));
  assert(missing.includes('monthlyVisitors') && missing.includes('companyEmployees'));
  assert.equal(attempts, 0);
  assert(!JSON.stringify(items).includes('Example Studio'));
});
test('catalog-only stdio server exposes one tool, cannot see private records and ignores connected sellers', async (t) => {
  const home = await isolated(t);
  await writeFile(join(home, 'sellers.json'), 'deliberately unreadable as JSON');
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/cli.js', 'mcp', '--offline'],
    env: { BUYFONT_HOME: home },
    stderr: 'ignore',
  });
  const client = new Client({ name: 'public-test', version: '1' });
  await client.connect(transport);
  t.after(() => client.close());
  assert.deepEqual(
    (await client.listTools()).tools.map((t) => t.name),
    ['plan_fonts'],
  );
  const response = await client.callTool({
    name: 'plan_fonts',
    arguments: { fonts: ['Inter', 'Klavika', 'Söhne Buch'], offline: false },
  });
  assert.match(JSON.stringify(response.structuredContent), /Process Type Foundry/);
  assert.equal(
    (await client.callTool({ name: 'plan_fonts', arguments: { fonts: ['Inter'], profile: 'secret' } }))
      .isError,
    true,
  );
});
test('well-known discovery uses no credentials and never follows a seller redirect', async (t) => {
  const home = await isolated(t);
  const store = await testFoundry();
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    attempts++;
    assert.equal(url, manifest.origin + discoveryPath);
    assert.equal(options.redirect, 'error');
    assert.equal(new Headers(options.headers).has('authorization'), false);
    if (attempts === 2)
      return Response.json({
        ...manifest,
        origin: 'https://other.example',
        products: [{ ...manifest.products[0], url: 'https://other.example/product' }],
      });
    return store.handle(new Request(url, options));
  });
  assert.deepEqual(await inspectFoundry(manifest.origin), manifest);
  await assert.rejects(inspectFoundry(manifest.origin), /another seller/);
  await assert.rejects(inspectFoundry('https://foundry.example/secret'));
  await assert.rejects(readFile(join(home, 'sellers.json')));
  assert.equal(attempts, 2);
  assert.equal(store.count(), 0);
});

test('an explicit connection is pinned locally, never replaces a seller and resolves the configured SKU', async (t) => {
  const root = await isolated(t);
  const { connectFoundry, sellerCatalog } = await import('../src/checkout/seller.js');
  const shop = await testFoundry();
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) =>
    shop.handle(new Request(url, init)),
  );
  const item = await connectFoundry(manifest.origin, 'BUYFONT_TOKEN_EXAMPLE');
  assert.equal(item.products, 1);
  await assert.rejects(connectFoundry(manifest.origin, 'BUYFONT_TOKEN_DIFFERENT'), /already connected/);
  await assert.rejects(connectFoundry(manifest.origin, 'real-credential-is-forbidden'));
  const persisted = await readFile(join(root, 'sellers.d', 'fixture.json'), 'utf8');
  assert(!persisted.includes(shop.token));
  assert.equal((await sellerCatalog())[0]?.id, 'direct:fixture:specimen');
  assert.equal(
    (await planFonts({ fonts: ['direct:fixture:specimen'], offline: true })).items[0]?.status,
    'commercial',
  );
  assert.equal(shop.count(), 0);
});

test('a foundry can publish from its own domain without joining the directory or enabling payment', async (t) => {
  const home = await isolated(t);
  const { followFoundry, unfollowFoundry } = await import('../src/catalog/follow.js');
  const { requestFont } = await import('../src/engine.js');
  let hits = 0;
  const data = {
    ...manifest,
    products: [
      { ...manifest.products[0], family: 'New Private Catalog Family', aliases: ['Catalog Alias'] },
    ],
  };
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, data.origin + discoveryPath);
    assert.equal(init.redirect, 'error');
    assert.equal(new Headers(init.headers).has('authorization'), false);
    hits++;
    return Response.json(data);
  });
  const saved = await followFoundry(data.origin);
  const { findFonts } = await import('../src/engine.js');
  assert.equal(
    (await findFonts(data.products[0]!.url!, true)).results[0]?.id,
    'followed:fixture:specimen',
  );
  assert.equal(saved.status, 'followed');
  assert.equal(saved.checkout, 'link');
  assert.equal((await followFoundry(data.origin)).status, 'unchanged');
  const source = JSON.parse(await readFile(join(home, 'catalogs.d', 'fixture.json'), 'utf8'));
  assert.equal(source.checkout, 'link');
  assert.equal(source.tokenEnv, undefined);
  const fonts = ['New Private Catalog Family', 'Catalog Alias Regular'];
  const result = await planFonts({ fonts, offline: true });
  for (const item of result.items) {
    assert.equal(item.status, 'verify_seller');
    assert.ok('id' in item && item.id === 'followed:fixture:specimen');
  }
  const disconnected = await requestFont({
    font: 'followed:fixture:specimen',
    prepareCart: true,
    styles: ['Regular'],
  });
  assert.equal(disconnected.status, 'manual_review');
  assert.equal(disconnected.reviewId, undefined);
  assert.deepEqual(disconnected.options?.styles, ['Regular']);
  assert.equal((await planFonts({ fonts, offline: true }, true)).items[0]!.status, 'choose_font');
  assert.equal(hits, 2);
  data.products[0]!.family = 'Revised Catalog Name';
  await assert.rejects(followFoundry(data.origin), /refresh/);
  assert.equal((await followFoundry(data.origin, true)).status, 'refreshed');
  const original = data.origin;
  data.origin = 'https://another.example';
  data.products[0]!.url = data.origin + '/fonts/specimen';
  await assert.rejects(followFoundry(data.origin, true), /origin has changed/);
  await unfollowFoundry(original);
  assert.equal((await planFonts({ fonts, offline: true })).items[0]!.status, 'choose_font');
});
test('independent seller rules distinguish staff, company size, visitors, views and page loads', async (t) => {
  await isolated(t);
  const fonts = [
    'Name Sans',
    'Apoc',
    'Aeonik',
    'Obviously',
    'General Grotesque',
    'Noe Display',
    'GT America',
    'Oculi Display Regular',
    'ABC Diatype',
  ];
  const { items } = await planFonts({ fonts, offline: true });
  assert.deepEqual(
    items.map((x) => ('metric' in x ? x.metric : undefined)),
    [
      'companyEmployees',
      'companyEmployees',
      'monthlyPageviews',
      'monthlyPageviews',
      'monthlyPageviews',
      'monthlyVisitors',
      'monthlyVisitors',
      'monthlyViews',
      'employees',
    ],
  );
  await profile('team', {
    licensee: 'Example',
    domain: 'example.org',
    employees: 350,
    monthlyPageviews: 9000,
  });
  const { missing } = await planFonts({ fonts, offline: true, profile: 'team' });
  assert.ok(
    missing.includes('companyEmployees') &&
      missing.includes('monthlyViews') &&
      missing.includes('monthlyVisitors'),
  );
  assert.ok(!missing.includes('employees') && !missing.includes('monthlyPageviews'));
});

test('known names resolve locally and an opt-in connection only replaces its exact public listing', async (t) => {
  await isolated(t);
  const { searchFonts } = await import('../src/catalog/index.js');
  const { findFonts } = await import('../src/engine.js');
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    throw Error('No network');
  });
  const result = await planFonts({
    fonts: ['Inter Bold', 'Söhne Buch', 'Klavika', 'ABC Diatype Regular'],
  });
  assert.deepEqual(
    result.items.map((f) => f.status),
    ['open_catalog', 'commercial', 'verify_seller', 'commercial'],
  );
  const original = (await findFonts('Klavika')).results[0]!;
  const extra = [
    {
      ...original,
      source: 'direct' as const,
      id: 'direct:example:klavika',
      publishedStyles: ['Special Cut'],
    },
  ];
  const resolved = await searchFonts('Klavika Special Cut', { extra });
  assert.deepEqual(resolved.interpretation, { family: 'Klavika', style: 'Special Cut' });
  assert.equal(resolved.results[0]?.id, extra[0]?.id);
  const other = await searchFonts('Klavika', {
    extra: [{ ...extra[0]!, url: 'https://different.example/klavika' }],
  });
  assert.equal(other.results.filter((f) => f.family === 'Klavika').length, 2);
  assert.equal(calls, 0);
});
