import { prepareDelivery } from './bundle.js';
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
  ensure(
    !new URL(info.source).search && !new URL(info.source).hash,
    'Enter the public seller page without private order or download details.',
  );
  const files = await prepareDelivery(attachments);
  for (const [name, b] of Object.entries(files)) {
    if (/\.pdf$/i.test(name))
      ensure(b.subarray(0, 5).toString() === '%PDF-', 'The file does not appear to be a PDF.');
    if (/\.txt$/i.test(name))
      ensure(!b.includes(0) && b.toString().trim().length > 0, 'Expected a text file.');
  }
  if (checkout) files['order.json'] = Buffer.from(pretty(checkout.record));
  return saveKit(
    { ...info, kind: 'imported', license: 'Submitted records · unverified' },
    files,
    checkout?.id,
  );
}
