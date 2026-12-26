import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { ensure, label } from '../types.js';
import { digest, pretty, checkWoff2, type Files } from '../vault.js';
import { type Quote, orderSchema, quoteSchema } from './terms.js';

const attachment = z.strictObject({
  name: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}\.(?:woff2|txt|pdf)$/),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  data: z.base64(),
});
const weight = z.number().int().min(1).max(1000);
export const faceSchema = z.strictObject({
  file: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}\.woff2$/),
  selection: label.describe('One of the accepted scope.styles names or packages.'),
  weight: z.union([weight, z.tuple([weight, weight])]),
  slant: z.enum(['normal', 'italic', 'oblique']),
  unicodeRange: z
    .string()
    .max(8192)
    .regex(/^U\+[0-9a-f?]{1,6}(?:-[a-f0-9]{1,6})?(?:, *U\+[0-9a-f?]{1,6}(?:-[a-f0-9]{1,6})?)*$/i)
    .optional(),
});
export const issuedSchema = z.strictObject({
  status: z.literal('issued'),
  quote: quoteSchema,
  order: orderSchema.required(),
  files: z.array(attachment).min(3).max(40),
  faces: z.array(faceSchema).min(1).max(38),
});
export type Face = z.output<typeof faceSchema>;
export type Delivery = z.output<typeof issuedSchema>;
export function encodeAttachments(files: Files) {
  return Object.entries(files).map(([name, b]) => ({
    name,
    data: b.toString('base64'),
    sha256: digest(b),
  }));
}

export function unpackDelivery(expected: Quote, raw: unknown, demo = false) {
  const { quote, order, files: received, faces } = issuedSchema.parse(raw);
  ensure(
    isDeepStrictEqual(quote, expected) && isDeepStrictEqual(order.total, quote.terms.total),
    'Unmatched charge or delivery.',
  );
  const files: Files = {};
  let size = 0;
  const names = new Set<string>();
  for (const f of received) {
    const bytes = Buffer.from(f.data, 'base64');
    const key = f.name.toLowerCase();
    ensure(
      digest(bytes) === f.sha256 &&
        !names.has(key) &&
        bytes.length > 0 &&
        (size += bytes.length) <= 28_000_000,
      'Invalid seller attachment.',
    );
    if (f.name.endsWith('.pdf')) ensure(bytes.subarray(0, 5).toString() === '%PDF-', 'Invalid PDF.');
    if (f.name.endsWith('.woff2')) checkWoff2(bytes);
    if (f.name.endsWith('.txt'))
      ensure(!bytes.includes(0) && bytes.toString().trim().length, 'The document is empty.');
    names.add(key);
    files[f.name] = bytes;
  }
  ensure(
    (files['license.txt'] || files['license.pdf']) && (files['receipt.txt'] || files['receipt.pdf']),
    'Delivery needs a license and receipt.',
  );
  const { styles, family } = quote.terms.scope;
  const woff = Object.keys(files).filter((n) => n.endsWith('.woff2'));
  ensure(
    faces.every((f) => files[f.file] && styles.includes(f.selection)) &&
      styles.every((s) => faces.some((f) => s === f.selection)) &&
      woff.every((n) => faces.some((f) => f.file === n)) &&
      new Set(faces.map((f) => f.file)).size === faces.length,
    'Every selected style or package needs a matching webfont.',
  );
  // Build CSS from validated fields. Never run or copy seller-supplied scripts or stylesheets.
  const css = faces.map((face) => {
    if (Array.isArray(face.weight)) ensure(face.weight[0] < face.weight[1], 'Invalid weight range.');
    return `@font-face {
  font-family: ${JSON.stringify(demo ? 'Instrument Serif' : family)};
  font-style: ${face.slant};
  font-weight: ${Array.isArray(face.weight) ? face.weight.join(' ') : face.weight};
  font-display: swap;
  src: url("./${face.file}") format("woff2");${face.unicodeRange ? '\n  unicode-range: ' + face.unicodeRange + ';' : ''}
}`;
  });
  files['fonts.css'] = Buffer.from(css.join('\n\n') + '\n');
  files['order.json'] = Buffer.from(pretty({ simulation: demo, quote, order, faces }));
  return { files, order };
}
