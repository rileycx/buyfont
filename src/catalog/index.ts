import { systemFonts, referenceOnly } from './references.js';
import { marketFamilies, marketFamily, marketStyle } from './marketplace.js';
import { communityListings, offlineFamilies } from './public.js';
import { type Font, normalize, same, productLink, ensure, label } from '../types.js';
import { commercialFamilies } from './commercial.js';
import { selectionListings } from './selections.js';
import { moreListings } from './more.js';
import { dinamoSections, klimFamilies, swissFamilies } from './subfamilies.js';
import { dinamo, shops } from './foundries.js';
import { openIndex } from '../providers/open.js';
import { shopSearch, shopByUrl } from '../providers/shop.js';

const caseOverrides: Record<string, string> = {
  gt: 'GT',
  pp: 'PP',
  scto: 'Scto',
  ceo: 'CEO',
  rm: 'RM',
  px: 'Px',
  soehne: 'Söhne',
  plain1: 'Plain',
  newparis: 'NewParis',
  newpanam: 'NewPanam',
  sangbleu: 'SangBleu',
  aeonik: 'Aeonik',
  xx: 'XX',
  xxx: 'XXX',
  xxxx: 'XXXX',
};
const title = (slug: string) =>
  slug
    .split(/[-_]/)
    .map((w) => caseOverrides[w] || w[0]?.toUpperCase() + w.slice(1))
    .join(' ');
