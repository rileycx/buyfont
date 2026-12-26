import { useState, useEffect } from 'preact/hooks';
import type { ReviewView, Phase } from '../src/checkout/ledger.js';
import { Documents, readDocuments } from './documents.js';
import {
  api,
  Button,
  currency,
  Download,
  ErrorBox,
  errorMessage,
  External,
  Facts,
  Icon,
  Wait,
} from './common.js';

const state: Record<Phase, [string, string]> = {
  pending: ['Review your order', 'Check the rights and total before approving.'],
  approved: [
    'Approved for your agent',
    'Your agent will check the terms again before paying. You can withdraw approval until the agent claims it.',
  ],
  claimed: [
    'Approval used',
    'Your agent has permission to complete this checkout once. Wait for the seller’s confirmation.',
  ],
  declined: ['Order declined', 'Buyfont will not place this order.'],
  changed: ['The terms changed', 'No payment was submitted. Request a new quote from the seller.'],
  expired: ['Approval expired', 'Get a fresh quote before proceeding.'],
  processing: ['Checking your order', 'Do not pay again. Use the status check below.'],
  unknown: [
    'Awaiting confirmation',
    'The seller may have charged you. Check the original order or contact the seller before placing another order.',
  ],
  issued: [
    'Your license is ready',
    'The seller supplied a receipt, license and web files. Keep the full kit private.',
  ],
  unpaid: [
    'No order confirmed',
    'You confirmed with the seller that this attempt did not create an order or charge. Any new purchase requires a fresh review.',
  ],
  filed: [
    'Documents saved',
    'The original documents are in your library. Review them to confirm the seller granted the intended rights.',
  ],
  reported: [
    'Order recorded',
    'Your agent reported an order. Collect the seller’s original license, receipt and web files.',
  ],
  simulated: [
    'Demo complete',
    'No money moved. The sample kit includes Instrument Serif and its open font license.',
  ],
};
export function ReviewPage({ id }: { id: string }) {
  const [review, set] = useState<ReviewView>();
  const [busy, setBusy] = useState(false);
  const [choice, pick] = useState<{ id: string; label: string }>();
  const paymentChoice =
    choice?.id === id && review?.paymentChoices?.includes(choice.label) ? choice.label : undefined;
  const [error, setError] = useState('');
  const [time, setTime] = useState(Date.now());
  useEffect(() => {
    if (!review || Date.parse(review.deadline) <= time) return;
    const timer = setTimeout(() => setTime(Date.now()), Date.parse(review.deadline) - time + 100);
    return () => clearTimeout(timer);
  }, [review, time]);
  async function finish(action: 'collect' | 'unpaid', data: FormData) {
    setBusy(true);
    setError('');
    try {
      const body =
        action === 'collect'
          ? { id, attachments: await readDocuments(data) }
          : { id, confirmation: data.get('confirmation') };
      set(await api<ReviewView>(action, body));
      window.scrollTo(0, 0);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function refresh(action: 'review' | 'decision' | 'status', approved?: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      set(
        await api<ReviewView>(action, {
          id,
          approved,
          paymentChoice: approved ? paymentChoice : undefined,
        }),
      );
      if (action === 'decision') window.scrollTo(0, 0);
    } catch (e) {
      setError(errorMessage(e));
      if (action === 'decision') {
        try {
          set(await api<ReviewView>('review', { id }));
        } catch {
          set(undefined);
          setError(
            'Unable to confirm the outcome. Check purchase status before attempting any payment.',
          );
        }
      }
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh('review');
  }, [id]);
  useEffect(() => {
    if (!review || !['approved', 'pending'].includes(review.phase)) return;
    const remaining = Date.parse(review.deadline) - Date.now();
    const timer = setTimeout(() => void refresh('review'), Math.max(1, remaining + 100));
    return () => clearTimeout(timer);
  }, [review, busy]);
  useEffect(() => {
    if (
      !review ||
      busy ||
      review.channel === 'demo' ||
      !['pending', 'approved', 'claimed', 'reported', 'processing', 'unknown'].includes(review.phase)
    )
      return;
    // Follow local changes only. An automatic status update must never submit an order
    // or trigger a network call to the seller. Skip hidden tabs and pending form edits.
    let current = true;
    let running = false;
    const follow = async () => {
      if (document.hidden || running) return;
      running = true;
      try {
        const next = await api<ReviewView>('review', { id });
        if (current && next.phase !== review.phase) {
          set(next);
          setError('');
        }
      } catch {
        // The buyer can still request an explicit status check if the process stops.
      } finally {
        running = false;
      }
    };
    const interval = setInterval(follow, ['pending', 'unknown'].includes(review.phase) ? 5000 : 2000);
    document.addEventListener('visibilitychange', follow);
    return () => {
      current = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', follow);
    };
  }, [id, review, busy]);
  if (!review)
    return error ? (
      <div class="narrow">
        <ErrorBox message={error} />
      </div>
    ) : (
      <Wait text="Opening your review…" />
    );
  const { phase, quote, channel, order, kit } = review;
  const t = quote.terms,
    s = t.scope;
  const demo = channel === 'demo';
  const [heading, description] = state[phase];
  const date = new Date(review.deadline);
  const amount = currency(t.total);
  return (
    <article class="review">
      <div class="review-intro">
        <p class="eyebrow">
          {demo
            ? 'Simulation · no charge'
            : channel === 'agent'
              ? 'Checkout reported by your agent'
              : 'Connected seller'}
        </p>
        <h1>{heading}</h1>
        {phase === 'pending' ? (
          <p class="top-total">
            <strong>{amount}</strong> for {s.licensee}
          </p>
        ) : null}
        <p class="sub" role="status">
          {description}
        </p>
      </div>
      <div class="review-grid">
        <div class="rights">
          <div class="review-header">
            <div>
              <h2>{s.family}</h2>
              <p>{t.seller}</p>
            </div>
            {demo ? (
              <span class="flag">Demo</span>
            ) : (
              <External url={t.productUrl}>{new URL(t.productUrl).hostname}</External>
            )}
          </div>
          <Facts
            items={[
              ['License owner', <strong>{s.licensee}</strong>],
              ['Website', s.domain],
              ['Styles', s.styles.join(', ')],
              ['Monthly visitors', s.monthlyVisitors?.toLocaleString()],
              ['Monthly pageviews', s.monthlyPageviews?.toLocaleString()],
              ['Monthly views', s.monthlyViews?.toLocaleString()],
              ['Desktop computers', s.desktopComputers?.toLocaleString()],
              ['Company size', s.employees?.toLocaleString()],
              ['Web license', t.coverage],
              ['Term', t.duration],
              ['Renewal', t.renewal],
              ['Agreement', <External url={t.termsUrl}>Read terms · {t.termsVersion}</External>],

              ['Order reference', order?.orderId],
              ['License reference', order?.licenseId],
            ]}
          />
        </div>
        <div class="review-card">
          <div class="amount">
            <span>{demo ? 'Simulated total' : 'Total including tax'}</span>
            <strong>{amount}</strong>
          </div>
          <Facts
            items={[
              ['Included tax', currency({ ...t.total, amount: t.tax })],
              ['Payment', review.paymentChoices ? undefined : t.paymentLabel],
            ]}
          />
          {phase === 'pending' && review.paymentChoices ? (
            <fieldset class="payment-options" disabled={busy}>
              <legend>Choose a payment method</legend>
              <div class="radio">
                {review.paymentChoices.map((label) => (
                  <label key={label}>
                    <input
                      type="radio"
                      name="payment"
                      value={label}
                      checked={paymentChoice === label}
                      onChange={() => pick({ id, label })}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          {review.previous?.length ? (
            <div class="notice">
              <strong>Check your existing license first</strong>
              <p>
                This owner and website already have records for {s.family}. Check their styles, term and
                limits before paying again.
              </p>
              {review.previous.map((record, i) => (
                <p key={i}>
                  {record.orderId} · {record.styles.join(', ')} ·{' '}
                  {record.kind === 'imported' ? 'Imported' : 'Seller issued'}
                </p>
              ))}
            </div>
          ) : null}
          {t.summary ? <p class="summary">{t.summary}</p> : null}
          {t.notices.map((notice, i) => (
            <p class="notice" key={i}>
              {notice}
            </p>
          ))}
          {phase === 'pending' ? (
            <>
              {demo ? null : (
                <p class="consent">{`By approving you agree to the linked terms on behalf of ${s.licensee} and authorize ${channel === 'agent' ? 'your agent' : 'Buyfont'} to place this order once, subject to the renewal terms shown above.`}</p>
              )}
              <div class="actions">
                <Button
                  primary
                  loading={busy}
                  disabled={!!review.paymentChoices && !paymentChoice}
                  onClick={() => void refresh('decision', true)}
                >
                  <Icon name={demo ? 'check' : 'lock-closed'} />
                  {demo ? 'Approve simulation' : 'Approve ' + amount}
                </Button>
                <Button disabled={busy} onClick={() => void refresh('decision', false)}>
                  Decline
                </Button>
              </div>
              <p class="hint">Review expires at {date.toLocaleTimeString()} local time.</p>
            </>
          ) : null}
          {['approved', 'claimed', 'processing', 'unknown'].includes(phase) ? (
            <div class="actions">
              <Button loading={busy} onClick={() => void refresh('status')}>
                <Icon name="arrow-path" />
                Check status
              </Button>
              {phase === 'approved' && channel === 'agent' ? (
                <Button disabled={busy} onClick={() => void refresh('decision', false)}>
                  Withdraw approval
                </Button>
              ) : null}
            </div>
          ) : null}
          {phase === 'reported' ? (
            <form
              class="form"
              onSubmit={(e) => {
                e.preventDefault();
                void finish('collect', new FormData(e.currentTarget));
              }}
            >
              <h3>File the original documents</h3>
              <Documents />
              <Button type="submit" loading={busy}>
                Save to library
              </Button>
            </form>
          ) : null}
          {['unknown', 'claimed'].includes(phase) && time > Date.parse(review.deadline) ? (
            <details class="unpaid">
              <summary>Seller confirmed no charge?</summary>
              <form
                class="form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void finish('unpaid', new FormData(e.currentTarget));
                }}
              >
                <p>
                  Only close this attempt if the seller confirmed that no order exists and no charge was
                  made. This removes the block on a new order.
                </p>
                <div class="field">
                  <label for="confirmation">Type NO CHARGE to confirm</label>
                  <input
                    id="confirmation"
                    name="confirmation"
                    type="text"
                    autoComplete="off"
                    required
                    pattern="NO CHARGE"
                  />
                </div>
                <Button type="submit" loading={busy}>
                  Close unpaid attempt
                </Button>
              </form>
            </details>
          ) : null}
          {kit ? <Download id={kit.id} /> : null}
          <ErrorBox message={error} />
        </div>
      </div>
    </article>
  );
}
