import { z } from 'zod';
import { fetchBytes, fetchJson } from '../net.js';
import { checkWoff2, pretty, saveKit, type Files } from '../vault.js';
import {
  type Font,
  type Purchase,
  type Plan,
  ensure,
  label,
  same,
  normalize,
  purchaseSchema,
} from '../types.js';

const idPattern = /^[a-z0-9-]+$/;
const entry = z.object({ id: z.string().regex(idPattern), family: label, license: label });
const version = z.string().regex(/^\d+\.\d+\.\d+$/);
const metadata = entry.extend({
  npmVersion: version,
  variable: z.boolean().default(false),
  defSubset: z.string().regex(idPattern),
  subsets: z.array(z.string().regex(idPattern)),
  styles: z.array(z.enum(['normal', 'italic'])).min(1),
  weights: z.array(z.number().int().min(1).max(1000)).min(1),
  unicodeRange: z.record(z.string(), z.string()).optional(),
  variants: z.record(z.string(), z.record(z.string(), z.record(z.string(), z.unknown()))),
});
type Metadata = z.output<typeof metadata>;
const baseUrl = 'https://api.fontsource.org/v1';
const api = baseUrl + '/fonts';
// Cache successful public metadata briefly. No buyer information goes into these requests.
const cache = new Map<string, { at: number; promise: Promise<Metadata> }>();
async function describe(id: string) {
  ensure(idPattern.test(id), 'Unknown Fontsource ID.');
  const saved = cache.get(id);
  if (saved && Date.now() - saved.at < 300_000) return saved.promise;
  if (cache.size >= 24) cache.delete(cache.keys().next().value!);
  const promise = fetchJson(api + '/' + id, {}, 12_000_000)
    .then((data) => {
      const m = metadata.parse(data);
      ensure(m.id === id, 'The provider returned a different font. Search again.');
      return confirmNamedVariants(m);
    })
    .catch((e) => {
      cache.delete(id);
      throw e;
    });
  cache.set(id, { at: Date.now(), promise });
  return promise;
}
// The Fontsource API can describe a family correctly while listing only a generic Latin variant.
// Use the pinned package file names if the advertised subsets or weights contradict that table.
async function confirmNamedVariants(m: Metadata): Promise<Metadata> {
  const listed = m.subsets.every((sub) =>
    m.weights.some((w) => m.styles.some((s) => m.variants[w]?.[s]?.[sub])),
  );
  if (listed && m.weights.every((w) => m.variants[w])) return m;
  try {
    const raw = await fetchJson(
      'https://data.jsdelivr.com/v1/package/npm/@fontsource/' + m.id + '@' + m.npmVersion + '/flat',
      {},
      8_000_000,
    );
    const files = z.object({ files: z.array(z.object({ name: z.string() })) }).parse(raw).files;
    const names = new Set(files.map((f) => f.name));
    const variants: Metadata['variants'] = {};
    for (const w of m.weights)
      for (const style of m.styles)
        for (const sub of m.subsets) {
          if (!names.has(`/files/${m.id}-${sub}-${w}-${style}.woff2`)) continue;
          const row = (variants[w] ??= {});
          const slant = (row[style] ??= {});
          slant[sub] = true;
        }
    if (Object.keys(variants).length) return { ...m, variants };
  } catch {
    /* Retain only what the original source explicitly listed. */
  }
  return m;
}