const swissNames: Record<string, string> = {
  brrr: 'BRRR',
  ikanseeyouall: 'IKANSEEYOUALL',
  'kopy-me': 'KOPYME',
  krsna: 'KRSNA',
  newpanam: 'NewPanam',
  newparis: 'NewParis',
  'only-extended': 'Only',
  sangbleu: 'SangBleu',
  'sangbleu-og': 'SangBleu OG',
  thew: 'TheW',
  vogy: 'Vogy Smog',
};
const extras: Record<string, string[]> = {
  soehne: ['Soehne', 'Sohne'],
  aeonik: ['Aeonik Pro'],
};
function foundries(): Font[] {
  const entries: Font[] = Object.entries(dinamo).map(([slug, name]) => ({
    id: 'dinamo:' + slug,
    source: 'dinamo',
    seller: 'Dinamo',
    family: 'ABC ' + name,
    aliases: [name],
    url: 'https://abcdinamo.com/buy/' + slug,
    termsUrl: 'https://abcdinamo.com/licenses',
    metric: 'employees',
  }));
  for (const [slug, sections] of Object.entries(dinamoSections)) {
    const parent = entries.find((e) => e.id === 'dinamo:' + slug)!;
    for (const section of sections) {
      const name = 'ABC ' + section;
      if (same(parent.family, name)) continue;
      entries.push({
        ...parent,
        id: parent.id + ':' + normalize(section).replaceAll(' ', '-'),
        family: name,
        aliases: [section],
        parent: parent.id,
      });
    }
  }
  entries.push({
    id: 'foundry:dinamo:areal',
    source: 'foundry',
    family: 'ABC Areal',
    aliases: ['Areal', 'ABC Areal Mono', 'ABC Areal Semi Mono'],
    seller: 'Dinamo',
    url: 'https://abcdinamo.com/free/areal',
    termsUrl: 'https://abcdinamo.com/licenses',
    notes: ['Review the download conditions and usage rights with Dinamo.'],
  });
  const pp = {
    key: 'pangram',
    name: 'Pangram Pangram',
    product: 'https://pangrampangram.com/products/{slug}',
    terms: 'https://pangrampangram.com/pages/faq',
    slugs: [
      'acma',
      'agrandir',
      'air',
      'altera',
      'casa-stencil',
      'charlevoix-pro',
      'chronos-serif',
      'cirka',
      'editorial-new',
      'editorial-old',
      'editorial-sans',
      'eiko',
      'formula',
      'fragment',
      'fraktion',
      'frama',
      'fuji-sans',
      'gatwick',
      'gosha-sans',
      'grafier',
      'hatton',
      'kyoto',
      'lettra-mono',
      'migra',
      'model',
      'model-plastic',
      'monument',
      'monument-extended',
      'mori',
      'museum',
      'neue-corp',
      'neue-gstaad',
      'neue-machina',
      'neue-machina-plain',
      'neue-montreal',
      'neue-montreal-arabic',
      'neue-montreal-mono',
      'neue-world',
      'neue-york',
      'nikkei',
      'object-sans',
      'palma',
      'pangaia',
      'pangram-sans',
      'pangram-sans-rounded',
      'pier-sans',
      'playground',
      'rader',
      'radio-grotesk',
      'right-didone',
      'right-gothic',
      'right-grotesk',
      'right-grotesk-mono',
      'right-grotesk-tall',
      'right-sans',
      'right-serif',
      'right-serif-mono',
      'right-slab',
      'stellar-sans',
      'stylo',
      'supply',
      'talisman',
      'telegraf',
      'valve',
      'watch',
      'woodland',
      'writer',
    ],
  };
  const fontshare = {
    key: 'fontshare',
    name: 'Fontshare',
    product: 'https://www.fontshare.com/fonts/{slug}',
    terms: 'https://www.fontshare.com/about',
    slugs: [
      'satoshi',
      'general-sans',
      'switzer',
      'cabinet-grotesk',
      'clash-display',
      'clash-grotesk',
      'zodiak',
      'panchang',
      'author',
      'chillax',
      'array',
      'bespoke-slab',
      'supreme',
      'ranade',
      'melodrama',
      'synonym',
      'boska',
      'spline-sans',
      'stardom',
      'telma',
      'tanker',
      'zodiak',
      'khand',
      'alpino',
      'aktura',
      'gambetta',
    ],
  };
  for (const group of [...shops, pp, fontshare])
    for (const slug of new Set(group.slugs)) {
      const name = group.key === 'swiss' ? (swissNames[slug] ?? title(slug)) : title(slug);
      const entry: Font = {
        id: `foundry:${group.key}:${slug}`,
        family: (group === pp ? 'PP ' : '') + name,
        aliases: [...(group === pp ? [name] : []), ...(extras[slug] ?? [])],
        source: 'foundry',
        url: group.product.replace('{slug}', slug),
        termsUrl: group.terms || undefined,
        seller: group.name,
      };
      if (group === pp) {
        entry.metric = 'monthlyPageviews';
        entry.notes = [
          'Choose Web License and remove the default Print License if you only need web rights.',
          'Use the project’s combined monthly pageviews across domains. Check each requested weight. Web apps require separate review.',
        ];
      }
      if (group === fontshare)
        entry.notes = [
          'Review this family’s license on Fontshare. A no-cost license can still require acceptance or attribution.',
        ];
      if (group.key === 'klim') {
        entry.metric = 'monthlyPageviews';
        entry.termsUrl = 'https://klim.co.nz/licences/web-fonts/';
      }
      if (group.key === 'grilli') entry.metric = 'monthlyVisitors';
      if (group.key === 'typeco') {
        entry.termsUrl = 'https://cotypefoundry.com/licensing';
        if (!['gridular', 'betatron'].includes(slug)) {
          entry.metric = 'monthlyPageviews';
          entry.notes = [
            'Use monthly page loads for the licensed domain. Check the current Web Licence on the licensing page.',
          ];
        } else
          entry.notes = [
            'Free listing. Verify the actual agreement, permitted formats and hosting rights.',
          ];
      }
      if (group.key === 'blaze') {
        entry.metric = 'companyEmployees';
        entry.notes = [
          'Professional use depends on licensed company size. For shared use across affiliates, combine all participating entities with the seller. Contact the seller above 500 employees.',
        ];
      }
      if (group.key === 'faire') {
        entry.metric = 'companyEmployees';
        entry.notes = [
          'Count full-time and part-time staff at the licensed company. Select web rights and confirm subcontractor access.',
        ];
      }
      if (group.key === 'schick') {
        entry.metric = 'monthlyVisitors';
        entry.notes = [
          'Check identifiable monthly visitors across the licensed sites on the server and domain. Confirm analytics and reporting requirements.',
        ];
      }
      if (group.key === 'optimo') {
        entry.metric = 'monthlyVisitors';
        entry.notes = [
          'Use unique monthly visitors. Verify domain ownership and self-hosting on the domains named in the order.',
        ];
      }
      if (group.key === 'displaay') {
        entry.termsUrl = 'https://displaay.net/help/licenses';
        entry.metric = 'companyEmployees';
        entry.notes = [
          'Check the end client’s staff count and intended use. Confirm the exact edition, including any separate free edition.',
        ];
      }
      if (group.key === 'ohno') {
        if (['blazeface', 'casual', 'fatface', 'softie'].includes(slug)) {
          entry.aliases = [entry.family];
          entry.family = 'Ohno ' + entry.family;
        }
        entry.termsUrl = 'https://ohnotype.co/info/licenses/web';
        entry.metric = 'monthlyPageviews';
        entry.notes = [
          'Select Web for the requested styles and monthly pageview tier. Confirm the licensed sites.',
        ];
      }
      if (group.key === 'commercial') {
        entry.metric = 'monthlyVisitors';
        entry.notes = [
          'One domain. Use monthly unique visitors. Confirm the required scripts and the licensed entity at the seller.',
          'Commercial Type requires an account for checkout.',
        ];
        const international =
          slug === 'graphik_international'
            ? ['graphik_thai']
            : slug === 'lyon_international'
              ? ['lyon_arabic', 'lyon_hebrew']
              : [];
        for (const group of international)
          for (const child of commercialFamilies[group] ?? []) {
            entries.push({
              ...entry,
              family: title(child),
              url: 'https://commercialtype.com/catalog/' + group + '/' + child,
              id: entry.id + ':' + child,
              aliases: [],
              parent: entry.id,
            });
          }
        const children = commercialFamilies[slug] ?? [];
        if (children.length) {
          const root = entry.url;
          if (children.includes(slug)) {
            entry.url = root + '/' + slug;
            entries.push({
              ...entry,
              id: entry.id + ':collection',
              family: name + ' Collection',
              url: root,
              aliases: [],
              parent: entry.id,
            });
          }
          for (const child of children) {
            if (child === slug) continue;
            entries.push({
              ...entry,
              family: title(child),
              url: root + '/' + child,
              id: entry.id + ':' + child,
              aliases: [],
              parent: entry.id,
            });
          }
        }
      }
      if (group.key === 'swiss') {
        entry.notes = [
          'Check whether contractors need the Sharing Extension. Group licenses require a quote.',
        ];
        // Retain the original Only Extended ID for the specific subfamily.
        const only = slug === 'only-extended';
        const originalId = entry.id;
        if (only) entry.id += ':collection';
        const members = swissFamilies[slug] ?? [];
        for (const member of members) {
          const family = name + ' ' + member;
          entries.push({
            ...entry,
            family,
            id:
              only && member === 'Extended'
                ? originalId
                : entry.id + ':' + normalize(member).replace('’', '').replace(' ', '-'),
            parent: entry.id,
            aliases: member.startsWith('Int’l')
              ? [
                  family.replace('Int’l', 'International'),
                  family.replace('’', "'"),
                  family.replace('’', ''),
                ]
              : [],
          });
        }
      }
      if (group.key === 'schick' && slug === 'noe') {
        for (const part of ['Display', 'Text'])
          entries.push({
            ...entry,
            family: 'Noe ' + part,
            id: entry.id + ':' + part.toLowerCase(),
            parent: entry.id,
            aliases: [],
          });
      }
      if (group.key === 'klim') {
        entry.productPages = [
          'https://klim.co.nz/fonts/' + slug + '/',
          'https://klim.co.nz/collections/' + slug + '/',
        ];
        for (const part of klimFamilies[slug] ?? []) {
          if (part === slug) continue;
          const family = title(part);
          entries.push({
            ...entry,
            family,
            id: entry.id + ':' + part,
            parent: entry.id,
            aliases: part.startsWith('soehne-')
              ? [family.replace('Söhne', 'Soehne'), family.replace('Söhne', 'Sohne')]
              : [],
            productPages: ['https://klim.co.nz/fonts/' + part + '/'],
          });
        }
      }
      entries.push(entry);
    }
  return entries;
}
export const directory = [
  ...foundries(),
  ...moreListings(),
  ...selectionListings(),
  ...communityListings(),
  ...marketFamilies,
  ...systemFonts,
];
export const exact = (f: Font, s: string) =>
  same(f.family, s) || f.aliases?.some((a) => same(a, s)) === true;
