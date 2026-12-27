import { domainToASCII } from 'node:url';
import { z } from 'zod';

export const label = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .refine((s) => !/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(s), 'Use a single line of text.');
export const publicLink = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    try {
      const url = new URL(value);
      if (/[\p{Cc}\p{Cf}\s\\]/u.test(value)) return false;
      return (
        url.protocol === 'https:' &&
        !url.username &&
        !url.password &&
        !url.port &&
        url.hostname.includes('.') &&
        !/^(?:[\d.]+|\[)/.test(url.hostname) &&
        !/\.(?:local|localhost|internal)$/i.test(url.hostname)
      );
    } catch {
      return false;
    }
  }, 'Use a public HTTPS link without credentials.');
export const productLink = publicLink.refine((value) => {
  try {
    const u = new URL(value);
    const path = decodeURIComponent(u.pathname);
    // Share is an open family. Only allow its literal public catalog pages.
    if (
      value === 'https://fontsource.org/fonts/share' ||
      value === 'https://fontsource.org/fonts/share/about#license'
    )
      return true;
    return (
      !/\/(?:checkouts?|cart|account|orders?|shared[-_]carts?|share|login|downloads?|invoice|receipt|access)(?:\/|$)/i.test(
        path,
      ) &&
      !/^\/buy\/\d+:\d+/.test(path) &&
      !Array.from(u.searchParams.keys()).some((k) =>
        /key|session|token|signature|secret|auth|email|password/i.test(k),
      ) &&
      !/(?:token|key|signature|secret|password)=/i.test(u.hash)
    );
  } catch {
    return false;
  }
}, 'Use a public product or terms link without private order, cart or download details.');
export const domain = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) => s.replace(/^https?:\/\//, '').replace(/\/$/, ''))
  .transform((s) => (/[:/?#@%\s\\]/u.test(s) ? '' : domainToASCII(s)))
  .pipe(
    z
      .string()
      .max(253)
      .regex(
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/,
        'Use one website domain, without a path.',
      ),
  );
const count = z.number().int().positive().max(1e12);
const roles = z.enum(['client', 'self']);
export const details = z.strictObject({
  licensee: label
    .optional()
    .describe('Legal name of the person or company that will hold the license.'),
  domain: domain.optional(),
  monthlyPageviews: count.optional(),
  monthlyVisitors: count
    .optional()
    .describe('Monthly unique visitors. Never derive this from pageviews.'),
  employees: count
    .optional()
    .describe('Total staff of the licensee including affiliates, parents and subsidiaries.'),
  companyEmployees: z
    .number()
    .int()
    .min(0)
    .max(1e12)
    .optional()
    .describe(
      'Headcount of the single licensed organization, as defined by the seller. Never infer it from a saved group headcount.',
    ),
  monthlyViews: count
    .optional()
    .describe(
      'Seller-defined monthly views for a bundled license. Do not infer from visitors or pageviews.',
    ),
  desktopComputers: z
    .number()
    .int()
    .min(0)
    .max(1e12)
    .optional()
    .describe(
      'Computers on which the buyer will install desktop fonts, for a required bundle. Use zero only if confirmed.',
    ),
  enterprise: z
    .boolean()
    .optional()
    .describe(
      'For Dinamo, publicly traded or above EUR 100M revenue last full calendar year, including the group.',
    ),
  role: roles.optional().describe('Is the purchaser the licensee or working for a client?'),
});
export const projectName = z
  .string()
  .regex(
    /^[a-zA-Z0-9_-]{1,40}$/,
    'Use up to 40 letters, digits, dashes or underscores for this project.',
  );
const licenseClass = z.enum(['personal', 'commercial']);
const quantity = z.number().int().min(0).max(1e12);
const tier = z.strictObject({
  name: label,
  url: productLink,
  licenseClass: licenseClass.optional(),
  webModule: label.optional(),
  termsUrl: productLink.optional(),
  billing: z.enum(['recurring', 'quote']).optional(),
  note: label.optional(),
  range: z
    .strictObject({
      metric: z.enum([
        'monthlyPageviews',
        'monthlyViews',
        'monthlyVisitors',
        'employees',
        'companyEmployees',
      ]),
      min: quantity,
      max: quantity.optional(),
    })
    .optional(),
});
export const webTiersSchema = z
  .strictObject({
    checkedOn: z.iso.date(),
    source: productLink,
    options: z.array(tier).min(1).max(100),
  })
  .superRefine(({ options }, ctx) => {
    const metrics = new Map<string, string>();
    const classified = options[0]?.licenseClass !== undefined;
    for (const [index, option] of options.entries()) {
      const key = option.licenseClass ?? '';
      const m = option.range?.metric ?? '';
      const range = option.range;
      if (
        classified !== (option.licenseClass !== undefined) ||
        (metrics.has(key) && metrics.get(key) !== m) ||
        (range && range.max !== undefined && range.min > range.max)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['options', index],
          message:
            'List consistent usage classes, one metric per class and inclusive ascending ranges.',
        });
      }
      metrics.set(key, m);
    }
  });
export type WebTiers = z.output<typeof webTiersSchema>;
export const purchaseSchema = details.extend({
  licenseClass: licenseClass
    .optional()
    .describe(
      'Only for a seller that distinguishes personal from commercial web licenses. Never infer personal eligibility.',
    ),
  font: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .regex(/^[^\p{Cc}]+$/u)
    .describe('Family, exact product name, search result ID or public HTTPS font page.'),
  styles: z
    .array(label)
    .min(1)
    .max(30)
    .optional()
    .describe('Exact style names. Open fonts also accept 400, 700 italic, etc.'),
  subsets: z
    .array(z.string().regex(/^[a-z0-9-]{1,40}$/))
    .min(1)
    .max(12)
    .optional(),
  use: z.enum(['web', 'web-app', 'app', 'desktop', 'other']).default('web'),
  swissPlan: z
    .enum(['personal', 'company', 'group'])
    .optional()
    .describe('Swiss Typefaces only. Confirm the legal owner’s plan. A group needs a custom quote.'),
  sharingExtension: z
    .boolean()
    .optional()
    .describe(
      'Swiss Typefaces Company plan only. Confirm whether to include the Sharing Extension for outside contractors.',
    ),
  licenseTerm: label
    .optional()
    .describe(
      'Exact seller duration from the offered choices. Never assume annual or perpetual rights.',
    ),
  profile: projectName
    .optional()
    .describe('Optional saved project name on this computer. Explicit facts override saved ones.'),
  sellerUrl: productLink.optional().describe('Public product page, never a private checkout link.'),
  newLicense: z
    .boolean()
    .optional()
    .describe(
      'Only if the buyer explicitly needs another license after reviewing a matching prior purchase. Never overrides a pending payment or approval.',
    ),
  prepareCart: z
    .boolean()
    .default(false)
    .describe(
      'With buyer permission, prepare the seller cart or quote. May share the required license details. For connected sellers only, the host may then prompt the buyer to approve one payment.',
    ),
});
export type Request = z.input<typeof purchaseSchema>;
export type Purchase = z.output<typeof purchaseSchema>;
export type Details = z.output<typeof details>;
export interface Font {
  id: string;
  publisher?: string;
  family: string;
  seller: string;
  url: string;
  source: 'open' | 'dinamo' | 'shop' | 'foundry' | 'direct' | 'demo' | 'web';
  termsUrl?: string;
  license?: string;
  metric?: 'employees' | 'companyEmployees' | 'monthlyPageviews' | 'monthlyVisitors' | 'monthlyViews';
  durationChoices?: string[];
  webTiers?: WebTiers;
  hasDesktopTier?: boolean;
  publishedStyles?: string[];
  aliases?: string[];
  /** Search suggestions only. Never resolve a different edition as an exact match. */
  relatedNames?: string[];
  parent?: string;
  productPages?: string[];
  notes?: string[];
  webOffer?: boolean;
  warnings?: string[];
}
export interface Money {
  amount: number;
  currency: string;
}
export type FieldName =
  | keyof Details
  | 'styles'
  | 'subsets'
  | 'use'
  | 'licenseTerm'
  | 'monthlyViews'
  | 'desktopComputers'
  | 'licenseClass'
  | 'swissPlan'
  | 'companyEmployees'
  | 'sharingExtension';
export interface Question {
  field: FieldName;
  prompt: string;
  choices?: string[];
}
export interface Offer {
  subtotal?: Money;
  displaySubtotal?: string;
  tax: 'at_checkout';
  coverage: string;
  lines: string[];
  checkedAt: string;
  shop?: {
    domain: string;
    variantId: string;
    /** Unsigned, unsubmitted Shop MCP create_checkout arguments for a US storefront. */
    createCheckout: {
      shop: string;
      checkout: {
        line_items: [{ item: { id: string }; quantity: 1 }];
        context: { address_country: 'US'; currency: 'USD'; reviewer: 'human' };
      };
      meta: { 'idempotency-key': string };
    };
  };
}
export interface Kit {
  id: string;
  kind: 'open' | 'direct' | 'imported' | 'demo';
  family: string;
  styles: string[];
  license: string;
  source: string;
  createdAt: string;
  files: { name: string; sha256: string }[];
  location: string;
  licensee?: string;
  domain?: string;
  orderId?: string;
  licenseId?: string;
}
export interface Plan {
  status:
    | 'choose_font'
    | 'needs_info'
    | 'manual_review'
    | 'ready_to_prepare'
    | 'checkout_ready'
    | 'existing_license'
    | 'open_license'
    | 'delivered'
    | 'awaiting_approval';
  message: string;
  request: Purchase;
  font?: Font;
  candidates?: Font[];
  questions?: Question[];
  options?: {
    styles: string[];
    subsets?: string[];
    weightRange?: [number, number];
    families?: { id: string; family: string }[];
  };
  notes?: string[];
  offer?: Offer;
  /** Published, provisional web terms. Never a verified quote. */
  webTier?: WebTiers['options'][number];
  /** Checked on the product page. This is neither a prepared cart nor a final quote. */
  selection?: {
    lines: string[];
    displaySubtotal?: string;
    tier?: string;
    coverage?: string;
    checkedAt: string;
  };
  inquiry?: import('./inquiry.js').Inquiry;
  actionUrl?: string;
  existingKitId?: string;
  kit?: Kit;
  previous?: Pick<Kit, 'kind' | 'styles' | 'orderId' | 'createdAt'>[];
  reviewId?: string;
  reviewUrl?: string;
  fallback?: { query: string; url: string };
}
export class BuyfontError extends Error {}
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new BuyfontError(message);
}
export function friendly(e: unknown) {
  if (e instanceof BuyfontError) return e.message;
  if (e instanceof z.ZodError)
    return e.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || 'Input'} — ${i.message}`)
      .join(' ');
  return 'Could not complete the request. Check your connection and seller details.';
}
export const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_-]+/gu, ' ')
    .trim();
export const same = (a: string, b: string) => normalize(a) === normalize(b);
export function formatMoney(m: Money) {
  const f = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: m.currency,
    currencyDisplay: 'code',
  });
  return f.format(m.amount / 10 ** (f.resolvedOptions().maximumFractionDigits ?? 2));
}
export const today = () => new Date().toISOString();
