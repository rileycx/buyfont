import { z } from 'zod';
import { ensure, label, productLink, publicLink, webTiersSchema, type Font } from './types.js';
import { fetchJson } from './net.js';

export const discoveryPath = '/.well-known/buyfont.json';
const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,60}$/);
export const originSchema = publicLink.refine(
  (value) => new URL(value).origin === value,
  'Use an HTTPS origin without a trailing slash.',
);
export const metricSchema = z.enum([
  'employees',
  'companyEmployees',
  'monthlyVisitors',
  'monthlyPageviews',
  'monthlyViews',
]);
const entry = z.strictObject({
  sku: slug,
  family: label,
  url: productLink,
  styles: z.array(label).min(1).max(500).optional(),
  aliases: z.array(label).max(40).optional(),
  metric: metricSchema.optional(),
  webTiers: webTiersSchema.optional(),
  hasDesktopTier: z.boolean().optional(),
});
export const manifestSchema = z
  .strictObject({
    version: z.literal(1),
    id: slug,
    name: label,
    origin: originSchema,
    termsUrl: productLink.optional(),
    checkout: z.enum(['link', 'buyfont-v1']).default('link'),
    products: z.array(entry).min(1).max(5000),
  })
  .superRefine((s, ctx) => {
    const seen = new Set<string>();
    for (const [i, p] of s.products.entries()) {
      if (!p.url.startsWith(s.origin + '/'))
        ctx.addIssue({
          code: 'custom',
          message: 'The product must be on the same origin.',
          path: ['products', i, 'url'],
        });
      if (
        p.webTiers &&
        (s.checkout !== 'link' ||
          p.hasDesktopTier ||
          p.metric ||
          p.webTiers.options.some((t) => new URL(t.url).origin !== s.origin))
      )
        ctx.addIssue({
          code: 'custom',
          message: 'Public tiers need link mode, their own metrics and same-origin product links.',
          path: ['products', i, 'webTiers'],
        });
      if (seen.has(p.sku))
        ctx.addIssue({
          code: 'custom',
          message: 'Duplicate product SKU.',
          path: ['products', i, 'sku'],
        });
      seen.add(p.sku);
      if (s.checkout === 'buyfont-v1' && !p.styles)
        ctx.addIssue({
          code: 'custom',
          message: 'Direct checkout needs exact style names.',
          path: ['products', i, 'styles'],
        });
      if (p.styles && new Set(p.styles).size !== p.styles.length)
        ctx.addIssue({ code: 'custom', message: 'Duplicate styles.', path: ['products', i, 'styles'] });
    }
  });
export type FoundryManifest = z.output<typeof manifestSchema>;

// No discovery result can install a merchant, supply executable code or configure a token.
// Even a seller advertising checkout stays a normal link until connected by the buyer.
export function publishedListings(raw: unknown): Font[] {
  const s = manifestSchema.parse(raw);
  return s.products.map((p) => ({
    id: 'community:' + s.id + ':' + p.sku,
    family: p.family,
    source: 'foundry',
    seller: s.name,
    url: p.url,
    ...(p.aliases ? { aliases: p.aliases } : {}),
    ...(p.styles ? { publishedStyles: p.styles } : {}),
    ...(s.termsUrl ? { termsUrl: s.termsUrl } : {}),
    ...(p.metric ? { metric: p.metric } : {}),
    ...(p.webTiers ? { webTiers: p.webTiers } : {}),
    ...(p.hasDesktopTier ? { hasDesktopTier: true } : {}),
    notes: [
      'Check this listing and the current license with the seller. No payment connection is implied.',
    ],
  }));
}

// CLI and library only. The caller chooses an independent, trusted HTTPS origin.
// Refuse redirects, do not send credentials and never follow links in the response.
export async function inspectFoundry(origin: string) {
  originSchema.parse(origin);
  const listing = manifestSchema.parse(
    await fetchJson(origin + discoveryPath, { headers: { Accept: 'application/json' } }, 2_000_000),
  );
  ensure(listing.origin === origin, 'The manifest belongs to another seller origin.');
  return listing;
}