const relatedMatch = (f: Font, s: string) =>
  !!f.relatedNames?.some(
    (related) =>
      same(related, s) ||
      (normalize(s).startsWith(normalize(related) + ' ') &&
        (sellerStyle.test(normalize(s).slice(normalize(related).length + 1)) ||
          (marketFamily(f) && marketStyle(normalize(s).slice(normalize(related).length + 1))))),
  );
export const nameMatches = (f: Font, s: string) =>
  [f.family, ...(f.aliases ?? [])].some((a) => normalize(a).includes(normalize(s))) ||
  relatedMatch(f, s);
const rank = (f: Font, q: string) =>
  exact(f, q)
    ? 0
    : relatedMatch(f, q)
      ? 1
      : normalize(f.family).startsWith(normalize(q))
        ? 2
        : nameMatches(f, q)
          ? 3
          : 4;
export function webQuery(q: string) {
  const query = `"${q}" typeface official foundry webfont license buy`;
  return { query, url: 'https://www.google.com/search?q=' + encodeURIComponent(query) };
}
export async function fromUrl(value: string, expected?: string, extra: Font[] = []): Promise<Font> {
  const u = new URL(productLink.parse(value));
  const configured = extra.filter(
    (f) => f.source === 'direct' && f.url === u.href && (!expected || exact(f, expected)),
  );
  if (configured.length === 1) return configured[0]!;
  const path = u.pathname.replace(/\/$/, '');
  if (u.hostname === 'abcdinamo.com' && path.startsWith('/typefaces/'))
    u.pathname = path === '/typefaces/areal' ? '/free/areal' : path.replace('/typefaces/', '/buy/');
  if (u.hostname === 'www.grillitype.com' && path.endsWith('/buy')) u.pathname = path.slice(0, -4);
  const match = [...directory, ...extra.filter((f) => f.id.startsWith('followed:'))].find((f) => {
    if (!expected && referenceOnly(f)) return false;
    if (expected && !exact(f, expected)) return false;
    // A script-specific page can have different cuts from the default edition.
    if (u.hostname === 'lineto.com' && u.searchParams.has('set')) return false;
    if (f.productPages?.includes(u.origin + path + '/')) return true;
    if (f.parent && !expected && directory.some((p) => p.id === f.parent && p.url === f.url))
      return false;
    const product = new URL(f.url);
    return (
      product.origin === u.origin &&
      product.pathname.replace(/\/$/, '') === u.pathname.replace(/\/$/, '') &&
      Array.from(product.searchParams.entries()).every(([k, v]) => u.searchParams.get(k) === v)
    );
  });
  if (match) return match;
  if (u.hostname === 'fontsource.org' && path.startsWith('/fonts/')) {
    const id = path.split('/')[2];
    const f = (await openIndex()).find((e) => e.id === 'open:' + id);
    if (f && (!expected || exact(f, expected))) return f;
  }
  if (u.hostname === 'fonts.google.com' && path.startsWith('/specimen/')) {
    const name = decodeURIComponent(path.split('/')[2] || '').replaceAll('+', ' ');
    const f = (await openIndex()).find((e) => same(e.family, name));
    if (f && (!expected || exact(f, expected))) return f;
  }
  const shop = await shopByUrl(u).catch(() => undefined);
  if (shop && (!expected || exact(shop, expected))) return shop;
  // Arbitrary links are passed back for agent verification, never fetched by the server.
  return {
    id: u.href,
    source: 'web',
    family: expected ? label.parse(expected) : u.hostname,
    seller: u.hostname,
    url: u.href,
  };
}
// Resolve a familiar style suffix only when a single, longest known family prefix matches.
// Always preserve full family names (e.g. Inter Tight) and require seller confirmation of styles.
const weight =
  /^(?:(?:extra |ultra |semi |demi )?(?:thin|hairline|extra ?light|light|regular|normal|medium|semi ?bold|demi ?bold|bold|extra ?bold|black|heavy|[1-9]\d{0,2}|1000)(?: italic)?|variable(?: italic)?|italic|[1-9]00i)$/i;
