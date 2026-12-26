import { z } from 'zod';
import { domain, ensure, label, productLink } from './types.js';
import { type Files, saveKit, pretty } from './vault.js';

export const importDetails = z.strictObject({
  family: label,
  styles: z.array(label).min(1).max(30),
  licensee: label,
  domain,
  source: productLink,
  orderId: label,
  licenseId: label.optional(),
});
type Proof = z.output<typeof importDetails>;
export async function importProof(
  input: Proof,
  attachments: Files,
  checkout?: { id: string; record: object },
) {
  const info = importDetails.parse(input);
  const names = Object.keys(attachments);
  ensure(
    names.some((n) => /^license\.(txt|pdf)$/i.test(n)) &&
      names.some((n) => /^receipt\.(txt|pdf)$/i.test(n)),
    'Keep a receipt and license together. Supported formats are PDF and plain text.',
  );
  ensure(
    names.every((n) => /^(receipt|license)\.(txt|pdf)$|\.woff2$/i.test(n)),
    'Upload only the receipt, license and optional WOFF2 webfonts.',
  );
  ensure(
    !new URL(info.source).search && !new URL(info.source).hash,
    'Enter the public seller page without private order or download details.',
  );
  for (const [name, b] of Object.entries(attachments)) {
    if (/\.pdf$/i.test(name))
      ensure(b.subarray(0, 5).toString() === '%PDF-', 'The file does not appear to be a PDF.');
    if (/\.txt$/i.test(name))
      ensure(!b.includes(0) && b.toString().trim().length > 0, 'Expected a text file.');
  }
  const files = checkout
    ? { ...attachments, 'order.json': Buffer.from(pretty(checkout.record)) }
    : attachments;
  return saveKit(
    { ...info, kind: 'imported', license: 'Submitted records · unverified' },
    files,
    checkout?.id,
  );
}
