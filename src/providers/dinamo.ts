import { z } from 'zod';
import { type Font, type Purchase, type Plan, ensure, same, normalize, today } from '../types.js';
import { inShop } from './browser.js';
import type { Page } from 'playwright-core';

const ranges = z.object({
  sizes: z.array(
    z.object({
      key: z.string(),
      values: z.record(
        z.string(),
        z.object({
          longName: z.string(),
          name: z.string(),
          hideInBuyingPanel: z.boolean().optional(),
          onRequest: z.boolean().optional(),
        }),
      ),
    }),
  ),
});
export function companyTier(input: unknown, staff: number) {
  const company = ranges.parse(input).sizes.find((s) => s.key === 'company');
  const options = Object.entries(company?.values ?? {}).flatMap(([key, v]) => {
    const cap = Number(v.longName.match(/^Up to ([\d,]+) people$/i)?.[1]?.replaceAll(',', ''));
    if (
      !/^\d+$/.test(key) ||
      v.hideInBuyingPanel ||
      v.onRequest ||
      !Number.isSafeInteger(cap) ||
      cap < staff
    )
      return [];
    return [{ key, cap, description: v.longName, name: v.name }];
  });
  return options.sort((a, b) => a.cap - b.cap)[0];
}
const warnings = [
  'Use total company size, including parents, subsidiaries and affiliates. Growth can require an upgrade.',
  'One web domain and its subdomains. Web traffic is unlimited. Figma, apps and additional subcontractors can require other licenses.',
  'Standard web license only. No discounts or add-ons selected. Check eligibility at the seller.',
];
const config = {
  role: { field: 'role', prompt: 'Who will hold the license?', choices: ['self', 'client'] },
  employees: {
    field: 'employees',
    prompt: 'How many people work for the licensee and its related companies?',
  },
  enterprise: {
    field: 'enterprise',
    prompt:
      'Is the group publicly traded or was its revenue above €100 million last full calendar year?',
  },
  licensee: { field: 'licensee', prompt: 'Legal name of the licensee' },
  domain: { field: 'domain', prompt: 'Website domain' },
  styles: { field: 'styles', prompt: 'Individual styles or Complete Family' },
} as const;