async function variableInfo(m: Metadata) {
  if (!m.variable) return;
  const number = z.coerce.number().min(1).max(1000);
  const [axes, versions] = await Promise.all([
    fetchJson(baseUrl + '/variable/' + m.id),
    fetchJson(baseUrl + '/version/' + m.id),
  ]);
  const parsed = z
    .object({ family: label, axes: z.object({ wght: z.object({ min: number, max: number }) }) })
    .parse(axes);
  const v = z.object({ latestVariable: version }).parse(versions).latestVariable;
  ensure(
    parsed.family === m.family && parsed.axes.wght.min < parsed.axes.wght.max,
    'Check this family’s variable weight range.',
  );
  return { range: [parsed.axes.wght.min, parsed.axes.wght.max] as [number, number], version: v };
}
export function openEntry(d: z.output<typeof entry>): Font {
  const url = 'https://fontsource.org/fonts/' + d.id;
  return {
    id: 'open:' + d.id,
    family: d.family,
    seller: 'Fontsource',
    url,
    termsUrl: url + '/about#license',
    source: 'open',
    license: d.license,
  };
}
let index: { at: number; promise: Promise<Font[]> } | undefined;
export async function openIndex() {
  if (index && Date.now() - index.at < 60 * 60_000) return index.promise;
  const promise = fetchJson(api)
    .then((data) => {
      const fonts = z
        .array(z.unknown())
        .parse(data)
        .flatMap((raw) => {
          const row = entry.safeParse(raw);
          return row.success ? [openEntry(row.data)] : [];
        });
      ensure(fonts.length, 'No readable fonts in the catalog.');
      return fonts;
    })
    .catch((e) => {
      index = undefined;
      throw e;
    });
  index = { at: Date.now(), promise };
  return promise;
}
export async function openById(id: string) {
  ensure(idPattern.test(id), 'Unknown Fontsource ID.');
  return openEntry(await describe(id));
}
const weights: Record<string, number> = {
  thin: 100,
  extralight: 200,
  light: 300,
  regular: 400,
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
};
export function parseStyle(value: string) {
  const key = normalize(value).replaceAll(' ', '');
  const italic = key.endsWith('italic') || /^\d+i$/.test(key);
  const n = key.replace(/italic$|^(\d+)i$/, '$1');
  return {
    weight: /^\d{1,4}$/.test(n) ? Number(n) : weights[n || 'regular'],
    variable: n === 'variable',
    slant: italic ? 'italic' : 'normal',
  };
}
function available(m: Metadata, subsets: string[]) {
  return m.weights.flatMap((w) =>
    [...m.styles]
      .sort()
      .reverse()
      .filter((s) => subsets.every((sub) => m.variants[w]?.[s]?.[sub]))
      .map((s) => `${w}${s === 'italic' ? ' italic' : ''}`),
  );
}
const checks: Record<string, RegExp> = {
  'OFL-1.1': /SIL OPEN FONT LICENSE[, ]+\s*Version 1\.1/i,
  'OFL-1.1 AND CC-BY-4.0':
    /SIL OPEN FONT LICENSE[, ]+\s*Version 1\.1[\s\S]*Creative Commons Attribution 4\.0 International Public License/i,
  'Apache-2.0': /Apache License\s+Version 2\.0/i,
  MIT: /Permission is hereby granted, free of charge/i,
  'CC0-1.0': /CC0 1\.0 Universal/i,
  'UFL-1.0': /UBUNTU FONT LICEN[CS]E[, ]+\s*Version 1\.0/i,
  'Bitstream-Vera': /Bitstream Vera/i,
  Unlicense: /free and unencumbered software/i,
};
export function verifyOpenLicense(license: string, bytes: Buffer) {
  const pattern = Object.hasOwn(checks, license) ? checks[license] : undefined;
  ensure(
    pattern && pattern.test(bytes.toString()) && bytes.length > 400,
    'Could not validate the supplied license. Check the font source before installing.',
  );
}
// CJK and some non-Google packages omit a named range. Derive it from the file’s cmap.
export function cssRange(characters: number[]) {
  const runs: string[] = [];
  const sorted = [
    ...new Set(characters.filter((n) => Number.isInteger(n) && n >= 0 && n <= 0x10ffff)),
  ].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    const first = sorted[i]!;
    while (sorted[i + 1] === sorted[i]! + 1) i++;
    const last = sorted[i]!;
    runs.push('U+' + first.toString(16) + (last === first ? '' : '-' + last.toString(16)));
  }
  ensure(
    runs.length > 0 && runs.length < 60_000,
    'Could not confirm the character ranges. Download the subsets separately.',
  );
  return runs.join(', ');
}
async function inspectVariant(bytes: Buffer, weightRange?: [number, number], deriveRange = false) {
  checkWoff2(bytes);
  if (!deriveRange && !weightRange) return;
  const { create } = await import('fontkit');
  const font = create(bytes);
  ensure(!('fonts' in font), 'Unexpected font collection.');
  if (weightRange) {
    const axis = font.variationAxes?.wght;
    ensure(
      axis && axis.min === weightRange[0] && axis.max === weightRange[1],
      'The downloaded file does not match the published variable weights.',
    );
  }
  return deriveRange ? cssRange(font.characterSet) : undefined;
}
async function prepareOpen(
  request: Purchase,
  font: Font,
  buy: boolean,
): Promise<Plan & { sourceFiles?: () => Promise<Files> }> {
  const id = font.id.slice(5);
  const m = await describe(id);
  ensure(
    same(m.family, font.family) && m.license === font.license,
    'Font metadata changed. Search again.',
  );
  const allSubsets = m.subsets.filter((sub) =>
    m.weights.some((w) => m.styles.some((s) => m.variants[w]?.[s]?.[sub])),
  );
  const subsets = [...new Set(request.subsets ?? [m.defSubset])];
  const validSubsets = subsets.every((s) => allSubsets.includes(s));
  const staticOptions = available(m, validSubsets ? subsets : [m.defSubset]);
  const styles = request.styles ?? [
    staticOptions.includes('400') ? '400' : (staticOptions[0] ?? '400'),
  ];
  const selections = styles.map(parseStyle);
  const variable = selections.some((s) => s.variable);
  const info = !buy || variable ? await variableInfo(m).catch(() => undefined) : undefined;
  const dynamic = info ? [...new Set(staticOptions.map((s) => s.replace(/^\d+/, 'variable')))] : [];
  const options = {
    styles: [...staticOptions, ...dynamic],
    subsets: allSubsets,
    weightRange: info?.range,
  };
  const base = { font, request, options };
  if (!validSubsets)
    return {
      ...base,
      status: 'needs_info',
      message: 'Choose a subset available for this family.',
      questions: [{ field: 'subsets', prompt: 'Character subsets', choices: allSubsets }],
    };
  const chosen = [
    ...new Set(
      selections.map(
        ({ weight, slant, variable }) =>
          (variable ? 'variable' : String(weight)) + (slant === 'italic' ? ' italic' : ''),
      ),
    ),
  ];
  if (
    !chosen.every((style) => options.styles.includes(style)) ||
    (variable && selections.some((s) => !s.variable))
  )
    return {
      ...base,
      status: 'needs_info',
      message: variable
        ? 'Choose variable weights or static styles for this kit. Confirm availability for each subset.'
        : 'That style or subset combination is unavailable. No substitution was made.',
      questions: [
        { field: 'styles', prompt: 'Choose an available weight and style', choices: options.styles },
        { field: 'subsets', prompt: 'Character subsets', choices: allSubsets },
      ],
    };
  const pkg = (variable ? '@fontsource-variable/' : '@fontsource/') + id;
  const pkgVersion = variable ? info!.version : m.npmVersion;
  const root = `https://cdn.jsdelivr.net/npm/${pkg}@${pkgVersion}`;
  const terms = root + '/LICENSE';
  const licenseCheck = Object.hasOwn(checks, m.license) && checks[m.license];
  if (!licenseCheck)
    return {
      ...base,
      status: 'manual_review',
      message: 'Review the license at the source before installing.',
      actionUrl: font.url,
    };
  const plan: Plan = {
    ...base,
    request: { ...request, styles: chosen, subsets },
    font: { ...font, termsUrl: terms },
    status: 'open_license',
    message: `No purchase needed. ${m.family} is available under ${m.license}.`,
    notes: [
      `${chosen.join(', ')} · ${subsets.join(', ')} · Fontsource ${pkgVersion}`,
      m.license.includes('CC-BY-4.0')
        ? 'Keep both licenses, the author and icon credits, and the attribution links in LICENSE.txt. Review attribution requirements before use.'
        : 'Keep the supplied license and notices with the files.',
    ],
  };
  async function sourceFiles(): Promise<Files> {
    ensure(chosen.length * subsets.length <= 40, 'Choose at most 40 files per kit.');
    const bytes = await fetchBytes(terms, {}, 300_000);
    verifyOpenLicense(m.license, bytes);
    const files: Files = { 'LICENSE.txt': bytes };
    const urls = [terms],
      css: string[] = [];
    let size = bytes.length;
    for (const s of chosen)
      for (const sub of subsets) {
        const { weight, slant } = parseStyle(s);
        const name = `${id}-${sub}-${variable ? 'wght' : weight}-${slant}.woff2`;
        const url = root + '/files/' + name;
        const data = await fetchBytes(url, {}, 16_000_000);
        ensure((size += data.length) < 58_000_000, 'Kit too large. Select fewer styles or subsets.');
        const supplied = m.unicodeRange?.[sub];
        const computed = await inspectVariant(
          data,
          variable ? info!.range : undefined,
          subsets.length > 1 && !supplied,
        );
        const range = supplied || computed;
        if (subsets.length > 1)
          ensure(
            range && /^U\+[0-9a-f?+-]+(?:,\s*U\+[0-9a-f?+-]+)*$/i.test(range),
            'Missing Unicode ranges. Download the subsets separately.',
          );
        files[name] = data;
        urls.push(url);
        css.push(`@font-face {
  font-family: ${JSON.stringify(m.family)};
  font-style: ${slant};
  font-weight: ${variable ? info!.range.join(' ') : weight};
  font-display: swap;
  src: url("./${name}") format("woff2");${subsets.length > 1 ? '\n  unicode-range: ' + range + ';' : ''}
}`);
      }
    files['fonts.css'] = Buffer.from(css.join('\n\n') + '\n');
    files['source.json'] = Buffer.from(pretty({ package: pkg, version: pkgVersion, urls, subsets }));
    return files;
  }
  return { ...plan, sourceFiles };
}

