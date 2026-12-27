// Reference implementation for foundry developers. No sockets, live accounts, or payments.
// In production use an account service, persistent quotes, and durable order idempotency.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { strict as assert } from 'node:assert';
import { merchantApi, encodeAttachments } from 'buyfont/merchant';

const origin = 'https://foundry.example';
export const listing = {
  id: 'fixture',
  name: 'Example Type',
  origin,
  tokenEnv: 'BUYFONT_TOKEN_EXAMPLE',
  products: [
    {
      sku: 'specimen',
      family: 'Instrument Serif',
      styles: ['Regular'],
      metric: 'monthlyPageviews',
      url: origin + '/fonts/specimen',
    },
  ],
};

export const manifest = {
  version: 1,
  id: listing.id,
  name: listing.name,
  origin,
  checkout: 'buyfont-v1',
  products: listing.products,
  termsUrl: 'https://openfontlicense.org/open-font-license-official-text/',
};

export function sampleQuote(account, sku, scope) {
  const product = listing.products[0];
  if (
    account !== 'test-account' ||
    sku !== product.sku ||
    scope.family !== product.family ||
    scope.styles.length !== 1 ||
    scope.styles[0] !== 'Regular' ||
    !scope.monthlyPageviews ||
    scope.monthlyPageviews > 50000
  )
    return null;
  const quote = {
    id: randomUUID(),
    expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    terms: {
      scope,
      seller: listing.name,
      productUrl: product.url,
      termsUrl: 'https://openfontlicense.org/open-font-license-official-text/',
      termsVersion: 'OFL 1.1 (sample)',
      coverage: 'Simulation of a web license up to 50,000 monthly pageviews.',
      webGrant: {
        selfHost: true,
        expiresAt: null,
        renewalAt: null,
        limits: { monthlyPageviews: 50000 },
      },
      duration: 'Example only',
      renewal: 'None',
      paymentLabel: 'Test account · no charge',
      total: { amount: 6480, currency: 'USD' },
      tax: 480,
      notices: ['Fictional order. No payment. Instrument Serif is free under the OFL.'],
      final: true,
      ownerConfirmed: true,
    },
  };
  return quote;
}

export async function sampleDelivery(quote) {
  const sample = (name) => readFile(new URL('../dist/assets/' + name, import.meta.url));
  const files = encodeAttachments({
    'regular.woff2': await sample('instrument.woff2'),
    'license.txt': await sample('instrument.LICENSE.txt'),
    'receipt.txt': Buffer.from('TEST ONLY. No funds moved. Instrument Serif is a free OFL sample.'),
  });
  const result = {
    status: 'issued',
    quote,
    order: { orderId: 'SIM-' + quote.id, licenseId: 'OFL-SAMPLE', total: quote.terms.total },
    faces: [{ selection: 'Regular', file: 'regular.woff2', weight: 400, slant: 'normal' }],
    files,
  };
  return result;
}

export async function testFoundry() {
  const token = randomUUID();
  const quotes = new Map(),
    orders = new Map();
  let submissions = 0;
  const handle = merchantApi(
    {
      authenticate: async (req) =>
        req.headers.get('authorization') === 'Bearer ' + token ? 'test-account' : null,
      async quote(account, sku, scope) {
        const quote = sampleQuote(account, sku, scope);
        if (!quote) return null;
        quotes.set(quote.id, quote);
        return quote;
      },
      current: async (_account, id) => quotes.get(id) ?? null,
      status: async (_account, id) => orders.get(id) ?? null,
      async issueOnce(_account, quote, key) {
        // In a real store this check, reservation and terms comparison must be atomic.
        // Pass the same key to your payment processor. Never charge on an uncertain retry.
        assert.equal(key, 'buyfont-' + quote.id);
        if (orders.has(quote.id)) return orders.get(quote.id);
        assert.deepEqual(quotes.get(quote.id), quote);
        assert.ok(Date.parse(quote.expiresAt) > Date.now());
        const result = await sampleDelivery(quote);
        if (orders.has(quote.id)) return orders.get(quote.id);
        submissions++;
        orders.set(quote.id, result);
        return result;
      },
    },
    manifest,
  );
  return { handle, token, count: () => submissions };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const foundry = await testFoundry();
  const request = (path, body, headers = {}) =>
    foundry.handle(
      new Request(origin + '/buyfont/v1/' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + foundry.token,
          ...headers,
        },
        body: body && JSON.stringify(body),
      }),
    );
  const scope = {
    family: 'Instrument Serif',
    styles: ['Regular'],
    use: 'web',
    licensee: 'Sample Company',
    domain: 'example.com',
    monthlyPageviews: 12000,
  };
  const quote = await (await request('quotes', { sku: 'specimen', scope })).json();
  const payload = { quoteId: quote.id, terms: quote.terms };
  const key = { 'Idempotency-Key': 'buyfont-' + quote.id };
  const order = await (await request('orders', payload, key)).json();
  assert.equal(order.status, 'issued');
  assert.deepEqual(order, await (await request('orders', payload, key)).json());
  assert.deepEqual(order, await (await request('orders/by-quote/' + quote.id)).json());
  assert.equal(foundry.count(), 1);
  console.log(
    'Simulation passed. One test order, one duplicate request, one recovery. No funds moved.',
  );
}
