import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { marketFamilies, collectionsSchema, productHandle } from '../src/catalog/marketplace.js';
import { fromUrl, splitStyle, directory } from '../src/catalog/index.js';
import { agentTask, draftInquiry, findFonts, fontOptions, requestFont } from '../src/engine.js';
import { agentPlan } from '../src/agent.js';
import { planFonts } from '../src/plan.js';
import { collectionCut } from '../src/providers/shop.js';
import { publicCatalog } from '../src/registry.js';
import { profile, saveKit } from '../src/vault.js';
import type { Font } from '../src/types.js';
import { isolated } from './fixtures.js';

const gotham = marketFamilies.find((x) => x.family === 'Gotham')!;
const title = 'Gotham Book';
const url = 'https://www.myfonts.com/products/book-gotham-1144285';
const buyer = { licensee: 'Example Studio', domain: 'sample.example.org', monthlyPageviews: 22500 };

test('source data retains the named publisher and joins the stable, link-only registry by ID', async () => {
  const data = collectionsSchema.parse(JSON.parse(await readFile('registry/myfonts.json', 'utf8')));
  const { listings } = publicCatalog();
  assert.ok(data.collections.length >= 95);
  for (const entry of data.collections) {
    const font = await fromUrl('https://www.myfonts.com/collections/' + entry.handle);
    assert.equal(font.publisher, entry.publisher);
    assert.equal(font.family, entry.family);
    assert.equal(font.id, 'myfonts:' + entry.handle);
    assert.equal(listings.find((x) => x.id === font.id)?.capability, 'link');
  }
  assert.ok(!listings.some((x) => x.seller === 'Apple'));
});

test('25 common requests resolve to 20 sellers, four edition questions and one rights reference offline', async (t) => {
  let network = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    network++;
    throw Error('Offline');
  });
  const expected: Record<string, string> = {
    'Helvetica Neue': 'choose_font',
    Gotham: 'MyFonts',
    'Helvetica Now': 'MyFonts',
    'Futura PT': 'MyFonts',
    'Avenir Next': 'MyFonts',
    Garamond: 'choose_font',
    'Neue Haas Grotesk': 'Commercial Type',
    Arial: 'MyFonts',
    'Times New Roman': 'MyFonts',
    DIN: 'choose_font',
    Frutiger: 'MyFonts',
    Univers: 'MyFonts',
    Optima: 'MyFonts',
    Didot: 'choose_font',
    Roobert: 'Displaay',
    'Maison Neue': 'MyFonts',
    Aperçu: 'MyFonts',
    Graphik: 'Commercial Type',
    'SF Pro': 'reference_only',
    'Object Sans': 'Pangram Pangram',
    'GT America': 'Grilli Type',
    Söhne: 'Klim Type Foundry',
    'PP Neue Montreal': 'Pangram Pangram',
    'ABC Diatype': 'Dinamo',
    'Proxima Nova': 'Mark Simonson Studio',
  };
  const { items } = await planFonts({ fonts: Object.keys(expected), offline: true }, true);
  assert.equal(items.length, 25);
  for (const item of items) {
    if ('seller' in item && item.status !== 'reference_only')
      assert.equal(item.seller, expected[item.input], item.input);
    else assert.equal(item.status, expected[item.input], item.input);
    if (item.status === 'choose_font')
      assert.ok('candidates' in item && item.candidates?.length, item.input);
  }
  assert.equal(network, 0);
});

