import type { Page } from 'playwright-core';
import { inShop } from './browser.js';
import { type Font, type Plan, type Purchase, ensure, same, today } from '../types.js';

export function commercialTier(options: string[], visitors: number) {
  return options
    .flatMap((label) => {
      const match = label.match(/^up to (\d+(?:\.\d+)?)(K|m) unique visitors\/month$/i);
      if (!match) return [];
      const cap = Number(match[1]) * (match[2]!.toLowerCase() === 'k' ? 1000 : 1000000);
      return Number.isSafeInteger(cap) && cap >= visitors ? [{ label, cap }] : [];
    })
    .sort((a, b) => a.cap - b.cap)[0];
}
async function openOptions(page: Page, font: Font) {
  ensure(
    /^https:\/\/commercialtype\.com\/catalog\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)?$/.test(font.url),
    'Invalid Commercial Type listing.',
  );
  await page.goto(font.url, { waitUntil: 'domcontentloaded', timeout: 25_000 });
  const add = page.locator('button.add_to_cart:visible').first();
  await add.waitFor();
  ensure(page.url() === font.url, 'The product has moved. Verify this listing at Commercial Type.');
  await add.click();
  const selector = page.locator('.item_selectors:visible');
  const labels = selector.locator('.parent_selector label:visible,.child_selector label:visible');
  await labels.first().waitFor();
  const names = (await labels.allTextContents()).map((s) => s.trim());
  const parent = names[0]!;
  const collection = parent.endsWith(' Collection');
  ensure(
    same(parent, font.family) ||
      same(parent, font.family + ' Family') ||
      same(parent, font.family + ' Collection'),
    'Check this exact family at Commercial Type.',
  );
  return { selector, labels, names, collection };
}
export function commercialOptions(base: Plan) {
  return inShop(base, async (page) => {
    const { names } = await openOptions(page, base.font!);
    return { ...base, options: { ...base.options, styles: names } };
  });
}