export async function planDinamo(request: Purchase, font: Font): Promise<Plan> {
  const base: Plan = {
    request,
    font,
    notes: warnings,
    actionUrl: font.url,
    status: 'manual_review',
    message: 'Choose the web license at Dinamo.',
  };
  if (request.enterprise || Number(request.employees) > 2000)
    return {
      ...base,
      actionUrl: 'https://abcdinamo.com/contact',
      message: 'Ask Dinamo for enterprise pricing. The tool will not prepare a standard bag.',
    };
  const missing = (['styles', 'licensee', 'domain', 'employees', 'enterprise', 'role'] as const)
    .filter((k) => request[k] === undefined)
    .map((k) => ({
      field: k,
      prompt: config[k].prompt,
      ...(k === 'role' ? { choices: ['self', 'client'] } : {}),
    }));
  if (missing.length)
    return {
      ...base,
      status: 'needs_info',
      questions: missing,
      message: 'Dinamo prices the web license by the owner’s company size.',
    };
  if (!request.prepareCart)
    return {
      ...base,
      status: 'ready_to_prepare',
      message:
        request.role === 'client'
          ? 'Prepare a private Dinamo bag using the client name and staff tier. The link contains client details.'
          : 'Prepare a private Dinamo bag using your company size. Verify the licensee at checkout.',
    };
  return inShop(base, (page) => selectBag(page, request, font, base));
}
export function dinamoOptions(base: Plan) {
  // Open an anonymous web price table, without creating a bag or sending buyer details.
  return inShop(base, (page) => selectBag(page, base.request, base.font!, base, true));
}
async function selectBag(
  page: Page,
  r: Purchase,
  font: Font,
  base: Plan,
  preview = false,
): Promise<Plan> {
  ensure(/^https:\/\/abcdinamo\.com\/buy\/[a-z0-9-]+$/.test(font.url), 'Invalid Dinamo page.');
  await page.goto(font.url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
  ensure(
    new URL(page.url()).origin === 'https://abcdinamo.com' &&
      new URL(page.url()).pathname === new URL(font.url).pathname,
    'The shop changed its address.',
  );
  const notice = page
    .locator('.cookie-consent[aria-hidden="false"]')
    .getByText('Got it', { exact: true });
  await page.addLocatorHandler(
    notice,
    async () => {
      await notice.click();
    },
    { noWaitAfter: true, times: 1 },
  );
  const conf = JSON.parse((await page.locator('#json-licenses').textContent()) ?? '{}');
  const tier = companyTier(conf, preview ? 1 : r.employees!);
  ensure(tier, 'No active standard licensing tier matches this company. Ask Dinamo for a quote.');
  const owner = !preview && r.role === 'client' ? 'Your client' : 'Yourself';
  await page.getByText(owner, { exact: true }).filter({ visible: true }).first().click();
  if (!preview && r.role === 'client') {
    const name = page.locator('input[name="licenseHolderName"]:visible');
    await name.fill(r.licensee!);
    await name.blur();
    ensure((await name.inputValue()) === r.licensee, 'Check the license owner in the bag.');
  }
  const size = page.locator('label[for="form-input-company-' + tier.key + '"]:visible');
  ensure(
    (await size.innerText()).trim() === tier.name,
    'Company sizes changed. Check the tier with Dinamo.',
  );
  await size.click();
  const web = page.locator('label:visible').getByText('Web', { exact: true });
  await web.first().click();
  await page.getByText(tier.description, { exact: true }).filter({ visible: true }).first().waitFor();
  const family = font.family.replace(/^ABC /, '');
  const sections = page.locator('details.buy__select-subfamily');
  await page.locator('.buy__select-subfamily').first().waitFor();
  const single = page.locator('.buy__select-subfamily--single');
  const available = await sections.locator('summary h5').allInnerTexts();
  const standalone = (await single.count()) === 1;
  if (standalone)
    available.push((await single.locator('[panel-title]').first().getAttribute('panel-title')) ?? '');
  const ix = available.findIndex((t) => same(t, family));
  if (ix < 0)
    return {
      ...base,
      message: 'Choose the exact subfamily on Dinamo’s site.',
      notes: [...warnings, ...available],
    };
  const section = standalone ? single : sections.nth(ix);
  if (!standalone && !(await section.evaluate((node) => node.hasAttribute('open'))))
    await section.locator('summary').click();
  const labels = section.locator('label[for^="purchasable-"]:visible');
  await labels.first().waitFor();
  const choices = await labels.evaluateAll((nodes) =>
    nodes.map((node) => {
      const title = node.querySelector('.checkbox__title');
      return (title?.querySelector('.custom-font') ?? title)?.textContent?.trim() || '';
    }),
  );
  if (preview) return { ...base, options: { ...base.options, styles: choices.filter(Boolean) } };
  const styles = [...new Set(r.styles!.map(normalize))];
  const indexes = styles.map((s) => choices.findIndex((t) => same(t, s) || same(t, family + ' ' + s)));
  if (indexes.some((i) => i < 0) || new Set(indexes).size !== indexes.length)
    return {
      ...base,
      status: 'needs_info',
      message: 'Choose exact styles from Dinamo.',
      questions: [
        { field: 'styles', prompt: 'Available styles and bundles', choices: choices.filter(Boolean) },
      ],
    };
  const cart = page.locator('.cart-review:visible').first();
  const titles = cart.locator('.cart-review__item-title');
  for (const [pos, i] of indexes.entries()) {
    await labels.nth(i).click();
    await titles.nth(pos).waitFor();
  }
  const actual = (await titles.allInnerTexts()).map((t) => t.trim());
  const tags = await cart.locator('.cart-review__item .tag--license').allInnerTexts();
  ensure(
    actual.length === indexes.length &&
      indexes.every((i) => {
        const s = choices[i]!;
        return actual.some(
          (a) =>
            same(a, family + ' ' + s) ||
            (normalize(s).startsWith(normalize(family) + ' ') && same(a, s)),
        );
      }) &&
      tags.length === actual.length &&
      tags.every((t) => t.trim() === 'Web'),
    'Dinamo changed the selected styles or combined them into a bundle. Check the bag manually.',
  );
  const subtotal = await cart.locator('[data-cy="cart-total-price"]').innerText();
  const money = subtotal.trim().match(/^([\d,]+)\.(\d\d)\s*EUR$/);
  ensure(money, 'Verify the price at Dinamo.');
  const amount = Number(money[1]!.replaceAll(',', '') + money[2]!);
  ensure(Number.isSafeInteger(amount) && amount > 0, 'Verify the price at Dinamo.');
  await page.locator('button[data-title="Share bag"]:visible').first().click();
  const url = (
    await page
      .locator('code:visible')
      .filter({ hasText: 'https://abcdinamo.com/shared-cart/' })
      .first()
      .innerText()
  ).trim();
  ensure(
    /^https:\/\/abcdinamo\.com\/shared-cart\/[A-Za-z0-9_-]+$/.test(url),
    'Could not verify the bag URL.',
  );
  return {
    ...base,
    status: 'checkout_ready',
    message: 'Private web license bag prepared. Check the licensee and final tax at Dinamo.',
    actionUrl: url,
    offer: {
      subtotal: { amount, currency: 'EUR' },
      tax: 'at_checkout',
      coverage: tier.description,
      lines: actual,
      checkedAt: today(),
    },
  };
}
