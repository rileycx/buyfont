/**
 * A Fetch-compatible foundry endpoint. Mount only behind HTTPS and your normal account controls.
 * The seller remains responsible for authorization, atomic settlement and issuing the license.
 */
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import {
  type Scope,
  type Quote,
  quoteSchema,
  scopeSchema,
  termsSchema,
  verifiedTerms,
} from './checkout/terms.js';
import { unpackDelivery } from './checkout/delivery.js';
import { attentionSchema, type MerchantResult as Result } from './book.js';
export {
  openOrderBook,
  type OrderBook,
  type Ticket,
  type MerchantResult,
  type Attention,
} from './book.js';
import { ensure } from './types.js';
import { manifestSchema, discoveryPath } from './discovery.js';
export { manifestSchema, discoveryPath, type FoundryManifest } from './discovery.js';

export {
  encodeAttachments,
  issuedSchema,
  faceSchema,
  type Face,
  type Delivery,
} from './checkout/delivery.js';
export {
  grantSchema,
  type WebGrant,
  orderSchema,
  quoteSchema,
  scopeSchema,
  termsSchema,
  type Order,
  type Scope,
  type Quote,
  type Terms,
} from './checkout/terms.js';

export const quoteRequest = z.strictObject({
  sku: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,60}$/),
  scope: scopeSchema,
});
export const orderRequest = z.strictObject({ quoteId: quoteSchema.shape.id, terms: termsSchema });

export interface Merchant<Account> {
  /** Return null for any credential that lacks access. Never log the authorization header. */
  authenticate: (request: Request) => Promise<Account | null>;
  /** Price the exact scope for this account. Include final tax and owner, or return null. No charge. */
  quote: (account: Account, sku: string, scope: Scope) => Promise<Quote | null>;
  /** Only return quotes owned by this account. Recheck stock, entitlement, terms, total and payment method. */
  current: (account: Account, id: string) => Promise<Quote | null>;
  /** Look up an existing result by account and quote ID, including after the quote expires. No charge. */
  status: (account: Account, id: string) => Promise<Result | null>;
  /**
   * Atomically compare the accepted quote (including expiry) and charge at most once.
   * Persist the key before calling the payment processor. Enforce uniqueness at the database
   * and payment processor, even across workers. Retries must return the original result.
   */
  issueOnce: (account: Account, quote: Quote, idempotencyKey: string) => Promise<Result>;
}

const json = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
function reply(result: Result, id: string, expected?: Quote) {
  if (result.status === 'processing') return json({ status: 'processing' }, 202);
  if (result.status === 'attention') return json(attentionSchema.parse(result), 202);
  ensure(result.quote.id === id, 'Order belongs to another quote.');
  unpackDelivery(expected ?? result.quote, result);
  return json(result);
}
async function body(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json' ||
    !request.body
  )
    return;
  let size = 0;
  const parts: Uint8Array[] = [];
  const reader = request.body.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if ((size += value.byteLength) > 64_000) return;
      parts.push(value);
    }
    return JSON.parse(Buffer.concat(parts).toString('utf8')) as unknown;
  } catch {
    return;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
function validateQuote(input: Quote) {
  const q = quoteSchema.parse(input);
  verifiedTerms(q.terms);
  return q;
}
export function merchantApi<Account>(
  backend: Merchant<Account>,
  publicManifest?: z.input<typeof manifestSchema>,
) {
  const catalog = publicManifest === undefined ? undefined : manifestSchema.parse(publicManifest);
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    const prefix = '/buyfont/v1/';
    const missing = () => json({ error: 'Not found' }, 404);
    const invalid = () => json({ error: 'Review the current quote' }, 409);
    if (
      catalog &&
      url.pathname === discoveryPath &&
      request.method === 'GET' &&
      !url.search &&
      url.origin === catalog.origin
    )
      return json(catalog);
    if (
      !url.pathname.startsWith(prefix) ||
      url.search ||
      (catalog && (catalog.checkout !== 'buyfont-v1' || catalog.origin !== url.origin))
    )
      return missing();
    try {
      const account = await backend.authenticate(request);
      if (account === null) return json({ error: 'Account required' }, 401);
      const path = url.pathname.slice(prefix.length);
      if (request.method === 'GET') {
        const match = path.match(/^(quotes|orders\/by-quote)\/([a-zA-Z0-9_-]{1,100})$/);
        if (!match) return missing();
        const id = match[2]!;
        if (match[1] === 'quotes') {
          const q = await backend.current(account, id);
          return q && q.id === id ? json(validateQuote(q)) : missing();
        }
        const result = await backend.status(account, id);
        return result ? reply(result, id) : missing();
      }
      if (request.method !== 'POST') return missing();
      if (path === 'quotes') {
        const parsed = quoteRequest.safeParse(await body(request));
        if (!parsed.success) return json({ error: 'Invalid scope or SKU' }, 400);
        const { sku, scope } = parsed.data;
        const listing = catalog?.products.find((p) => p.sku === sku);
        if (
          catalog &&
          (!listing ||
            listing.family !== scope.family ||
            !scope.styles.every((style) => listing.styles?.includes(style)) ||
            (listing.metric && scope[listing.metric] === undefined) ||
            (listing.hasDesktopTier && scope.desktopComputers === undefined))
        )
          return invalid();
        const proposed = await backend.quote(account, sku, scope);
        if (!proposed) return json({ error: 'Manual review required' }, 422);
        const q = validateQuote(proposed);
        if (listing && (q.terms.productUrl !== listing.url || q.terms.seller !== catalog!.name))
          return invalid();
        if (!isDeepStrictEqual(q.terms.scope, scope) || Date.parse(q.expiresAt) <= Date.now())
          return invalid();
        return json(q, 201);
      }
      if (path !== 'orders') return missing();
      const parsed = orderRequest.safeParse(await body(request));
      if (!parsed.success) return json({ error: 'Invalid order' }, 400);
      const { quoteId: id, terms } = parsed.data;
      const key = 'buyfont-' + id;
      if (request.headers.get('idempotency-key') !== key)
        return json({ error: 'Invalid idempotency key' }, 400);
      const previous = await backend.status(account, id);
      if (previous) {
        if (previous.status === 'issued' && !isDeepStrictEqual(previous.quote.terms, terms))
          return invalid();
        return reply(previous, id);
      }
      const current = await backend.current(account, id);
      if (!current || current.id !== id) return missing();
      const q = validateQuote(current);
      if (!isDeepStrictEqual(terms, q.terms) || Date.parse(q.expiresAt) <= Date.now()) return invalid();
      return reply(await backend.issueOnce(account, q, key), id, q);
    } catch {
      // Never expose backend messages or credentials. The buyer reconciles by GET after any error.
      return json({ error: 'Seller could not confirm this request' }, 503);
    }
  };
}
