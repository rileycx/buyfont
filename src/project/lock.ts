import { z } from 'zod';
import { grantSchema } from '../checkout/terms.js';
import { faceSchema } from '../checkout/delivery.js';
import { digest, pretty } from '../vault.js';
import { ensure, label, normalize } from '../types.js';

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const slug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,119}$/);
const names = z.array(label).min(1).max(30);
const asset = faceSchema.extend({
  sha256: hash,
  file: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,179}\.woff2$/),
  unicodeRange: z
    .string()
    .max(600000)
    .regex(/^U\+[0-9a-f?]{1,6}(?:-[a-f0-9]{1,6})?(?:, *U\+[0-9a-f?]{1,6}(?:-[a-f0-9]{1,6})?)*$/i)
    .optional(),
});
const common = {
  family: label,
  styles: names,
  files: z.array(asset).min(1).max(40),
};
const open = z.strictObject({
  source: z.literal('fontsource'),
  ...common,
  id: slug,
  version: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .max(40),
  variable: z.boolean(),
  subsets: z.array(slug).min(1).max(12),
  license: label,
  licenseSha256: hash,
});
const paid = z.strictObject({
  source: z.literal('commercial'),
  ...common,
  // Opaque library reference. No order number, account, payer, owner or checkout link.
  reference: hash,
  proofSha256: hash,
  webGrant: grantSchema,
});
export const lockSchema = z.strictObject({
  version: z.literal(1),
  fonts: z.array(z.discriminatedUnion('source', [open, paid])).max(100),
});
export type FontLock = z.output<typeof lockSchema>;
export type LockedFont = FontLock['fonts'][number];
export type OpenEntry = z.output<typeof open>;
export type CommercialEntry = z.output<typeof paid>;
export const maxLock = 4_000_000;
export const maxProject = 160_000_000;
export const cssName = 'fonts.css';
export const cssURL = '/fonts/buyfont/' + cssName;
export const directory = 'public/fonts/buyfont';
export const entryKey = (f: LockedFont) => digest(Buffer.from(JSON.stringify(f)));
export const folder = (f: LockedFont) =>
  (f.source === 'fontsource' ? f.id : 'web') + '-' + entryKey(f).slice(0, 16);

export function openName(
  f: Pick<OpenEntry, 'id' | 'variable'>,
  weight: number,
  slant: string,
  subset: string,
) {
  return f.id + '-' + subset + '-' + (f.variable ? 'wght' : weight) + '-' + slant + '.woff2';
}
// Paths and CSS are derived from validated data, never copied from a project lock.
export function validateLock(raw: unknown): FontLock {
  const lock = lockSchema.parse(raw);
  ensure(Buffer.byteLength(pretty(lock)) <= maxLock, 'fonts.lock is too large.');
  let count = 0;
  const used = new Map<
    string,
    { start: number; end: number; subset?: string; entry: LockedFont; range?: string }[]
  >();
  for (const f of lock.fonts) {
    const styles = new Set(f.styles);
    ensure(
      styles.size === f.styles.length && f.styles.every((s) => f.files.some((a) => a.selection === s)),
      'A locked style is missing or repeated.',
    );
    const names = new Set<string>();
    if (f.source === 'fontsource') {
      ensure(
        f.subsets.length * styles.size === f.files.length &&
          new Set(f.subsets).size === f.subsets.length,
        'Inconsistent subset count in fonts.lock.',
      );
    }
    for (const a of f.files) {
      ensure(++count <= 300, 'Too many files in this font project.');
      ensure(
        styles.has(a.selection) && !names.has(a.file.toLowerCase()),
        'Unknown selection or duplicate web file.',
      );
      names.add(a.file.toLowerCase());
      const [start, end] = Array.isArray(a.weight) ? a.weight : ([a.weight, a.weight] as const);
      ensure(!Array.isArray(a.weight) || end > start, 'Invalid variable weight range.');
      let subset: string | undefined;
      if (f.source === 'fontsource') {
        subset = f.subsets.find((s) => openName(f, start, a.slant, s) === a.file);
        const style =
          (f.variable ? 'variable' : String(start)) + (a.slant === 'italic' ? ' italic' : '');
        ensure(
          subset &&
            a.slant !== 'oblique' &&
            a.selection === style &&
            Array.isArray(a.weight) === f.variable &&
            (f.subsets.length === 1 || a.unicodeRange),
          'The locked Fontsource asset does not match the style or subset.',
        );
      }
      const key = JSON.stringify([normalize(f.family), a.slant]);
      const prior = used.get(key) ?? [];
      // Separate character ranges within a single seller-supplied package can share a weight.
      const collision = prior.some((p) => {
        if (p.start > end || p.end < start) return false;
        if (p.entry === f && a.unicodeRange && p.range && a.unicodeRange !== p.range) return false;
        return true;
      });
      ensure(
        !collision,
        'Overlapping styles for ' +
          f.family +
          '. Combine subsets in a single request or choose non-overlapping weights.',
      );
      prior.push({ start, end, entry: f, range: a.unicodeRange });
      used.set(key, prior);
    }
  }
  return lock;
}
export function stylesheet(lock: FontLock) {
  return Buffer.from(
    lock.fonts
      .flatMap((f) =>
        f.files.map(
          (a) => `@font-face {
  font-family: ${JSON.stringify(f.family)};
  font-style: ${a.slant};
  font-weight: ${Array.isArray(a.weight) ? a.weight.join(' ') : a.weight};
  font-display: swap;
  src: url("./${folder(f)}/${a.file}") format("woff2");${a.unicodeRange ? '\n  unicode-range: ' + a.unicodeRange + ';' : ''}
}`,
        ),
      )
      .join('\n\n') + '\n',
  );
}
export function marker(files: Map<string, string>) {
  const rows = [...files]
    .filter(([name]) => name !== '.gitignore')
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Buffer.from(
    '# Generated by Buyfont. Rebuild with buyfont install.\n*\n# SHA256 ' +
      digest(Buffer.from(JSON.stringify(rows))) +
      '\n',
  );
}
export function expectedFiles(lock: FontLock) {
  const expected = new Map<string, string>([[cssName, digest(stylesheet(lock))]]);
  for (const f of lock.fonts) {
    const prefix = folder(f) + '/';
    if (f.source === 'fontsource') expected.set(prefix + 'LICENSE.txt', f.licenseSha256);
    for (const a of f.files) expected.set(prefix + a.file, a.sha256);
  }
  expected.set('.gitignore', digest(marker(expected)));
  return expected;
}
