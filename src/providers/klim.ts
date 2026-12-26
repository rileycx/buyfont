import type { Page } from 'playwright-core';
import { inShop } from './browser.js';
import { type Font, type Purchase, type Plan, ensure, same, today } from '../types.js';

export function pageviewTier(labels: string[], views: number) {
  return labels
    .map((label) => ({ label, count: Number(label.replaceAll(',', '')) }))
    .filter((i) => Number.isSafeInteger(i.count) && i.count >= views)
    .sort((a, b) => a.count - b.count)[0];
}

async function openKlim(page: Page, font: Font) {
  ensure(/^https:\/\/klim\.co\.nz\/buy\/[a-z0-9-]+\/$/.test(font.url), 'Invalid Klim page.');
  await page.goto(font.url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
  ensure(
    new URL(page.url()).origin === 'https://klim.co.nz' &&
      new URL(page.url()).pathname === new URL(font.url).pathname,
    'The shop changed its address.',
  );
  const labels = page.locator('label[data-cy="buyFontButton"]');
  await labels.first().waitFor({ state: 'attached' });
  const names = await labels.evaluateAll((nodes) =>
    nodes.map((n) => n.getAttribute('data-cy-font-name') || ''),
  );
  return {
    labels,
    names: names.map((n) => (!font.parent || n.startsWith(font.family + ' ') ? n : '')),
  };
}
export function klimOptions(base: Plan) {
  return inShop(base, async (page) => {
    const { names } = await openKlim(page, base.font!);
    return { ...base, options: { ...base.options, styles: names.filter(Boolean) } };
  });
}
export async function planKlim(request: Purchase, font: Font): Promise<Plan> {
  const base: Plan = {
    request,
    font,
    status: 'manual_review',
    message: 'Check the web license on Klim’s site.',
    actionUrl: font.url,
    notes: [
      'This cart uses monthly page views. Verify license ownership, domain, tax and terms at checkout.',
    ],
  };
  if (!request.monthlyPageviews || !request.licensee || !request.domain || !request.styles) {
    const fields = {
      styles: 'Exact style or package names',
      licensee: 'Legal name of the licensee',
      domain: 'Website domain',
      monthlyPageviews: 'Expected monthly pageviews',
    };
    const questions = (Object.keys(fields) as (keyof typeof fields)[])
      .filter((k) => !request[k])
      .map((field) => ({ field, prompt: fields[field] }));
    return {
      ...base,
      status: 'needs_info',
      questions,
      message: 'Choose styles and a pageview tier for Klim’s web license.',
    };
  }
  if (!request.prepareCart)
    return {
      ...base,
      status: 'ready_to_prepare',
      message: 'Prepare a private Klim cart using the requested styles and pageview tier.',
    };
  return inShop(base, async (page) => {
    const { labels, names } = await openKlim(page, font);
    const web = page.locator('label[data-cy-licence="WEB"]:visible');
    await web.getByText('Web', { exact: true }).click();
    const buttons = web.getByRole('combobox');
    await buttons.last().click();
    await page.getByRole('option', { name: 'monthly page views', exact: true }).click();
    await buttons.first().click();
    const options = page.getByRole('option');
    await options.first().waitFor();
    const cap = pageviewTier(await options.allInnerTexts(), request.monthlyPageviews!);
    ensure(cap, 'No matching public pageview tier. Contact Klim.');
    await page.getByRole('option', { name: cap.label, exact: true }).click();
    const selected = request.styles!.map((s) =>
      names.findIndex((n) => same(n, font.family + ' ' + s) || same(n, s)),
    );
    if (selected.some((n) => n < 0) || new Set(selected).size !== selected.length)
      return {
        ...base,
        status: 'needs_info',
        message: 'Choose the exact styles listed by Klim.',
        questions: [{ field: 'styles', prompt: 'Style or package', choices: names.filter(Boolean) }],
      };
    const cart = page.locator('[data-cy="cartInventory"]:visible');
    const items = cart.locator('[data-cy="cartFont"]');
    for (const [pos, index] of selected.entries()) {
      await labels.nth(index).click();
      await items.nth(pos).waitFor();
    }
    const lines = await items.allInnerTexts();
    const rows = await cart.locator('[data-cy="cartRow"]').allInnerTexts();
    const formats = await page
      .locator('input[name="licenceType"]:checked')
      .evaluateAll((arr) => arr.map((i) => i.id));
    ensure(
      formats.length === 1 &&
        formats[0] === 'checkbox-WEB' &&
        rows.some(
          (row) => row.startsWith('Web\n' + cap.label + '\n') && row.includes('monthly page views'),
        ) &&
        lines.length === selected.length &&
        selected.every((i) => lines.some((l) => same(l, names[i]!))),
      'Klim’s cart does not match the selected styles and pageview limit. Review the order at Klim.',
    );
    const price = (
      await page
        .locator('[data-cy="cartRowTotal"]:visible')
        .filter({ has: page.getByText('Total', { exact: true }) })
        .locator('[data-cy="cartTotalsAmount"]')
        .innerText()
    ).trim();
    const money = price.match(/^USD\s*\$([\d,]+)\.(\d\d)$/);
    ensure(money, 'Check the currency and amount at Klim.');
    const amount = Number(money[1]!.replaceAll(',', '') + money[2]);
    ensure(Number.isSafeInteger(amount) && amount > 0, 'Check the price at Klim.');
    await page.locator('[data-cy="cartShare"]:visible').click();
    const link = await page.locator('input[type="text"]:visible').first().inputValue();
    ensure(
      link.startsWith('https://klim.co.nz/shared-cart/#') && link.length > 34 && link.length < 8192,
      'Check the share link at Klim.',
    );
    return {
      ...base,
      status: 'checkout_ready',
      actionUrl: link,
      message: 'Private cart ready. Confirm the licensee and total at Klim.',
      offer: {
        subtotal: { amount, currency: 'USD' },
        tax: 'at_checkout',
        coverage: cap.label + ' monthly page views',
        lines,
        checkedAt: today(),
      },
    };
  });
}
