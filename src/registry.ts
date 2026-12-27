import { z } from 'zod';
import { directory } from './catalog/index.js';
import { cartProvider, selectionProvider } from './capabilities.js';
import { ensure, label, productLink, webTiersSchema } from './types.js';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.number().int().positive();
export const indexSchema = z.strictObject({
  version: z.literal(1),
  catalog: z.strictObject({
    path: z.literal('catalog.json'),
    sha256: digest,
    listings: count,
    sellers: count,
  }),
  open: z.strictObject({
    path: z.literal('open.json'),
    sha256: digest,
    families: count,
    source: z.literal('https://api.fontsource.org/v1/fonts'),
    retrievedAt: z.iso.datetime(),
  }),
});

const key = z.string().regex(/^[-a-zA-Z0-9:_.]+$/);
export const registrySchema = z.strictObject({
  version: z.literal(1),
  listings: z
    .array(
      z.strictObject({
        id: key,
        family: label,
        seller: label,
        url: productLink,
        termsUrl: productLink.optional(),
        aliases: z.array(label).optional(),
        publishedStyles: z.array(label).optional(),
        relatedNames: z.array(label).optional(),
        parent: key.optional(),
        productPages: z.array(productLink).optional(),
        metric: z
          .enum([
            'employees',
            'companyEmployees',
            'monthlyVisitors',
            'monthlyPageviews',
            'monthlyViews',
          ])
          .optional(),
        companyMetric: z.literal('companyEmployees').optional(),
        durationChoices: z.array(label).optional(),
        webTiers: webTiersSchema.optional(),
        hasDesktopTier: z.boolean().optional(),
        capability: z.enum(['link', 'selection', 'cart']),
        notes: z.array(z.string().max(2048)).optional(),
      }),
    )
    .min(1),
});

// Pure export of the public registry. It never incorporates customer files or connected sellers.
export function publicCatalog() {
  const listings = directory
    .map((f) => {
      const { source: _, ...row } = f;
      for (const key of Object.keys(row) as Array<keyof typeof row>)
        if (row[key] === undefined) delete row[key];
      const adapter = cartProvider(f);
      const capability = adapter ? 'cart' : selectionProvider(f) ? 'selection' : 'link';
      return {
        ...row,
        ...(adapter === 'swiss' ? { companyMetric: 'companyEmployees' } : {}),
        capability,
      };
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const ids = new Set(listings.map((f) => f.id));
  ensure(ids.size === listings.length, 'Duplicate public listing ID.');
  ensure(
    listings.every((f) => !f.parent || ids.has(f.parent)),
    'Unknown parent listing.',
  );
  return registrySchema.parse({ version: 1, listings });
}
