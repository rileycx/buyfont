import { z } from 'zod';
import { marketFamilies } from './catalog/marketplace.js';
import { openEntry } from './providers/open.js';
import { metricSchema } from './discovery.js';
import type { openSnapshotSchema } from './catalog/public.js';
import { systemFonts, referenceOnly } from './catalog/references.js';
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
    // Keep non-product references out of seller counts and the strict v1 shape stable.
    // registry/myfonts.json carries the publisher field keyed by collection handle.
    .filter((f) => !referenceOnly(f))
    .map((f) => {
      const { source: _, publisher: _publisher, ...row } = f;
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

// A public lookup needs one small file and no server. Prefixes route requests
// only. Neither stripping punctuation nor folding accents identifies a product.
export function lookupPrefix(name: string) {
  return (
    name
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 2) || 'other'
  );
}
const lookupEntry = z.strictObject({
  name: label,
  match: z.enum(['family', 'alias', 'related']),
  id: key,
  family: label,
  seller: label,
  publisher: label.optional(),
  url: productLink,
  termsUrl: productLink.optional(),
  capability: z.enum(['link', 'selection', 'cart', 'open_catalog', 'reference_only']),
  metric: metricSchema.optional(),
  license: label.optional(),
});
export const lookupSchema = z.strictObject({
  version: z.literal(1),
  prefix: z.string().regex(/^(?:[a-z0-9]{1,2}|other)$/),
  entries: z.array(lookupEntry).min(1),
});
export const lookupIndexSchema = z.strictObject({
  version: z.literal(1),
  entries: count,
  files: z
    .array(
      z.strictObject({
        path: z.string().regex(/^(?:[a-z0-9]{1,2}|other)\.json$/),
        entries: count,
        sha256: digest,
      }),
    )
    .min(1),
});

export function publicLookups(
  catalog: z.output<typeof registrySchema>,
  open: z.output<typeof openSnapshotSchema>,
) {
  const credits = new Map(marketFamilies.map((f) => [f.id, f.publisher]));
  type Entry = z.output<typeof lookupEntry>;
  const pages = new Map<string, Entry[]>();
  function add(row: Omit<Entry, 'name' | 'match'>, aliases: string[] = [], related: string[] = []) {
    const names = new Map<string, Entry['match']>();
    for (const name of related) names.set(name, 'related');
    for (const name of aliases) names.set(name, 'alias');
    names.set(row.family, 'family');
    for (const [name, match] of names) {
      const prefix = lookupPrefix(name);
      const entries = pages.get(prefix) ?? [];
      entries.push({ name, match, ...row });
      pages.set(prefix, entries);
    }
  }
  for (const {
    id,
    family,
    seller,
    url,
    termsUrl,
    metric,
    capability,
    aliases,
    relatedNames,
  } of catalog.listings) {
    add(
      { id, family, seller, publisher: credits.get(id), url, termsUrl, metric, capability },
      aliases,
      relatedNames,
    );
  }
  for (const item of open.families) {
    const { id, family, seller, url, termsUrl, license } = openEntry(item);
    add({ id, family, seller, url, termsUrl, license, capability: 'open_catalog' });
  }
  for (const { id, family, seller, url, termsUrl, relatedNames } of systemFonts) {
    add({ id, family, seller, url, termsUrl, capability: 'reference_only' }, [], relatedNames);
  }
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return [...pages.keys()].sort().map((prefix) => {
    const entries = pages.get(prefix)!.sort((a, b) => compare(a.name, b.name) || compare(a.id, b.id));
    return lookupSchema.parse({ version: 1, prefix, entries });
  });
}
