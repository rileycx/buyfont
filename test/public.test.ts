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
