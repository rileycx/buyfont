import { formatMoney } from '../types.js';
import type { ReviewView } from './ledger.js';

// No payment credential or reusable secret is requested from the host. This is a
// decision about one immutable quote. The seller or payment service holds the instrument.
export function consentPrompt(review: ReviewView) {
  const { quote, channel, deadline, previous, paymentChoices } = review;
  const t = quote.terms;
  const s = t.scope;
  const demo = channel === 'demo';
  const total = formatMoney(t.total);
  const prompt = demo ? 'Simulation only · no charge' : 'Web license · one order';
  const details = [
    prompt,
    total + ' for ' + s.licensee,
    'Including tax of ' + formatMoney({ ...t.total, amount: t.tax }),
    '',
    'Seller · ' + t.seller,
    'Typeface · ' + s.family,
    'Styles · ' + s.styles.map((x) => JSON.stringify(x)).join(', '),
    'Site · ' + s.domain,
    s.employees !== undefined && 'Employees · ' + s.employees,
    s.companyEmployees !== undefined && 'Licensed company employees · ' + s.companyEmployees,
    s.monthlyPageviews !== undefined && 'Monthly pageviews · ' + s.monthlyPageviews,
    s.monthlyVisitors !== undefined && 'Monthly visitors · ' + s.monthlyVisitors,
    s.monthlyViews !== undefined && 'Monthly views · ' + s.monthlyViews,
    s.desktopComputers !== undefined && 'Desktop computers · ' + s.desktopComputers,
    'Web rights · ' + t.coverage,
    ...(t.webGrant
      ? [
          'Self-host original web files on ' + s.domain,
          'Starts · ' + (t.webGrant.validFrom ?? 'Issue date'),
          'Use expires · ' + (t.webGrant.expiresAt ?? 'Perpetual'),
          'Next renewal · ' + (t.webGrant.renewalAt ?? 'None'),
          ...Object.entries(t.webGrant.limits).map(
            ([k, v]) => 'Limit · ' + k + ' · ' + (v ?? 'Uncapped'),
          ),
        ]
      : []),
    'Term · ' + t.duration,
    'Renewal · ' + t.renewal,
    'Product · ' + t.productUrl,
    'Agreement · ' + t.termsVersion + ' · ' + t.termsUrl,
    !paymentChoices && 'Payment · ' + t.paymentLabel,
    'Expires · ' + deadline,
    ...(previous?.length
      ? [
          'Existing records for this owner and site. Check before buying again.',
          ...previous.map((p) => p.createdAt + ' · ' + p.styles.join(', ')),
        ]
      : []),
    ...(t.summary ? ['Seller summary', t.summary] : []),
    ...t.notices.map((n) => 'Disclosure · ' + n),
    '',
    demo
      ? 'Finish this simulation with an open sample?'
      : 'Approve one order for ' +
        s.licensee +
        ' at ' +
        total +
        ' including tax? Approval accepts the agreement and renewal terms above.',
  ];
  const options = paymentChoices ?? [t.paymentLabel];
  // The first value is deliberately non-authorizing. Accepting an invitation,
  // dismissing the question or returning an arbitrary string cannot select a payment.
  const choices = [
    'Decline',
    ...options.map((label) =>
      demo ? 'Finish simulation' : 'Approve ' + total + ' for ' + s.licensee + ' · ' + label,
    ),
  ];
  const params = {
    mode: 'form' as const,
    message: details
      .filter((x) => x !== false)
      .map((x) => String(x).replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' '))
      .join('\n'),
    requestedSchema: {
      type: 'object' as const,
      properties: {
        decision: {
          type: 'string' as const,
          title: demo ? 'Simulation' : 'Order decision',
          enum: choices,
        },
      },
      required: ['decision'],
    },
  };
  const interpret = (answer: { action: string; content?: unknown }) => {
    if (answer.action === 'decline' || answer.action === 'cancel') return { approved: false };
    if (
      answer.action !== 'accept' ||
      !answer.content ||
      typeof answer.content !== 'object' ||
      Object.keys(answer.content).length !== 1 ||
      !('decision' in answer.content)
    )
      return;
    const value = answer.content.decision;
    const index = typeof value === 'string' ? choices.indexOf(value) : -1;
    if (index === 0) return { approved: false };
    if (index > 0) return { approved: true, choice: paymentChoices?.[index - 1] };
  };
  return { params, interpret };
}
