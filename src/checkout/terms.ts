import { z } from 'zod';
import { label, domain, productLink, ensure, type Purchase } from '../types.js';
import { digest } from '../vault.js';

export const money = z.strictObject({
  amount: z
    .number()
    .int()
    .min(1)
    .max(1e11)
    .describe('Final tax-inclusive amount in currency minor units. For USD 49.00 enter 4900.'),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .refine((c) => Intl.supportedValuesOf('currency').includes(c), 'Use an ISO currency code.'),
});
const line = z
  .string()
  .trim()
  .min(1)
  .max(1600)
  .refine((s) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u202a-\u202e\u2066-\u2069]/.test(s));
const ref = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
export const paymentLabel = label
  .max(80)
  .refine(
    (s) =>
      (s.normalize('NFKC').match(/\p{Nd}/gu)?.length ?? 0) <= 4 &&
      !/(?:sk_|pm_|tok_|https?:|[a-z0-9_-]{28,})/i.test(s) &&
      !/\p{Cf}/u.test(s),
    'Use a payment label only, such as Visa ending 1234.',
  );
export const scopeSchema = z.strictObject({
  family: label,
  styles: z.array(label).min(1).max(30),
  licensee: label,
  domain,
  use: z.literal('web'),
  monthlyPageviews: z.number().int().positive().max(1e12).optional(),
  monthlyVisitors: z.number().int().positive().max(1e12).optional(),
  monthlyViews: z.number().int().positive().max(1e12).optional(),
  desktopComputers: z.number().int().min(0).max(1e12).optional(),
  employees: z.number().int().positive().max(1e12).optional(),
});
export type Scope = z.output<typeof scopeSchema>;
export const termsSchema = z.strictObject({
  scope: scopeSchema,
  seller: label,
  productUrl: productLink.describe('Canonical public product page. Never a private checkout link.'),
  termsUrl: productLink.describe('Public link to the actual web EULA, not an FAQ.'),
  termsVersion: label.describe('Version, date or stable revision of the terms shown.'),
  coverage: line.describe('Exact limitations, web rights, hosting and usage tier from the seller.'),
  duration: label.describe('License term. For example, one year from purchase.'),
  renewal: label.describe('State manual renewal, none or exact recurring charges and interval.'),
  total: money,
  tax: z
    .number()
    .int()
    .min(0)
    .max(1e11)
    .describe('Included tax in the same minor units. Use zero only if confirmed.'),
  paymentLabel,
  summary: line
    .optional()
    .describe('Verbatim final seller checkout summary if provided. No payment credentials.'),
  notices: z.array(line).max(20).default([]).describe('All seller disclosures and conditions.'),
  final: z.literal(true).describe('Seller has calculated final tax and fees, and can take payment.'),
  ownerConfirmed: z
    .literal(true)
    .describe('Seller checkout assigns this licensee. Billing contact alone is insufficient.'),
});
export type Terms = z.output<typeof termsSchema>;
// The host keeps its payment instruments. A pending assisted review may present
// only distinct, masked labels that all have the same seller-confirmed total.
export const reviewTermsSchema = termsSchema
  .extend({
    paymentLabel: paymentLabel
      .optional()
      .describe('One already chosen payment label. Omit it when offering paymentChoices.'),
    paymentChoices: z
      .array(paymentLabel)
      .min(1)
      .max(10)
      .optional()
      .describe(
        'Offer these distinct masked labels with no default. All must have the same final terms. Omit paymentLabel.',
      ),
  })
  .refine(
    (t) => (t.paymentLabel === undefined) !== (t.paymentChoices === undefined),
    'Provide either a selected label or a choice of masked labels.',
  );
export const quoteSchema = z.strictObject({
  id: ref,
  expiresAt: z.iso.datetime(),
  terms: termsSchema,
});
export type Quote = z.output<typeof quoteSchema>;
export const orderSchema = z.strictObject({
  orderId: label,
  licenseId: label.optional(),
  total: money,
});
export type Order = z.output<typeof orderSchema>;
export function scopeOf(r: Purchase, family: string): Scope {
  return scopeSchema.parse({
    family,
    styles: r.styles,
    licensee: r.licensee,
    domain: r.domain,
    use: r.use,
    ...(r.monthlyVisitors ? { monthlyVisitors: r.monthlyVisitors } : {}),
    ...(r.monthlyPageviews ? { monthlyPageviews: r.monthlyPageviews } : {}),
    ...(r.employees ? { employees: r.employees } : {}),
  });
}
export function verifiedTerms(raw: unknown): Terms {
  const terms = termsSchema.parse(raw);
  ensure(terms.tax <= terms.total.amount, 'Tax cannot exceed the final amount.');
  ensure(
    new Set(terms.scope.styles.map((s) => s.toLowerCase())).size === terms.scope.styles.length,
    'Remove duplicate styles.',
  );
  return terms;
}
export const fingerprint = (t: Terms) => digest(JSON.stringify(verifiedTerms(t)));