test('known collisions and related names never fall through to automatic marketplace search', async (t) => {
  await isolated(t);
  let network = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    network++;
    throw Error('Offline');
  });
  for (const name of [
    'Futura',
    'Futura Bold',
    'Baskerville Italic',
    'Clarendon',
    'Helvetica Neue',
    'DIN Bold',
    'Didot',
    'Garamond',
    'SF Pro Display',
  ]) {
    const plan = await requestFont({ font: name, ...buyer });
    assert.equal(plan.status, 'choose_font', name);
    assert.ok(plan.candidates?.length, name);
    assert.equal(plan.offer, undefined);
    if (name.startsWith('Futura'))
      assert.deepEqual(
        plan.candidates.map((f) => f.publisher),
        ['Linotype', 'URW Type Foundry'],
      );
  }
  const first = marketFamilies.find((x) => x.family === 'Futura')!;
  assert.equal(productHandle(first), undefined);
  assert.equal((await fontOptions(first.id)).status, 'manual_review');
  const plan = await requestFont({ font: first.url, styles: ['Bold'], ...buyer });
  assert.equal(plan.status, 'manual_review');
  assert.equal(plan.actionUrl, first.url);
  assert.equal(plan.offer, undefined);
  const mismatch = await requestFont({ font: 'Aperçu Regular', styles: ['Bold'], ...buyer });
  assert.equal(mismatch.status, 'choose_font');
  const ref = await requestFont({ font: 'SF Pro' });
  assert.equal(ref.inquiry, undefined);
  assert.match(agentTask(ref), /Reference only/);
  const reference = agentPlan(ref);
  assert.ok('instruction' in reference);
  assert.match(reference.instruction, /Stop here/);
  await assert.rejects(draftInquiry({ font: 'SF Mono' }));
  assert.ok((await findFonts('Gotham', true)).results.every((f) => f.source !== 'shop'));
  assert.equal(network, 0);
});

test('longest family names, seller style suffixes and resume IDs are preserved', async (t) => {
  await isolated(t);
  for (const [query, family, cut] of [
    ['Avenir Next Pro Regular', 'Avenir Next', 'Pro Regular'],
    ['Neue Helvetica Pro 55 Roman', 'Neue Helvetica', 'Pro 55 Roman'],
    ['Arial Pro Regular', 'Arial', 'Pro Regular'],
    ['Helvetica Now Pro Display ExtraBold Italic', 'Helvetica Now', 'Pro Display ExtraBold Italic'],
    ['Aperçu Regular', 'Apercu', 'Regular'],
  ] as const) {
    const parsed = splitStyle(query, directory);
    assert.equal(parsed?.font.family, family, query);
    assert.equal(parsed?.style, cut, query);
  }
  const task = agentPlan(await requestFont({ font: title }));
  assert.ok('resume' in task && task.resume);
  assert.equal(task.resume.font, gotham.id);
  assert.deepEqual(task.resume.styles, ['Book']);
  assert.deepEqual(task.missing, ['licensee', 'domain', 'monthlyPageviews']);
});

test('a Webfonts offer, product handle, individual cut and exact family are required together', () => {
  const book: Font = {
    family: title,
    seller: 'MyFonts',
    source: 'shop',
    url,
    id: 'shop:fixture',
    webOffer: true,
    metric: 'monthlyPageviews',
  };
  assert.equal(collectionCut(gotham, book), 'Book');
  for (const patch of [
    { url: url.replace('www.myfonts.com', 'store.example') },
    { url: url.replace('book-gotham', 'book-gotham-office') },
    { url: gotham.url },
    { family: 'Gotham Complete Family Pack' },
    { family: 'Gotham' },
    { family: 'Gothamized Book' },
    { family: 'Gotham Office Regular' },
    { url: url + '?variant=200' },
    { url: 'http://www.myfonts.com/products/book-gotham-1144285' },
    { family: 'Other Book' },
    { webOffer: false },
    { metric: undefined },
  ])
    assert.equal(collectionCut(gotham, { ...book, ...patch }), undefined);
});

