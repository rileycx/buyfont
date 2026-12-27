import { join } from 'node:path';
import type { Attention } from '../book.js';
import type { DatabaseSync } from 'node:sqlite';
import { ensure, normalize, type Kit } from '../types.js';
import { home, privateDir, uid, isId, type priorOrders } from '../vault.js';
import {
  type Order,
  type Quote,
  type Terms,
  fingerprint,
  orderSchema,
  verifiedTerms,
  reviewTermsSchema,
} from './terms.js';

export type Channel =
  | { type: 'agent'; paymentChoices?: string[] }
  | { type: 'demo' }
  | { type: 'direct'; store: string; origin: string; sku: string };
export type Phase =
  | 'pending'
  | 'declined'
  | 'expired'
  | 'changed'
  | 'approved'
  | 'claimed'
  | 'processing'
  | 'unknown'
  | 'reported'
  | 'filed'
  | 'issued'
  | 'simulated'
  | 'unpaid';
export interface Review {
  id: string;
  phase: Phase;
  createdAt: string;
  deadline: string;
  channel: Channel;
  quote: Quote;
  attention?: Attention['reason'];
  order?: Order;
  kitId?: string;
}
export type ReviewView = Omit<Review, 'channel'> & {
  channel: Channel['type'];
  paymentChoices?: string[];
  kit?: Kit;
  next: string;
  previous?: Awaited<ReturnType<typeof priorOrders>>;
};
async function withDB<T>(f: (db: DatabaseSync) => T) {
  const dir = await privateDir(home());
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(join(dir, 'purchases.sqlite'));
  try {
    db.exec(`PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS reviews(
        id TEXT PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL
      );`);
    return f(db);
  } finally {
    db.close();
  }
}
const pending = ['pending', 'approved'];
const uncertain = ['claimed', 'processing', 'unknown'];
function sameProject(
  x: Pick<Terms['scope'], 'family' | 'styles' | 'licensee' | 'domain'>,
  y: Terms['scope'],
) {
  const key = (v: string) => v.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
  return (
    x.domain === y.domain &&
    key(x.licensee) === key(y.licensee) &&
    normalize(x.family) === normalize(y.family) &&
    x.styles.some((s) => y.styles.some((t) => normalize(s) === normalize(t)))
  );
}
// Avoid even a fresh quote for a potentially paid order. newReview also checks
// inside its transaction, covering overlapping requests from different agents.
export async function checkOutstanding(
  scope: Pick<Terms['scope'], 'family' | 'styles' | 'licensee' | 'domain'>,
) {
  await withDB((db) => {
    const rows = db
      .prepare(
        `SELECT data FROM reviews WHERE json_extract(data, '$.phase') IN ('processing','unknown','claimed','reported')`,
      )
      .all();
    for (const row of rows) {
      const r = JSON.parse(String(row.data)) as Review;
      if (r.channel.type === 'demo' || !sameProject(scope, r.quote.terms.scope)) continue;
      ensure(
        false,
        'An earlier order is still unresolved. Check purchase status for ' +
          r.id +
          ' before continuing.',
      );
    }
  });
}
export async function newReview(quote: Quote, channel: Channel): Promise<Review> {
  const terms = verifiedTerms(quote.terms);
  const now = Date.now();
  const grant = terms.webGrant;
  const deadline = Math.min(
    now + 15 * 60_000,
    Date.parse(quote.expiresAt),
    ...[grant?.expiresAt, grant?.renewalAt].flatMap((v) => (v ? [Date.parse(v)] : [])),
  );
  ensure(deadline > now, 'The quote expired. Request a new one.');
  const review: Review = {
    id: uid(),
    phase: 'pending',
    channel,
    quote: { ...quote, terms },
    createdAt: new Date(now).toISOString(),
    deadline: new Date(deadline).toISOString(),
  };
  return withDB((db) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      // Serialize decisions for the same license across processes and payment channels.
      // An expired approval does not imply that a submitted payment failed.
      if (channel.type !== 'demo') {
        const rows = db
          .prepare(
            `SELECT data FROM reviews WHERE
          json_extract(data, '$.deadline') > ? OR json_extract(data, '$.phase') IN ('processing','unknown','claimed','reported')`,
          )
          .all(review.createdAt);
        for (const row of rows) {
          const active = JSON.parse(String(row.data)) as Review;
          if (active.channel.type === 'demo' || !sameProject(active.quote.terms.scope, terms.scope))
            continue;
          const reference = ' Check purchase status for ' + active.id + ' before continuing.';
          ensure(
            !uncertain.includes(active.phase),
            'An earlier order is still unresolved.' + reference,
          );
          ensure(
            !['issued', 'reported', 'filed'].includes(active.phase),
            'There is already an order for this license.' + reference,
          );
          if (!pending.includes(active.phase)) continue;
          if (
            JSON.stringify(active.channel) === JSON.stringify(channel) &&
            fingerprint(active.quote.terms) === fingerprint(terms)
          ) {
            ensure(active.phase === 'pending', 'This checkout was already approved.' + reference);
            db.exec('COMMIT');
            return active;
          }
          // A newer offer supersedes unused approval for the same project. A stale tab cannot pay.
          db.prepare('UPDATE reviews SET data=?,revision=revision+1 WHERE id=?').run(
            JSON.stringify({ ...active, phase: 'changed' }),
            active.id,
          );
        }
      }
      db.prepare('INSERT INTO reviews VALUES (?,0,?)').run(review.id, JSON.stringify(review));
      db.exec('COMMIT');
      return review;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  });
}
async function edit(id: string, change?: (r: Review) => void): Promise<Review> {
  ensure(isId(id), 'Invalid review ID.');
  return withDB((db) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const row = db.prepare('SELECT data,revision FROM reviews WHERE id=?').get(id);
      ensure(row, 'Review not found on this computer.');
      const review = JSON.parse(String(row.data)) as Review;
      if (['pending', 'approved'].includes(review.phase) && Date.now() >= Date.parse(review.deadline)) {
        review.phase = 'expired';
      } else change?.(review);
      if (JSON.stringify(review) !== row.data) {
        const changed = db
          .prepare('UPDATE reviews SET data=?,revision=revision+1 WHERE id=? AND revision=?')
          .run(JSON.stringify(review), id, Number(row.revision));
        ensure(changed.changes === 1, 'Checkout already changed. Read status.');
      }
      db.exec('COMMIT');
      return review;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  });
}
export const readReview = (id: string) => edit(id);
export async function transition(
  id: string,
  from: Phase[],
  phase: Phase,
  fields?: Pick<Review, 'order' | 'kitId' | 'attention'>,
) {
  return edit(id, (r) => {
    ensure(from.includes(r.phase), 'This review has already changed. Read the current status.');
    Object.assign(r, { phase, ...fields });
  });
}
export async function askAgentReview(raw: unknown) {
  const { paymentChoices, ...input } = reviewTermsSchema.parse(raw);
  if (paymentChoices)
    ensure(
      new Set(paymentChoices.map(normalize)).size === paymentChoices.length,
      'Use distinct payment labels the buyer can identify.',
    );
  const terms = verifiedTerms({
    ...input,
    paymentLabel: input.paymentLabel ?? 'Awaiting buyer selection',
  });
  return newReview(
    { terms, id: uid(), expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() },
    paymentChoices ? { type: 'agent', paymentChoices } : { type: 'agent' },
  );
}
export function approveAgent(id: string, choice?: string) {
  return edit(id, (r) => {
    ensure(
      r.phase === 'pending' && r.channel.type === 'agent',
      'This request is no longer awaiting approval.',
    );
    const choices = r.channel.paymentChoices;
    if (choices) {
      ensure(
        choice !== undefined && choices.includes(choice),
        'Choose one of the listed payment methods.',
      );
      r.quote.terms.paymentLabel = choice;
    } else ensure(choice === undefined, 'The payment method has changed. Request a new review.');
    r.phase = 'approved';
  });
}
export async function claimReview(id: string, latest: Terms) {
  const result = await edit(id, (r) => {
    ensure(
      r.channel.type === 'agent' &&
        r.phase === 'approved' &&
        (!r.channel.paymentChoices || r.channel.paymentChoices.includes(r.quote.terms.paymentLabel)),
      'No unused buyer approval for this checkout.',
    );
    r.phase = fingerprint(latest) === fingerprint(r.quote.terms) ? 'claimed' : 'changed';
  });
  ensure(
    result.phase === 'claimed',
    'Approval expired or terms changed. Do not pay. Request a new review.',
  );
  return {
    reviewId: id,
    status: 'claimed',
    deadline: result.deadline,
    terms: result.quote.terms,
    instruction:
      'Complete this exact checkout once before the deadline using the authorized seller or host payment tool. Stop on changes. Report the seller order ID. Never retry an uncertain payment.',
  };
}
export async function reportOrder(id: string, raw: Order) {
  const order = orderSchema.parse(raw);
  return edit(id, (r) => {
    ensure(
      r.channel.type === 'agent' && r.phase === 'claimed',
      'Only a claimed external checkout can be reported.',
    );
    const original = r.quote.terms.total;
    ensure(
      order.total.amount === original.amount && order.total.currency === original.currency,
      'Order total differs from the approved total. Reconcile with the seller.',
    );
    r.order = order;
    r.phase = 'reported';
  });
}