export async function planCommercial(request: Purchase, font: Font): Promise<Plan> {
  const base: Plan = {
    request,
    font,
    status: 'manual_review',
    notes: font.notes,
    actionUrl: font.url,
    message: 'Confirm this license and selection with Commercial Type.',
  };
  const fields = {
    styles: 'Exact styles or package',
    licensee: 'Legal name of the license owner',
    domain: 'One website domain',
    monthlyVisitors: 'Monthly unique visitors',
  };
  const questions = (Object.keys(fields) as (keyof typeof fields)[])
    .filter((k) => !request[k])
    .map((field) => ({ field, prompt: fields[field] }));
  if (questions.length)
    return {
      ...base,
      status: 'needs_info',
      questions,
      message: 'Commercial Type prices web use by domains and monthly unique visitors.',
    };
  if (!request.prepareCart)
    return {
      ...base,
      status: 'ready_to_prepare',
      message: 'Prepare a Commercial Type web cart for one domain and the requested styles.',
    };
  return inShop(base, async (page) => {
    const { selector, labels, names, collection } = await openOptions(page, font);
    const picks = request.styles!.map((style) =>
      names.findIndex((n) => same(style, n) || same(font.family + ' ' + style, n)),
    );
    if (
      picks.some((i) => i < 0) ||
      new Set(picks).size !== picks.length ||
      (picks.includes(0) && picks.length > 1)
    ) {
      return {
        ...base,
        status: 'needs_info',
        message: 'Choose the exact styles or one complete package.',
        questions: [{ field: 'styles', prompt: 'Styles and packages', choices: names }],
      };
    }
    const wanted = await Promise.all(
      picks.map(async (i) => ({ name: names[i]!, forId: await labels.nth(i).getAttribute('for') })),
    );
    const web = page.locator('.license_type_selector').getByText('Web', { exact: true });
    if (
      !(await page.locator('.license_type_selector input:checked + label').allTextContents()).includes(
        'Web',
      )
    )
      await web.click();
    const menus = page.locator('.license_dropdowns:visible .dropdown:visible');
    const visitors = menus.first();
    await visitors.waitFor();
    const tier = commercialTier(
      await visitors.locator('button.dropdown_selector').allTextContents(),
      request.monthlyVisitors!,
    );
    ensure(tier, 'No verified unique visitor tier. Request a quote from Commercial Type.');
    const current = visitors.locator('span.dropdown_toggle');
    if ((await current.innerText()).trim() !== tier.label) {
      await visitors.locator('button.dropdown_toggle').click();
      await visitors.getByRole('button', { name: tier.label, exact: true }).click();
    }
    const coverage = tier.label + ', 1 domain';
    const active = await page.locator('.license_type_selector input:checked + label').allTextContents();
    ensure(
      active.length === 1 &&
        active[0] === 'Web' &&
        (await menus.count()) === 2 &&
        (await current.innerText()).trim() === tier.label &&
        (await menus.last().locator('span.dropdown_toggle').innerText()).trim() === '1 domain',
      'Additional rights or domains selected. Review the web license at Commercial Type.',
    );
    const selected = async () =>
      selector
        .locator('.parent_selector input:checked + label, .child_selector input:checked + label')
        .allTextContents();
    // The popup usually starts with a sample weight or entire family selected.
    if ((await selected()).includes(names[0]!)) await labels.first().click();
    for (const name of await selected()) {
      const i = names.indexOf(name);
      ensure(i > 0, 'Unexpected default selection.');
      if (!picks.includes(i)) await labels.nth(i).click();
    }
    for (const i of picks) if (!(await selected()).includes(names[i]!)) await labels.nth(i).click();
    const actual = await selected();
    const packageSelected = picks.length === 1 && picks[0] === 0;
    ensure(
      (packageSelected
        ? actual.includes(names[0]!)
        : actual.length === picks.length && wanted.every((s) => actual.includes(s.name))) &&
        !(await selector.locator('.style_option_container input:checked').count()),
      'An additional script or package was selected. Check the cart at Commercial Type.',
    );
    await page.locator('button.popup_add_to_cart:visible').click();
    await page.getByText('Added to cart', { exact: true }).filter({ visible: true }).first().waitFor();
    await page.locator('#open_cart').click();
    const lines = page.locator('.cart_item:visible');
    await lines.first().waitFor();
    const verified: string[] = [];
    for (const item of await lines.all()) {
      const summary = item.locator('.license_summary:visible');
      ensure(
        (await summary.count()) === 1 &&
          (await summary.locator('.summary_license_type').innerText()).trim() === 'Web' &&
          (await summary.locator('div:not(.price)').first().innerText()).trim() === coverage,
        'Review license types and coverage at Commercial Type.',
      );
      for (const line of await item.locator('.licensed_item:visible').all()) {
        const key =
          'pop_item_' +
          (await line.getAttribute('data-type')) +
          '_' +
          (await line.getAttribute('data-id'));
        const product = wanted.find((w) => w.forId === key);
        const label = (await line.innerText()).trim();
        ensure(
          product &&
            (same(label, product.name) || same(label, product.name + ' (includes variable font)')),
          'Commercial Type changed the style or package. Check the seller’s cart.',
        );
        verified.push(label);
      }
    }
    ensure(
      verified.length === wanted.length && new Set(verified).size === wanted.length,
      'The cart does not contain the exact selected styles. Check the foundry’s bundle and pricing.',
    );
    const total = (await page.locator('#cart_totals_total .price:visible').innerText()).trim();
    const amount = Number(total.replace(/[$,]/g, ''));
    ensure(
      /^\$[\d,]+\.\d\d$/.test(total) && Number.isFinite(amount) && amount > 0,
      'Review the price with Commercial Type.',
    );
    // The public Share button returns a seller link and tries to copy it. Keep the OS clipboard untouched.
    const [share] = await Promise.all([
      page.waitForResponse((r) => r.url() === 'https://commercialtype.com/shared_carts' && r.ok()),
      page.locator('button#share_cart:visible').click(),
    ]);
    const link = ((await share.json()) as { url?: unknown }).url;
    ensure(
      typeof link === 'string' &&
        /^https:\/\/commercialtype\.com\/shared_carts\/[a-zA-Z0-9_-]{8,80}$/.test(link),
      'Verify the shared cart at Commercial Type.',
    );
    return {
      ...base,
      status: 'checkout_ready',
      actionUrl: link,
      message: collection
        ? 'Collection cart ready. Recheck the selected families and terms.'
        : 'Web cart ready. Confirm the license owner and final tax at Commercial Type.',
      offer: {
        displaySubtotal: total,
        coverage,
        lines: verified,
        tax: 'at_checkout',
        checkedAt: today(),
      },
    };
  });
}
