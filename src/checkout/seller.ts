import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import {
  type Font,
  type Purchase,
  type Plan,
  ensure,
  label,
  publicLink,
  productLink,
} from '../types.js';
import { fetchJson } from '../net.js';
import { encodeAttachments, unpackDelivery } from './delivery.js';
import { home, readKit, saveKit, uid, type Files, priorOrders } from '../vault.js';
import {
  type Review,
  type ReviewView,
  type Channel,
  newReview,
  approveAgent,
  readReview,
  transition,
} from './ledger.js';
import { type Quote, type Scope, quoteSchema, scopeOf } from './terms.js';

const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,60}$/);
export const storeSchema = z.strictObject({
  id: slug,
  name: label,
  origin: publicLink.refine(
    (s) => new URL(s).origin === s,
    'Use an HTTPS origin without a trailing slash.',
  ),
  tokenEnv: z.string().regex(/^BUYFONT_TOKEN_[A-Z0-9_]+$/),
  products: z
    .array(
      z.strictObject({
        sku: slug,
        family: label,
        url: productLink,
        styles: z.array(label).min(1),
        metric: z.enum(['employees', 'monthlyPageviews', 'monthlyVisitors']).optional(),
      }),
    )
    .min(1),
});
type Store = z.output<typeof storeSchema>;
type Product = Store['products'][number];
async function stores(): Promise<Store[]> {
  const file = join(home(), 'sellers.json');
  let data: string;
  try {
    data = await readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  const configs = z.array(storeSchema).parse(JSON.parse(data));
  ensure(new Set(configs.map((c) => c.id)).size === configs.length, 'Duplicate seller IDs.');
  for (const s of configs) {
    ensure(
      s.products.every((p) => new URL(p.url).origin === s.origin),
      'Product URLs must match the configured seller.',
    );
    ensure(
      new Set(s.products.map((p) => p.sku)).size === s.products.length,
      'Duplicate seller product IDs.',
    );
  }
  return configs;
}
export async function sellerCatalog(): Promise<Font[]> {
  return (await stores()).flatMap((s) =>
    s.products.map((p): Font => ({
      id: 'direct:' + s.id + ':' + p.sku,
      source: 'direct',
      family: p.family,
      seller: s.name,
      url: p.url,
      metric: p.metric,
    })),
  );
}
export const demo: Font = {
  id: 'demo:serif',
  family: 'Demo Serif',
  source: 'demo',
  seller: 'Example Type · Simulation',
  url: 'https://example.invalid/demo',
};
export interface Seller {
  quote: (scope: Scope) => Promise<Quote>;
  refresh: (id: string) => Promise<Quote>;
  submit: (quote: Quote) => Promise<unknown>;
  status: (quote: Quote) => Promise<unknown>;
}
function apiSeller(s: Store, p: Product): Seller {
  const token = process.env[s.tokenEnv];
  ensure(token, 'The seller account has no configured payment connection.');
  const api = (path: string, body?: unknown, key?: string) =>
    fetchJson(
      s.origin + '/buyfont/v1/' + path,
      {
        method: body ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(key ? { 'Idempotency-Key': key } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      },
      path.startsWith('orders') ? 40_000_000 : 100_000,
    );
  return {
    quote: async (scope) => quoteSchema.parse(await api('quotes', { sku: p.sku, scope })),
    refresh: async (id) => quoteSchema.parse(await api('quotes/' + id)),
    submit: (q) => api('orders', { quoteId: q.id, terms: q.terms }, 'buyfont-' + q.id),
    status: (q) => api('orders/by-quote/' + q.id),
  };
}
export async function connect(channel: Channel, existing?: Quote): Promise<Seller> {
  ensure(channel.type !== 'agent', 'Use the authorized host checkout for this seller.');
  if (channel.type === 'demo') return demoSeller(existing);
  const store = (await stores()).find((s) => s.id === channel.store && s.origin === channel.origin);
  const product = store?.products.find((p) => p.sku === channel.sku);
  ensure(store && product, 'Seller configuration changed. Review the account before proceeding.');
  return apiSeller(store, product);
}
export async function planDirect(request: Purchase, font: Font): Promise<Plan> {
  const simulated = font.source === 'demo';
  const [, storeId, sku] = font.id.split(':');
  const store = !simulated ? (await stores()).find((s) => s.id === storeId) : undefined;
  const product = store?.products.find((p) => p.sku === sku);
  ensure(simulated || (store && product), 'Select a configured seller.');
  const choices = product?.styles ?? ['Regular'];
  const fields = {
    licensee: 'Legal name of the licensee',
    domain: 'Website domain',
    styles: 'Styles',
    employees: 'Total staff',
    monthlyPageviews: 'Monthly pageviews',
    monthlyVisitors: 'Monthly unique visitors',
  };
  const questions = (Object.keys(fields) as (keyof typeof fields)[])
    .filter((k) => {
      if (k === 'styles') return !request.styles || request.styles.some((s) => !choices.includes(s));
      return ['domain', 'licensee', font.metric].includes(k) && !request[k];
    })
    .map((field) => ({ field, prompt: fields[field], ...(field === 'styles' ? { choices } : {}) }));
  if (questions.length)
    return {
      status: 'needs_info',
      font,
      request,
      questions,
      message: 'Confirm who will use the font and where.',
    };
  if (!simulated && !request.prepareCart)
    return {
      status: 'ready_to_prepare',
      font,
      request,
      message: 'Send the license details to your connected seller for a final quote.',
    };
  const channel: Channel = simulated
    ? { type: 'demo' }
    : { type: 'direct', store: store!.id, origin: store!.origin, sku: product!.sku };
  // Keep unrelated project data local. A seller gets only its configured metric.
  const scope = scopeOf(
    {
      font: request.font,
      licensee: request.licensee,
      domain: request.domain,
      styles: request.styles,
      use: request.use,
      prepareCart: true,
      ...(font.metric ? { [font.metric]: request[font.metric] } : {}),
    },
    font.family,
  );
  const seller = await connect(channel);
  const q = await seller.quote(scope);
  ensure(
    isDeepStrictEqual(q.terms.scope, scope) &&
      q.terms.seller === font.seller &&
      q.terms.productUrl === font.url,
    'Seller changed the requested font, rights holder or scope. Review the offer manually.',
  );
  const review = await newReview(q, channel);
  return {
    font,
    request,
    status: 'awaiting_approval',
    message: simulated
      ? 'Simulation only. Review a test quote without a charge.'
      : 'Final seller quote ready for buyer approval.',
    reviewId: review.id,
  };
}

async function fulfill(review: Review, raw: unknown) {
  const demo = review.channel.type === 'demo';
  const { files, order } = unpackDelivery(review.quote, raw, demo);
  const { family, styles, licensee, domain } = review.quote.terms.scope;
  const existing = await readKit(review.id).catch(() => undefined);
  const kit =
    existing ??
    (await saveKit(
      {
        family,
        styles,
        licensee,
        domain,
        license: demo ? 'Simulation · sample file under OFL-1.1' : 'Seller web license',
        source: review.quote.terms.productUrl,
        kind: demo ? 'demo' : 'direct',
        orderId: order.orderId,
        licenseId: order.licenseId,
      },
      files,
      review.id,
    ));
  ensure(
    kit.orderId === order.orderId && kit.licenseId === order.licenseId,
    'Seller changed the order ID.',
  );
  return transition(review.id, ['processing', 'unknown'], demo ? 'simulated' : 'issued', {
    order,
    kitId: kit.id,
  });
}
export async function decide(
  id: string,
  approved: boolean,
  provider?: Seller,
  choice?: string,
): Promise<Review> {
  const r = await readReview(id);
  // An external approval can be withdrawn until the agent claims it. The same
  // transaction that records a claim prevents a later withdrawal from taking effect.
  if (!approved)
    return transition(
      id,
      r.channel.type === 'agent' ? ['pending', 'approved'] : ['pending'],
      'declined',
    );
  if (r.channel.type === 'agent') return approveAgent(id, choice);
  ensure(choice === undefined, 'The connected seller sets the payment method. Request a new quote.');
  ensure(r.phase === 'pending', 'This request is no longer awaiting approval.');
  const engine = provider ?? (await connect(r.channel, r.quote));
  const fresh = await engine.refresh(r.quote.id);
  if (!isDeepStrictEqual(fresh, r.quote)) return transition(id, ['pending'], 'changed');
  // Commit intent before any possible spend. A second tab cannot submit this order again.
  const locked = await transition(id, ['pending'], 'processing');
  if (locked.phase !== 'processing') return locked;
  try {
    const response = await engine.submit(fresh);
    return await fulfill(locked, response);
  } catch {
    // Timeout, partial delivery or mismatched amount. Only a GET may reconcile this attempt.
    return await transition(id, ['processing'], 'unknown').catch(() => readReview(id));
  }
}
export async function reconcile(id: string, provider?: Seller) {
  const r = await readReview(id);
  if (r.channel.type === 'agent' || !['processing', 'unknown'].includes(r.phase)) return r;
  try {
    const engine = provider ?? (await connect(r.channel, r.quote));
    return await fulfill(r, await engine.status(r.quote));
  } catch {
    if (r.phase === 'processing' && Date.now() >= Date.parse(r.deadline))
      return transition(id, ['processing'], 'unknown').catch(() => readReview(id));
    return readReview(id);
  }
}
export async function view(r: Review): Promise<ReviewView> {
  const steps: Record<Review['phase'], string> = {
    pending: 'Only the buyer may open and decide the review. No payment is authorized.',
    approved: 'Read the live seller terms again and claim approval once before paying.',
    claimed:
      'The one-time approval has been consumed. If resuming, check the original seller order. Do not pay again. Record a confirmed payment or let the buyer reconcile a confirmed non-charge.',
    declined: 'Stop. The buyer declined.',
    changed: 'Do not pay. A new review is required for changed terms.',
    expired: 'Do not pay with this approval. Obtain an up-to-date final quote.',
    processing: 'An order may be in progress. Check status without resubmitting payment.',
    unknown:
      'Payment is uncertain. Check the original seller order and status only. Never retry payment.',
    reported:
      'Collect the original documents in the private order inbox, then run collect_order or buyfont collect.',
    filed: 'Original documents filed. Verify permitted use and expiry in the seller’s license.',
    issued: 'License delivered. Keep receipts private and use only authorized assets on the website.',
    simulated: 'Simulation complete. No commercial order or charge.',
    unpaid: 'Buyer confirmed no order or charge. Any new purchase requires a fresh review.',
  };
  const previous =
    r.phase === 'pending' && r.channel.type !== 'demo'
      ? await priorOrders(r.quote.terms.scope)
      : undefined;
  return {
    ...r,
    previous,
    channel: r.channel.type,
    ...(r.channel.type === 'agent' && r.phase === 'pending' && r.channel.paymentChoices
      ? { paymentChoices: r.channel.paymentChoices }
      : {}),
    kit: r.kitId ? await readKit(r.kitId) : undefined,
    next: steps[r.phase],
  };
}

function demoSeller(existing?: Quote): Seller {
  async function response(quote: Quote) {
    const sample = async (name: string) =>
      readFile(new URL('../../dist/assets/' + name, import.meta.url));
    const files: Files = {
      'sample.woff2': await sample('instrument.woff2'),
      'license.txt': await sample('instrument.LICENSE.txt'),
      'receipt.txt': Buffer.from(
        'SIMULATION ONLY. No payment or commercial rights. The sample is Instrument Serif under OFL-1.1.',
      ),
    };
    return {
      status: 'issued',
      quote,
      order: { orderId: 'DEMO-' + quote.id, licenseId: 'SAMPLE', total: quote.terms.total },
      files: encodeAttachments(files),
      faces: [{ file: 'sample.woff2', selection: 'Regular', weight: 400, slant: 'normal' }],
    };
  }
  return {
    quote: async (scope) => ({
      id: uid(),
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      terms: {
        scope,
        seller: demo.seller,
        productUrl: demo.url,
        termsUrl: 'https://openfontlicense.org/open-font-license-official-text/',
        termsVersion: 'Sample 1.1',
        coverage:
          'Simulation for one website. Includes a real open-source Instrument Serif file for testing.',
        duration: 'Perpetual example',
        renewal: 'None',
        paymentLabel: 'Test wallet · no charge',
        total: { amount: 6480, currency: 'USD' },
        tax: 480,
        notices: [
          'No money will move. The sample font is free under OFL-1.1. This test does not grant a commercial license for another font.',
        ],
        final: true,
        ownerConfirmed: true,
      },
    }),
    refresh: async () => {
      ensure(existing, 'No demo quote.');
      return existing;
    },
    submit: response,
    status: response,
  };
}
