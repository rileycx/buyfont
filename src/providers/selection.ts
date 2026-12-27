import type { Page } from 'playwright-core';
import { inShop } from './browser.js';
import {
  type Font,
  type Plan,
  type Purchase,
  type Question,
  ensure,
  label,
  same,
  today,
} from '../types.js';
import { ohno, generalType } from './pageviews.js';
import { pangram } from './pangram.js';
import { selectionProvider } from '../capabilities.js';

type Cut = { name: string; detail?: string; price?: string };
type Listing = { cuts: Cut[]; tier?: string; coverage?: string };
type Limit = { tier: string; computers: number; visitors: number };
const tiers: Limit[] = [
  { tier: 'Mini', computers: 3, visitors: 15000 },
  { tier: 'Small', computers: 8, visitors: 100000 },
  { tier: 'Medium', computers: 15, visitors: 500000 },
  { tier: 'Large', computers: 30, visitors: 1000000 },
  { tier: 'Extra Large', computers: 60, visitors: 2000000 },
];
export function djrTier(visitors: number, computers: number) {
  return tiers.find((t) => t.visitors >= visitors && t.computers >= computers);
}
const tierId = (t: Limit) => 'license-' + t.tier.toLowerCase().replace(' ', '-');
const changed = 'DJR’s standard tiers changed. Check the current limits with the seller.';
export function verifyTiers(rows: { id: string; text: string }[]) {
  // Ignore separate student, hardship and testing plans. Never assume eligibility.
  for (const [i, t] of tiers.entries()) {
    const row = rows[i];
    const visitors =
      t.visitors >= 1e6 ? t.visitors / 1e6 + ' million' : t.visitors.toLocaleString('en-US');
    const description = `${t.tier} For use not exceeding: ${t.computers} workstations for print/desktop use ${visitors} monthly unique web visitors `;
    ensure(
      row?.id === tierId(t) && row.text.replace(/\s+/g, ' ').trim().startsWith(description),
      changed,
    );
  }
}