export async function planOpen(request: Purchase, font: Font, buy: boolean): Promise<Plan> {
  const { sourceFiles, ...plan } = await prepareOpen(request, font, buy);
  if (!buy || !sourceFiles) return plan;
  const files = await sourceFiles();
  const kit = await saveKit(
    {
      kind: 'open',
      family: font.family,
      styles: plan.request.styles!,
      license: font.license!,
      source: font.url,
    },
    files,
  );
  return {
    ...plan,
    status: 'delivered',
    message: 'Your web kit is ready. Keep the license with the font files.',
    kit,
  };
}

// The specimen uses exactly one validated, license-checked file. Preview text never leaves the browser.
export const previewSchema = z.strictObject({
  id: z
    .string()
    .regex(/^open:[a-z0-9-]+$/)
    .max(100),
  style: label,
  subset: z.string().regex(idPattern).max(40),
});
export async function previewOpen(input: unknown) {
  const { id, style, subset } = previewSchema.parse(input);
  const request = purchaseSchema.parse({ font: id, styles: [style], subsets: [subset] });
  const font = await openById(id.slice(5));
  const prepared = await prepareOpen(request, font, true);
  ensure(prepared.sourceFiles, 'Preview unavailable for this combination.');
  const files = await prepared.sourceFiles();
  const data = Object.entries(files).find(([name]) => name.endsWith('.woff2'))?.[1];
  ensure(data, 'This font does not have a preview.');
  return data;
}