const sellerStyle =
  /^(?:(?:standard|basic|alt|condensed|compressed|expanded|extended|mono|display|text|headline|narrow|fine|wide) )?(?:hairline|thin|ultra light|extra light|light|book|regular|roman|medium|semibold|semi bold|bold|extra bold|ultra bold|black|heavy|super|ultra|variable|collection|complete family|full family|family)(?: italic| oblique)?$|^(?:(?:extraleicht|leicht|buch|kräftig|halbfett|dreiviertelfett|fett|extrafett)(?: kursiv)?|italic|oblique)$/i;
function interpretStyle(value: string, catalog: Font[]) {
  if (catalog.some((f) => exact(f, value))) return;
  const words = value.trim().split(/\s+/);
  for (let n = words.length - 1; n > 0 && n >= words.length - 5; n--) {
    const family = words.slice(0, n).join(' ');
    const style = words.slice(n).join(' ');
    const hits = catalog.filter((f) => exact(f, family));
    if (
      hits.length > 1 &&
      (sellerStyle.test(normalize(style)) || marketStyle(style) || weight.test(normalize(style)))
    )
      return { choices: hits };
    if (hits.length !== 1) continue;
    const match = hits[0]!;
    if (!['open', 'direct', 'foundry', 'dinamo'].includes(match.source)) continue;
    const allowed = match.source === 'open' ? weight : sellerStyle;
    if (marketFamily(match) && marketStyle(style)) return { font: match, style };
    const published = match.publishedStyles?.filter((s) => same(s, style));
    if (published?.length === 1) return { font: match, style: published[0]! };
    if (allowed.test(normalize(style))) return { font: match, style };
  }
}
export function splitStyle(value: string, catalog: Font[]) {
  const result = interpretStyle(value, catalog);
  return result?.font ? { font: result.font, style: result.style } : undefined;
}
export function cleanPrompt(value: string) {
  return value
    .trim()
    .replace(/^(?:please )?(?:buy|license|get)\s+(?:the font\s+)?["“]?(.+?)["”]?$/i, '$1');
}