async function djr(page: Page, font: Font, tier?: Limit): Promise<Listing> {
  const unexpected =
    'Could not verify this DJR product and its prices. Review it on the seller’s site.';
  ensure(/^https:\/\/djr\.com\/[a-z0-9-]+#buy$/.test(font.url), unexpected);
  await page.goto(font.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const rows = page.locator('form .package__header');
  await rows.first().waitFor({ state: 'visible' });
  const expected = new URL(font.url);
  ensure(
    new URL(page.url()).origin === expected.origin &&
      new URL(page.url()).pathname === expected.pathname,
    unexpected,
  );
  ensure(same((await page.title()).split('|')[0]!, font.family), unexpected);
  if (tier) {
    const labels = page.locator('label.license-tier');
    verifyTiers(
      await labels.evaluateAll((ls) =>
        ls.map((n) => ({ id: n.getAttribute('for') ?? '', text: (n as HTMLElement).innerText })),
      ),
    );
    const id = tierId(tier);
    const current = page.locator('.license-tier-option:checked');
    // This toggles only a local radio button. No form submission and no buyer data.
    if ((await current.getAttribute('id')) !== id) {
      await page
        .locator('label.license-tier[for="' + id + '"] p')
        .first()
        .click();
    }
    ensure((await current.getAttribute('id')) === id, changed);
    await rows
      .first()
      .locator('.price-block .tier')
      .filter({ hasText: new RegExp('^\\s*' + tier.tier + ' license\\s*$', 'i') })
      .waitFor({ state: 'visible' });
  }
  const parsed = await rows.evaluateAll((headers) =>
    headers.map((h) => {
      const [product, quantity, price, level] = [
        '.package-title',
        '.style-count',
        '.price-block .price',
        '.price-block .tier',
      ].map((s) => h.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim());
      const names = Array.from(
        h.parentElement!.querySelectorAll('li .buy-checkbox input[type="checkbox"]'),
        (box) =>
          box
            .closest('li')
            ?.querySelector('label[for="' + box.id + '"] .style-label')
            ?.textContent?.replace(/\s+/g, ' ')
            .trim(),
      );
      return { product, quantity, price, level, names };
    }),
  );
  const cuts: Cut[] = [];
  for (const row of parsed) {
    if (tier) ensure(same(row.level ?? '', tier.tier + ' license'), changed);
    if (!row.price || !/^\$[\d,]+(?:\.\d{1,2})?$/.test(row.price)) continue;
    if (row.product) {
      cuts.push({ name: row.product, detail: row.quantity, price: row.price });
    } else
      for (const title of row.names) {
        if (!title) continue;
        // DJR may list several optical sizes together as one style.
        const sizes = title.match(
          / \(((?:Micro|Text|Deck|Display|Banner)(?:, (?:Micro|Text|Deck|Display|Banner))*)\)$/,
        );
        cuts.push({
          name: sizes ? title.slice(0, -sizes[0].length) : title,
          detail: sizes?.[1],
          price: row.price + ' per style',
        });
      }
  }
  return {
    cuts,
    tier: tier?.tier,
    coverage: tier
      ? `Up to ${tier.visitors.toLocaleString('en-US')} monthly unique web visitors and ${tier.computers} desktop workstations`
      : undefined,
  };
}

async function lineto(page: Page, font: Font): Promise<Listing> {
  ensure(
    /^https:\/\/lineto\.com\/typefaces\/[a-z0-9-]+$/.test(font.url),
    'Invalid Lineto product page.',
  );
  const url = font.url + '/pricing';
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const rows = page.locator('.pricing-row .pricing-cut-label span');
  await rows.first().waitFor({ state: 'visible' });
  ensure(
    page.url().replace(/\/$/, '') === url,
    'The Lineto product page changed. Check the script and cuts at the seller.',
  );
  // "Base prices from" is not a quote for web use. Deliberately omit those figures.
  const cuts = (await rows.allTextContents()).map((name) => ({
    name: name.trim().replace(/\s+/g, ' '),
  }));
  return { cuts };
}

export function matchCuts(font: Font, cuts: Cut[], styles: string[]) {
  const chosen: Cut[] = [];
  for (const style of styles) {
    const matches = cuts.filter((c) => same(c.name, style) || same(c.name, font.family + ' ' + style));
    if (matches.length !== 1 || chosen.includes(matches[0]!)) return;
    chosen.push(matches[0]!);
  }
  return chosen;
}

const stylePrompt = 'Which exact styles or packages should the seller include?';
function read(base: Plan, optionsOnly: boolean, tier?: Limit) {
  const font = base.font!;
  return inShop(
    base,
    async (page) => {
      const source = selectionProvider(font);
      const pp = source === 'pangram' ? await pangram(page, font) : undefined;
      const pageviews =
        source === 'ohno'
          ? await ohno(page, font)
          : source === 'general'
            ? await generalType(page, font)
            : undefined;
      const listing: Listing =
        pp ?? pageviews ?? (source === 'djr' ? await djr(page, font, tier) : await lineto(page, font));
      const cuts = listing.cuts.filter(
        (c) =>
          label.safeParse(c.name).success &&
          !c.name.includes(',') &&
          (!c.detail || label.safeParse(c.detail).success),
      );
      const names = cuts.map((c) => c.name);
      const styles = names.filter((n, i) => names.findIndex((other) => same(n, other)) === i);
      ensure(
        styles.length > 0 && styles.length <= 600,
        'Check the available cuts on the seller’s page.',
      );
      const options = { styles };
      if (optionsOnly) return { ...base, options };
      const chosen = matchCuts(font, cuts, base.request.styles!);
      if (!chosen)
        return {
          ...base,
          options,
          status: 'needs_info',
          message: 'Confirm the exact cuts or package. No substitute was selected.',
          questions: [{ field: 'styles', prompt: stylePrompt, choices: styles }],
        };
      const selection = pp
        ? await pp.check(chosen, base.request.monthlyPageviews!)
        : pageviews
          ? await pageviews.check(chosen, base.request.monthlyPageviews!)
          : {
              lines: chosen.map((c) => [c.name, c.detail, c.price].filter(Boolean).join(' · ')),
              tier: listing.tier,
              coverage: listing.coverage,
            };
      return {
        ...base,
        options,
        selection: { ...selection, checkedAt: today() },
        message: pp
          ? 'Web-only prices checked for each item. Recreate the selection at Pangram Pangram, remove Print and verify the final total and tax.'
          : pageviews
            ? 'Checked the web-only selection. Recreate it at the seller and confirm the currency, final total, tax and licensee.'
            : tier
              ? 'DJR lists these options at the selected tier. Recreate the selection at checkout and confirm the final total, currency and tax.'
              : 'Lineto lists these cuts. Select Web and confirm your license, domain, script and total at the seller.',
        notes: [
          ...(base.notes ?? []),
          'The link opens the product page. No cart or order was created.',
        ],
      };
    },
    'selection',
  );
}

export function selectionOptions(base: Plan) {
  return read(base, true);
}
export function planSelection(request: Purchase, font: Font): Plan | Promise<Plan> {
  const source = selectionProvider(font);
  const atDjr = source === 'djr';
  const base: Plan = {
    request,
    font,
    status: 'manual_review',
    notes: font.notes,
    message: 'Check the requested styles and usage with the seller.',
    actionUrl: source === 'lineto' ? font.url + '/pricing' : font.url,
  };
  const questions: Question[] = [];
  if (!request.styles) questions.push({ field: 'styles', prompt: stylePrompt });
  if (!request.licensee) questions.push({ field: 'licensee', prompt: 'Who will hold the license?' });
  if (!request.domain) questions.push({ field: 'domain', prompt: 'Which website will use the fonts?' });
  if (atDjr) {
    if (!request.monthlyVisitors)
      questions.push({ field: 'monthlyVisitors', prompt: 'How many monthly unique visitors?' });
    if (request.desktopComputers === undefined)
      questions.push({
        field: 'desktopComputers',
        prompt: 'How many desktop workstations? Use zero only if confirmed.',
      });
  } else if (!request.monthlyPageviews)
    questions.push({
      field: 'monthlyPageviews',
      prompt:
        source === 'pangram'
          ? 'How many combined monthly pageviews across all covered domains, microsites and subdomains?'
          : source === 'general'
            ? 'What are the average monthly pageviews over six consecutive months for this domain?'
            : source === 'ohno'
              ? 'How many monthly page views?'
              : 'What are the average monthly pageviews for this domain?',
    });
  if (questions.length)
    return {
      ...base,
      questions,
      status: 'needs_info',
      message:
        source === 'pangram'
          ? 'Choose styles and check the web-only pageview tier.'
          : source === 'ohno' || source === 'general'
            ? 'Check exact cuts and the seller’s web pageview tier.'
            : atDjr
              ? 'Check the current DJR styles and standard license tier.'
              : 'Check the cuts on Lineto’s pricing page for this website.',
    };
  const tier = atDjr ? djrTier(request.monthlyVisitors!, request.desktopComputers!) : undefined;
  if (atDjr && !tier)
    return {
      ...base,
      message: 'The project exceeds the listed standard tiers. Ask DJR for a custom quote.',
    };
  return read(base, false, tier);
}
