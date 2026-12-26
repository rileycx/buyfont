import { version } from '../version.js';
import { z } from 'zod';
import { fetchJson } from '../net.js';
import {
  type Font,
  type Offer,
  type Plan,
  type Purchase,
  ensure,
  label,
  publicLink,
  same,
  today,
  normalize,
} from '../types.js';
import { digest, uid } from '../vault.js';

const market = { address_country: 'US', currency: 'USD' } as const;
const api = 'https://mcp.shop.com/';
const protocol = '2026-07-28';
const option = z.object({ name: z.string(), label: z.string() });
const variant = z.object({
  id: z.string().regex(/^gid:\/\/shopify\/ProductVariant\/\d+$/),
  title: label,
  seller: z.object({ name: label, domain: z.string(), url: publicLink }),
  url: publicLink,
  checkout_url: publicLink.optional(),
  options: z.array(option).default([]),
  availability: z.object({ available: z.boolean() }).optional(),
  price: z
    .object({ amount: z.number().int().nonnegative(), currency: z.string().regex(/^[A-Z]{3}$/) })
    .optional(),
  requires: z
    .object({ shipping: z.boolean().optional(), selling_plan: z.boolean().optional() })
    .optional(),
});
const product = z.object({
  id: z.string().regex(/^gid:\/\/shopify\/p\/[A-Za-z0-9_-]+$/),
  title: label,
  options: z
    .array(
      z.object({
        name: z.string(),
        values: z.array(
          z.object({
            label: z.string(),
            available: z.boolean().optional(),
            exists: z.boolean().optional(),
          }),
        ),
      }),
    )
    .default([]),
  variants: z.array(z.unknown()).transform((values) =>
    values.flatMap((v) => {
      const row = variant.safeParse(v);
      return row.success ? [row.data] : [];
    }),
  ),
});
type Product = z.output<typeof product>;
type Variant = z.output<typeof variant>;
const reply = z.object({
  result: z.object({
    structuredContent: z.object({
      products: z.array(z.unknown()).optional(),
      product: z.unknown().optional(),
      messages: z
        .array(z.object({ type: z.string(), content: z.string(), code: z.string().optional() }))
        .default([]),
    }),
    isError: z.boolean().optional(),
  }),
});
export async function catalog(
  name: 'search_catalog' | 'get_product' | 'lookup_catalog',
  query: Record<string, unknown>,
) {
  const result = reply.parse(
    await fetchJson(
      api,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'MCP-Protocol-Version': protocol,
          'Mcp-Method': 'tools/call',
          'Mcp-Name': name,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            _meta: {
              'io.modelcontextprotocol/protocolVersion': protocol,
              'io.modelcontextprotocol/clientCapabilities': {},
              'io.modelcontextprotocol/clientInfo': { name: 'buyfont', version },
            },
            name,
            arguments: { catalog: { ...query, context: market } },
          },
        }),
      },
      8_000_000,
    ),
  ).result;
  ensure(!result.isError, 'Shop could not resolve this item.');
  const data = result.structuredContent;
  const messages = data.messages
    .filter((m) => m.type !== 'info' || m.code !== 'not_found')
    .map((m) => m.content);
  const products = (data.products ?? [data.product]).flatMap((raw) => {
    const match = product.safeParse(raw);
    return match.success ? [match.data] : [];
  });
  return { products, messages };
}
const webTier = { name: 'License tier', label: 'Webfonts' };
const official = (v: Variant) =>
  v.seller.domain === 'myfonts-production.myshopify.com' &&
  new URL(v.url).hostname === 'www.myfonts.com';
const itemId = (p: Product, v: Variant) =>
  `shop:${p.id.split('/').at(-1)}:${digest([p.title, v.seller.domain, new URL(v.url).pathname].join('\n')).slice(0, 16)}`;
