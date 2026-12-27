/** Durable, single-host seller records. Keep the whole directory private and backed up. */
import { isDeepStrictEqual } from 'node:util';
import { lstat, mkdir, open } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { type Quote, quoteSchema, verifiedTerms } from './checkout/terms.js';
import { type Delivery, unpackDelivery } from './checkout/delivery.js';
import { ensure } from './types.js';

export const attentionSchema = z.strictObject({
  status: z.literal('attention'),
  reason: z.enum(['authentication_required', 'payment_failed', 'seller_review']),
});
export type Attention = z.output<typeof attentionSchema>;
export type MerchantResult = Delivery | { status: 'processing' } | Attention;
export interface Ticket {
  account: string;
  quote: Quote;
  reference: string;
  binding: string;
}
export interface OrderBook {
  offer(ticket: Ticket): void;
  lookup(account: string, id: string): Ticket | null;
  reserve(account: string, quote: Quote, key: string): Ticket | null;
  pending(reference: string): Ticket | null;
  status(account: string, id: string): MerchantResult | null;
  attention(reference: string, reason: Attention['reason']): void;
  issue(reference: string, delivery: Delivery): Delivery;
  close(): void;
}

const opaque = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[\x21-\x7e]+$/);
function validate(input: Quote) {
  const quote = quoteSchema.parse(input);
  const terms = verifiedTerms(quote.terms);
  for (const date of [quote.expiresAt, terms.webGrant?.expiresAt, terms.webGrant?.renewalAt]) {
    if (date) ensure(Date.parse(date) > Date.now(), 'Offer expired.');
  }
  return quote;
}
export async function openOrderBook(directory: string): Promise<OrderBook> {
  const { DatabaseSync } = await import('node:sqlite');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const dir = await lstat(directory);
  ensure(
    dir.isDirectory() && (process.platform === 'win32' || !(dir.mode & 0o077)),
    'Use a private seller directory.',
  );
  const file = join(directory, 'seller.sqlite');
  try {
    const f = await open(file, 'wx', 0o600);
    await f.close();
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
  }
  const stat = await lstat(file);
  ensure(
    stat.isFile() && stat.nlink === 1 && (process.platform === 'win32' || !(stat.mode & 0o077)),
    'Use a private seller database.',
  );
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, account TEXT NOT NULL, quote TEXT NOT NULL, ref TEXT UNIQUE NOT NULL,
      binding TEXT NOT NULL, reserved_at TEXT, result TEXT
    );`);
  type Row = Record<string, unknown>;
  function ticket(row: Row): Ticket {
    return {
      account: String(row.account),
      quote: quoteSchema.parse(JSON.parse(String(row.quote))),
      reference: String(row.ref),
      binding: String(row.binding),
    };
  }
  function result(row: Row): MerchantResult | null {
    if (!row.reserved_at) return null;
    if (!row.result) return { status: 'processing' };
    const value = JSON.parse(String(row.result));
    if (value.status === 'attention') return attentionSchema.parse(value);
    unpackDelivery(ticket(row).quote, value);
    return value;
  }
  function atomic<T>(fn: () => T) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      db.exec('COMMIT');
      return value;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const get = (account: string, id: string) =>
    db.prepare('SELECT * FROM orders WHERE account=? AND id=?').get(account, id);
  const byRef = (ref: string) =>
    db.prepare('SELECT * FROM orders WHERE ref=? AND reserved_at IS NOT NULL').get(ref);
  return {
    offer({ account, quote, reference, binding }) {
      const q = validate(quote);
      db.prepare('INSERT INTO orders(id,account,quote,ref,binding) VALUES(?,?,?,?,?)').run(
        q.id,
        opaque.parse(account),
        JSON.stringify(q),
        opaque.parse(reference),
        opaque.parse(binding),
      );
    },
    lookup(account, id) {
      const row = get(account, id);
      return row ? ticket(row) : null;
    },
    // Only the process that wins this transaction may submit to the processor.
    // A crash after reservation is an unresolved order, never a license to retry.
    reserve(account, quote, key) {
      return atomic(() => {
        ensure(key === 'buyfont-' + quote.id, 'Check the idempotency key.');
        const row = get(account, quote.id);
        ensure(row, 'Unknown order.');
        const original = ticket(row);
        ensure(isDeepStrictEqual(original.quote, quote), 'Order terms changed.');
        if (row.reserved_at) return null;
        validate(original.quote);
        db.prepare('UPDATE orders SET reserved_at=? WHERE id=?').run(
          new Date().toISOString(),
          quote.id,
        );
        return original;
      });
    },
    pending(reference) {
      const row = byRef(reference);
      return row && result(row)?.status !== 'issued' ? ticket(row) : null;
    },
    status(account, id) {
      const row = get(account, id);
      return row ? result(row) : null;
    },
    attention(reference, reason) {
      const value = attentionSchema.parse({ status: 'attention', reason });
      db.prepare(
        'UPDATE orders SET result=? WHERE ref=? AND reserved_at IS NOT NULL AND result IS NULL',
      ).run(JSON.stringify(value), reference);
    },
    issue(reference, delivery) {
      return atomic(() => {
        const row = byRef(reference);
        ensure(row, 'An approved order is required.');
        const previous = result(row);
        if (previous?.status === 'issued') return previous;
        unpackDelivery(ticket(row).quote, delivery);
        db.prepare('UPDATE orders SET result=? WHERE ref=?').run(JSON.stringify(delivery), reference);
        return delivery;
      });
    },
    close: () => db.close(),
  };
}