test('seller lookups use only public catalog terms and recover receipts filed by exact cut', async (t) => {
  await isolated(t);
  const volume = '25,000 pageviews per month';
  const options = [
    { name: 'License tier', label: 'Webfonts' },
    { name: 'License volume', label: volume },
  ];
  const variant = {
    id: 'gid://shopify/ProductVariant/303',
    title,
    url,
    options,
    availability: { available: true },
    requires: { shipping: false, selling_plan: false },
    price: { amount: 7200, currency: 'USD' },
    seller: {
      name: 'MyFonts',
      domain: 'myfonts-production.myshopify.com',
      url: 'https://www.myfonts.com',
    },
    checkout_url: 'https://www.myfonts.com/buy/303:1',
  };
  const product = {
    id: 'gid://shopify/p/gothambook',
    title,
    options: options.map(({ name, label }) => ({ name, values: [{ label, available: true }] })),
    variants: [variant],
  };
  const bodies: string[] = [];
  let duplicate = false;
  let available = true;
  t.mock.method(globalThis, 'fetch', async (path: unknown, config: RequestInit) => {
    assert.equal(path, 'https://mcp.shop.com/');
    bodies.push(String(config.body));
    const { params } = JSON.parse(String(config.body));
    assert.ok(['get_product', 'search_catalog'].includes(params.name));
    const unrelated = {
      ...product,
      id: 'gid://shopify/p/noorigin',
      variants: [{ ...variant, seller: { ...variant.seller, domain: 'other.example' } }],
    };
    const products = [unrelated, product];
    if (duplicate) products.push({ ...product, id: 'gid://shopify/p/second' });
    const data = params.name === 'get_product' ? { product } : { products: available ? products : [] };
    return Response.json({ result: { structuredContent: data } });
  });
  const input = { font: 'Gotham', styles: ['Book'], ...buyer };
  const hit = await requestFont(input);
  assert.equal(hit.status, 'checkout_ready', hit.message);
  assert.equal(hit.offer?.tax, 'at_checkout');
  assert.equal(hit.font?.publisher, gotham.publisher);
  assert.equal(hit.font?.family, title);
  assert.equal(hit.offer?.coverage, volume);
  assert.ok(hit.offer?.shop);
  assert.equal(hit.reviewId, undefined);
  assert.equal(bodies.length, 3);
  assert.equal((await requestFont({ ...input, styles: ['Book', 'Bold'] })).status, 'manual_review');
  assert.equal(bodies.length, 3);
  const different = await requestFont({ ...input, styles: ['Confidential Customer'] });
  assert.equal(different.status, 'needs_info');
  assert.deepEqual(different.options?.styles, ['Book']);
  assert.equal(different.offer, undefined);
  assert.deepEqual((await fontOptions('Gotham')).options?.styles, ['Book']);
  assert.equal((await findFonts('Gotham')).results.filter((f) => f.webOffer).length, 1);
  assert.ok((await findFonts('Gotham Bold')).results.every((f) => !f.webOffer));
  duplicate = true;
  assert.equal((await requestFont(input)).status, 'manual_review');
  duplicate = false;
  available = false;
  assert.equal((await requestFont(input)).status, 'manual_review');
  available = true;
  await saveKit(
    {
      kind: 'imported',
      family: title,
      styles: ['Book'],
      license: 'Web',
      source: url,
      licensee: buyer.licensee,
      domain: buyer.domain,
      orderId: 'EXAMPLE-1',
    },
    { 'receipt.txt': Buffer.from('Private proof') },
  );
  await profile('example', buyer);
  const saved = await planFonts({ fonts: ['Gotham Book'], profile: 'example', offline: true });
  const match = saved.items[0]!;
  assert.ok('records' in match);
  assert.equal(match.records?.length, 1);
  const publicOnly = await planFonts(
    { fonts: ['Gotham Book'], profile: 'example', offline: true },
    true,
  );
  const publicMatch = publicOnly.items[0]!;
  assert.ok('records' in publicMatch);
  assert.equal(publicMatch.records?.length, 0);
  const repeat = await requestFont(input);
  assert.equal(repeat.status, 'existing_license');
  assert.equal(repeat.offer, undefined);
  assert.equal(repeat.previous?.[0]?.orderId, 'EXAMPLE-1');
  assert.equal(repeat.existingKitId, undefined);
  assert.equal(
    (await requestFont({ ...input, domain: 'another.example.org' })).status,
    'checkout_ready',
  );
  assert.doesNotMatch(
    bodies.join('\n'),
    /Confidential|Customer|Example Studio|example\.org|22500|create_checkout|complete_checkout|EXAMPLE-1/i,
  );
});