// The buyer may release an unresolved external attempt only after checking with the seller.
// Never expose this transition as an MCP action. It cannot authorize a new payment.
export async function confirmUnpaid(id: string, confirmation: string) {
  return edit(id, (r) => {
    ensure(
      ['claimed', 'unknown'].includes(r.phase) && Date.now() > Date.parse(r.deadline),
      'Recheck the order with the seller. Wait for the original approval to expire first.',
    );
    ensure(confirmation === 'NO CHARGE', 'Confirm that the seller found no order or charge.');
    r.phase = 'unpaid';
  });
}
export type RecentReview = Awaited<ReturnType<typeof recentReviews>>[number];
export async function recentReviews() {
  const list = await withDB((db) =>
    db
      .prepare(
        "SELECT data FROM reviews WHERE json_extract(data, '$.channel.type') <> 'demo' ORDER BY rowid DESC LIMIT 100",
      )
      .all(),
  );
  return list.map((row) => {
    const review = JSON.parse(String(row.data)) as Review;
    const {
      id,
      createdAt,
      quote: {
        terms: { scope, total, seller },
      },
      deadline,
      order,
    } = review;
    const phase =
      pending.includes(review.phase) && Date.now() >= Date.parse(deadline) ? 'expired' : review.phase;
    return { id, createdAt, scope, seller, total, phase, order };
  });
}
