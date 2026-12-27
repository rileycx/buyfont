import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { ensure, label, normalize, type Font } from '../types.js';

// These are discovery aids. A collection cannot supply a purchasable variant,
// a current price or rights by itself. Identifiers use public collection handles.
const names = z.array(label).min(1).max(40).optional();
export const collectionsSchema = z.strictObject({
  version: z.literal(1),
  checkedOn: z.iso.date(),
  collections: z
    .array(
      z.strictObject({
        family: label,
        publisher: label,
        handle: z
          .string()
          .regex(/^[a-z0-9-]+-font-[a-z0-9-]+$/)
          .max(200),
        aliases: names,
        relatedNames: names,
      }),
    )
    .min(1),
});
const { collections } = collectionsSchema.parse(
  JSON.parse(readFileSync(new URL('../../registry/myfonts.json', import.meta.url), 'utf8')),
);
ensure(
  new Set(collections.map((x) => x.handle)).size === collections.length,
  'Duplicate marketplace collection.',
);
const base = 'https://www.myfonts.com/collections/';
export const marketFamilies = collections.map(({ handle, ...row }): Font => ({
  ...row,
  id: 'myfonts:' + handle,
  seller: 'MyFonts',
  source: 'foundry',
  url: base + handle,
  termsUrl: 'https://www.myfonts.com/pages/faq',
  metric: 'monthlyPageviews',
  notes: [
    'Publisher · ' + row.publisher + '. Confirm the exact edition, cut and Webfonts variant.',
    'Verify monthly pageviews, domain, license period, renewal and the applicable agreement at this store. Confirm the license owner on the invoice.',
  ],
}));
export const marketFamily = (f: Font) => f.source === 'foundry' && f.id.startsWith('myfonts:');

// Only a recognized public style expression may be appended to a catalog query.
// The search endpoint must never get free-form instructions, buyer fields or a URL.
export function marketStyle(s: string) {
  return /^(?:(?:pro|std|os|w1g) )?(?:(?:[1-9]\d?|display|micro|text|headline|mono) )?(?:(?:condensed|compressed|narrow|extended|expanded|wide) )?(?:(?:(?:extra|ultra|semi|demi) ?)?(?:thin|hairline|light|regular|roman|book|bold|heavy|black|medium|normal)|italic|oblique)(?: italic| oblique)?$/i.test(
    normalize(s),
  );
}

// Do not select a same-name item when the public product data cannot
// distinguish the publishers. Require human verification on the exact page.
export function productHandle(font: Font) {
  const row = marketFamilies.find((f) => f.id === font.id);
  if (!row || row.url !== font.url || row.family !== font.family || row.publisher !== font.publisher)
    return;
  const handle = row.id.slice(8).split('-font-')[0]!;
  if (
    marketFamilies.some(
      (f) =>
        f.id !== row.id && (f.family === row.family || f.id.startsWith('myfonts:' + handle + '-font-')),
    )
  )
    return;
  return handle;
}

// Also used in offline library searches. The product URL and title are
// evidence of a possible prior order, never proof of a current web grant.
export function collectionProductStyle(family: Font, title: string, url: string) {
  const handle = productHandle(family);
  if (!handle || !URL.canParse(url)) return;
  const p = new URL(url);
  if (
    p.origin !== 'https://www.myfonts.com' ||
    url !== p.origin + p.pathname ||
    !/^\/products\/[a-z0-9-]+-\d+$/.test(p.pathname) ||
    !p.pathname.replace(/-\d+$/, '').endsWith('-' + handle)
  )
    return;
  const full = title.toLowerCase();
  const prefix = family.family.toLowerCase() + ' ';
  if (!full.startsWith(prefix)) return;
  if (
    marketFamilies.some(
      (f) =>
        f.family.toLowerCase().startsWith(prefix) &&
        (full === f.family.toLowerCase() || full.startsWith(f.family.toLowerCase() + ' ')),
    )
  )
    return;
  const suffix = title.slice(prefix.length).trim();
  if (!suffix || /\b(?:pack|bundle|set|kit|complete|collection|package)\b/i.test(suffix)) return;
  return suffix;
}