function entry(p: Product, v: Variant, messages: string[]): Font | undefined {
  const url = new URL(v.url);
  if (url.origin !== new URL(v.seller.url).origin || !url.pathname.includes('/products/')) return;
  const isMyFonts = official(v);
  const webOffer = p.options.some(
    (o) => o.name === webTier.name && o.values.some((v) => v.label === webTier.label),
  );
  if (!isMyFonts && !webOffer && !/\b(typeface|font|webfont|webfonts|font family)\b/i.test(p.title))
    return;
  // The discovery variant may be a desktop, app or ebook license. Never show that price.
  return {
    id: itemId(p, v),
    family: p.title,
    seller: v.seller.name,
    source: 'shop',
    url: url.origin + url.pathname,
    webOffer,
    metric: isMyFonts && webOffer ? 'monthlyPageviews' : undefined,
    warnings: messages,
    ...(isMyFonts
      ? {
          termsUrl: 'https://www.myfonts.com/pages/faq',
          notes: [
            'A MyFonts account is required to order. For client work, enter the client’s legal name in License Information. Check that name on the invoice.',
            'Confirm the domain, actual web EULA, renewal terms and billing period in the cart.',
          ],
        }
      : {}),
  };
}
export function relevantFontName(query: string, title: string) {
  const words = (s: string) =>
    normalize(s)
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const tokens = words(query).filter((w) => !['font', 'webfont', 'typeface', 'fonts'].includes(w));
  const offered = new Set(words(title));
  return (
    tokens.length > 0 &&
    tokens.every((w) => offered.has(w)) &&
    !/\b(?:t-shirt|shirt|poster|embroidery|stencil kit|svg file|mug|stickers?|keychain|patch|cross stitch)\b/i.test(
      title,
    )
  );
}
export async function shopSearch(query: string) {
  // General shopping search for a short name can rank clothing and merchandise above the font.
  // Also search a known type marketplace. Never treat a seller filter as provenance.
  const calls = await Promise.allSettled([
    catalog('search_catalog', {
      query,
      filters: { shops: ['myfonts-production.myshopify.com'] },
      pagination: { limit: 20 },
    }),
    catalog('search_catalog', { query: query + ' font', pagination: { limit: 12 } }),
  ]);
  ensure(
    calls.some((r) => r.status === 'fulfilled'),
    'Shop search is unavailable.',
  );
  const results = new Map<string, Font>();
  for (const result of calls) {
    if (result.status === 'rejected') continue;
    const { products, messages } = result.value;
    for (const p of products) {
      if (!relevantFontName(query, p.title)) continue;
      for (const v of p.variants) {
        const hit = entry(p, v, messages);
        if (hit) {
          if (!results.has(hit.id)) results.set(hit.id, hit);
          break;
        }
      }
    }
  }
  return [...results.values()].sort((a, b) => Number(!!b.webOffer) - Number(!!a.webOffer));
}
export async function shopByUrl(url: URL) {
  if (url.hostname !== 'www.myfonts.com' || !/^\/products\/[a-zA-Z0-9-]+\/?$/.test(url.pathname))
    return;
  const path = url.pathname.replace(/\/$/, '');
  const { products, messages } = await catalog('lookup_catalog', { ids: [url.origin + path] });
  for (const p of products)
    for (const v of p.variants) {
      if (official(v) && new URL(v.url).pathname === path) return entry(p, v, messages);
    }
}
export const shopId = /^shop:([A-Za-z0-9_-]{5,80}):[a-f0-9]{16}$/;
async function lookup(id: string, selected?: { name: string; label: string }[]) {
  const key = id.match(shopId)?.[1];
  ensure(key, 'Invalid Shop listing. Search again.');
  const { products, messages } = await catalog('get_product', {
    id: 'gid://shopify/p/' + key,
    selected,
  });
  const p = products[0],
    v = p?.variants.find((v) => p && itemId(p, v) === id);
  ensure(p && v && products.length === 1, 'The seller or font listing changed. Search again.');
  const font = entry(p, v, messages);
  ensure(font, 'This listing does not identify a font seller.');
  return { font, p, v, messages };
}
export async function shopById(id: string) {
  return (await lookup(id)).font;
}
export function nextTier(p: Pick<Product, 'options'>, pageviews: number) {
  const values = p.options.find((o) => o.name === 'License volume')?.values || [];
  return values
    .flatMap((t) => {
      const amount = t.label.match(/^([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*) pageviews per month$/)?.[1];
      const cap = Number(amount?.replaceAll(',', ''));
      return t.available === true && t.exists !== false && Number.isSafeInteger(cap) && cap >= pageviews
        ? [{ label: t.label, cap }]
        : [];
    })
    .sort((a, b) => a.cap - b.cap)[0];
}
export function checkVariant(v: Variant, volume: string, font: Font) {
  const path = new URL(v.url);
  const target = v.checkout_url && new URL(v.checkout_url);
  const id = v.id.split('/').at(-1)!;
  const match =
    v.options.length === 2 &&
    v.options.some((x) => x.name === webTier.name && x.label === webTier.label) &&
    v.options.some((x) => x.name === 'License volume' && x.label === volume);
  ensure(
    match &&
      official(v) &&
      same(v.title, font.family) &&
      path.origin + path.pathname === font.url &&
      v.availability?.available &&
      v.requires?.shipping === false &&
      v.requires?.selling_plan === false &&
      v.price &&
      v.price.amount > 0 &&
      target &&
      target.origin === path.origin &&
      target.pathname === `/buy/${id}:1`,
    'The shop did not confirm the exact web license, quantity and checkout URL. Review the seller page.',
  );
  return { url: target.href, subtotal: v.price };
}
// Keep the original verified seller and variant IDs intact. This payload is data for an
// authorized host. Buyfont never sends a create_checkout or complete_checkout request.
export function shopHandoff(v: Variant): NonNullable<Offer['shop']> {
  ensure(official(v), 'Choose a verified MyFonts listing.');
  return {
    domain: v.seller.domain,
    variantId: v.id,
    createCheckout: {
      shop: v.seller.domain,
      checkout: {
        line_items: [{ item: { id: v.id }, quantity: 1 }],
        context: { ...market, reviewer: 'human' },
      },
      meta: { 'idempotency-key': uid() },
    },
  };
}
export async function planShop(request: Purchase, font: Font): Promise<Plan> {
  const base: Plan = {
    font,
    request,
    status: 'manual_review',
    message: 'Review the web license and seller terms on the product page.',
    actionUrl: font.url,
    notes: [...(font.notes ?? []), ...(font.warnings ?? [])],
  };
  if (font.metric !== 'monthlyPageviews' || !font.webOffer) return base;
  if (
    request.styles &&
    (request.styles.length > 1 || !normalize(font.family).endsWith(' ' + normalize(request.styles[0]!)))
  ) {
    return {
      ...base,
      message:
        'The listing does not confirm the requested styles. Select the exact product or package.',
    };
  }
  const needs = {
    licensee: 'Legal name of the license owner',
    domain: 'Website domain',
    monthlyPageviews: 'Expected monthly pageviews',
  } as const;
  const questions = (['licensee', 'domain', 'monthlyPageviews'] as const)
    .filter((field) => request[field] === undefined)
    .map((field) => ({ field, prompt: needs[field] }));
  if (questions.length || !request.monthlyPageviews)
    return {
      ...base,
      status: 'needs_info',
      message:
        'Check the owner and site, then select a traffic tier. Only the web tier is shared with the catalog.',
      questions,
    };
  const tier = await lookup(font.id, [webTier]);
  const volume = nextTier(tier.p, request.monthlyPageviews);
  if (!volume)
    return {
      ...base,
      message: 'No confirmed web tier covers this traffic. Request a quote from the seller.',
    };
  const selected = await lookup(font.id, [webTier, { name: 'License volume', label: volume.label }]);
  const v = selected.v;
  const { url, subtotal } = checkVariant(v, volume.label, font);
  return {
    ...base,
    status: 'checkout_ready',
    message: 'Web license selected. Confirm tax and the license owner at checkout.',
    notes: [
      ...new Set([
        ...(base.notes ?? []),
        ...tier.messages,
        ...selected.messages,
        'US storefront. The seller sets final pricing. Opening a Shop link can replace an existing cart.',
      ]),
    ],
    offer: {
      subtotal,
      tax: 'at_checkout',
      coverage: volume.label,
      lines: [font.family + ' · Webfonts'],
      checkedAt: today(),
      shop: shopHandoff(v),
    },
    actionUrl: url,
  };
}
