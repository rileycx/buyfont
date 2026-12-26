import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ensure } from '../types.js';
import { importProof } from '../import.js';
import { home, privateDir, readAttachment, readKit, safeName, type Files } from '../vault.js';
import { readReview, transition, type Review } from './ledger.js';

export async function inbox(review: Review) {
  ensure(
    review.channel.type === 'agent' && review.phase === 'reported' && review.order,
    'First record the confirmed order.',
  );
  const root = await privateDir(join(home(), 'inbox'));
  return privateDir(join(root, review.id));
}

// No model-chosen file paths. Only the order-specific inbox participates in this import.
export async function collectOrder(id: string, attachments?: Files) {
  const review = await readReview(id);
  if (review.phase === 'filed') return review;
  const folder = await inbox(review);
  const { order, quote } = review;
  ensure(order, 'First report the confirmed order.');
  const { family, styles, licensee, domain } = quote.terms.scope;
  const existing = await readKit(id).catch(() => undefined);
  if (existing) {
    ensure(
      existing.kind === 'imported' && existing.orderId === order.orderId,
      'Unexpected kit in order folder.',
    );
    return transition(id, ['reported'], 'filed', { kitId: id });
  }
  const files: Files = attachments ?? {};
  if (!attachments) {
    const names = (await readdir(folder)).filter((n) => n !== '.DS_Store');
    ensure(names.length <= 32, 'Provide no more than 32 files.');
    let size = 0;
    for (const name of names) {
      ensure(
        safeName(name) && /^(?:license|receipt)\.(?:pdf|txt)$|\.woff2$/i.test(name),
        'Use license.pdf or license.txt, receipt.pdf or receipt.txt and optional WOFF2 files in the order inbox.',
      );
      const file = join(folder, name);
      const st = await lstat(file);
      ensure(
        st.isFile() && st.nlink === 1 && (size += st.size) < 59_000_000,
        'Use regular files under 59 MB total.',
      );
      files[name] = await readAttachment(file);
    }
  }
  const source = new URL(quote.terms.productUrl);
  source.hash = '';
  source.search = '';
  await importProof(
    {
      family,
      styles,
      licensee,
      domain,
      source: source.href,
      orderId: order.orderId,
      licenseId: order.licenseId,
    },
    files,
    {
      id,
      record: {
        channel: 'agent',
        reviewId: id,
        order,
        quote,
        source: 'Buyer or agent supplied. Check original seller documents.',
      },
    },
  );
  return transition(id, ['reported'], 'filed', { kitId: id });
}