// A buyer may have connected a seller that also has a public listing. Collapse
// the duplicate only for the exact same product URL and family. A name alone
// never selects one shop over another or picks between two connected SKUs.
export function lookupDirectory(extra: Font[] = []) {
  if (!extra.length) return directory;
  const connected = new Set(
    extra.filter((f) => f.source === 'direct').map((f) => JSON.stringify([f.url, f.family])),
  );
  return [...extra, ...directory.filter((f) => !connected.has(JSON.stringify([f.url, f.family])))];
}

export async function searchFonts(
  query: string,
  options: { extra?: Font[]; includeShop?: boolean; offline?: boolean } = {},
) {
  const q = cleanPrompt(query);
  if (/^https:\/\//i.test(q)) {
    if (options.offline) {
      const url = productLink.parse(q);
      return {
        results: [...lookupDirectory(options.extra), ...offlineFamilies()].filter(
          (f) => f.url === url || f.productPages?.includes(url),
        ),
        warnings: [] as string[],
      };
    }
    return { results: [await fromUrl(q, undefined, options.extra)], warnings: [] as string[] };
  }
  label.parse(q);
  ensure(!q.includes('://'), 'Use a public HTTPS link.');
  const warnings: string[] = [];
  const local = lookupDirectory(options.extra);
  // Known requests resolve locally even when the provider is down. Open
  // downloads still verify the current package, identity and license.
  let index = [...local, ...offlineFamilies()];
  let parsed = interpretStyle(q, index);
  // An exact name collision or a known alternate title needs a buyer choice.
  // A higher-ranked remote suggestion must never silently resolve it.
  const related = index.some((f) => relatedMatch(f, q));
  if (!options.offline && !parsed && !related && !index.some((f) => exact(f, q))) {
    const fresh = await openIndex().catch(() => {
      warnings.push('Fontsource is unavailable. Using the bundled directory.');
      return undefined;
    });
    if (fresh) {
      index = [...local, ...fresh];
      parsed = interpretStyle(q, index);
    }
  }
  if (parsed?.choices) return { results: parsed.choices, warnings, fallback: webQuery(q) };
  if (parsed?.font)
    return {
      results: [parsed.font],
      warnings,
      interpretation: { family: parsed.font.family, style: parsed.style },
      fallback: webQuery(q),
    };
  const matched = index.filter((f) => nameMatches(f, q) || normalize(f.seller) === normalize(q));
  // The open catalog and foundry list are matched locally. Only font names are sent to Shop.
  if (
    !options.offline &&
    options.includeShop !== false &&
    !related &&
    !matched.some((f) => exact(f, q)) &&
    q.length >= 3
  ) {
    const shop = await shopSearch(q).catch(() => {
      warnings.push('Shop search is unavailable.');
      return [];
    });
    matched.push(...shop);
  }
  const ordered = matched.sort((a, b) => rank(a, q) - rank(b, q));
  const results = [...new Map(ordered.map((f) => [f.id, f])).values()].slice(0, 16);
  return { results, warnings, fallback: webQuery(q) };
}
