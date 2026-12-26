import type { Page } from 'playwright-core';
import { inShop } from './browser.js';
import { type Font, type Purchase, type Plan, ensure, same, today } from '../types.js';

export function visitorTier(labels: string[], visitors: number) {
  return labels
    .flatMap((label) => {
      const m = label.match(/^(\d+(?:\.\d+)?)(k|m) monthly unique visitors Web license$/);
      if (!m) return [];
      const count = Number(m[1]) * (m[2] === 'k' ? 1000 : 1_000_000);
      return Number.isSafeInteger(count) && count >= visitors
        ? [{ label, count, coverage: label.replace(' Web license', '') }]
        : [];
    })
    .sort((a, b) => a.count - b.count)[0];
}

async function openGrilli(page: Page, url: string) {
  ensure(
    /^https:\/\/www\.grillitype\.com\/font\/gt-[a-z0-9-]+\/buy$/.test(url),
    'Invalid Grilli Type listing.',
  );
  await page.goto(url, { waitUntil: 'load', timeout: 25_000 });
  const web = page.getByLabel('Websites, Web license', { exact: true });
  await web.waitFor();
  ensure(
    new URL(page.url()).pathname === new URL(url).pathname &&
      new URL(page.url()).origin === new URL(url).origin,
    'Check the redirected product page.',
  );
  return web;
}
async function styleChoices(page: Page) {
  const labels = page.locator('button[aria-label^="Add "]:visible');
  await labels.first().waitFor();
  return (
    await labels.evaluateAll((ns) => ns.map((n) => n.getAttribute('aria-label')!.slice(4)))
  ).filter((n) => !n.includes('discount'));
}
export function grilliOptions(base: Plan) {
  return inShop(base, async (page) => {
    await openGrilli(page, base.actionUrl!);
    return { ...base, options: { styles: await styleChoices(page) } };
  });
}

export async function planGrilli(request: Purchase, font: Font): Promise<Plan> {
  const url = font.url.replace(/\/buy$/, '') + '/buy';
  const base: Plan = {
    request,
    font,
    status: 'manual_review',
    actionUrl: url,
    message: 'Check the license on the Grilli Type product page.',
    notes: [
      'Use monthly unique visitors across the organization’s domains. This is different from pageviews.',
      'Standard web license with the included languages. Check the correct regional EULA before checkout.',
    ],
  };
  const fields = {
    styles: 'Exact styles or Full Family',
    licensee: 'Legal name of the licensee',
    domain: 'Primary website domain',
    monthlyVisitors: 'Monthly unique visitors across all covered sites',
  };
  const questions = (Object.keys(fields) as (keyof typeof fields)[])
    .filter((k) => !request[k])
    .map((field) => ({ field, prompt: fields[field] }));
  if (questions.length)
    return {
      ...base,
      status: 'needs_info',
      questions,
      message: 'Grilli Type prices its web license by monthly unique visitors.',
    };
  if (!request.prepareCart)
    return {
      ...base,
      status: 'ready_to_prepare',
      message: 'Prepare a Grilli Type web cart using the requested styles and visitor tier.',
    };
  return inShop(base, async (page) => {
    const web = await openGrilli(page, url);
    const tier = visitorTier(await web.locator('option').allTextContents(), request.monthlyVisitors!);
    ensure(tier, 'No public Web tier matches this traffic. Ask Grilli Type for a quote.');
    await page
      .getByLabel('Designs and documents, Desktop license', { exact: true })
      .selectOption({ label: 'No Desktop licensing selected' });
    await web.selectOption({ label: tier.label });
    const checked = await page
      .locator('select:visible')
      .evaluateAll((nodes) => nodes.map((n) => (n as HTMLSelectElement).selectedOptions[0]?.text));
    ensure(
      checked.filter((l) => l && !/^No .+ licensing selected$/.test(l)).join('') === tier.label,
      'Check selected license types with Grilli Type.',
    );
    const available = await styleChoices(page);
    const wanted = request.styles!.map((s) => available.find((v) => same(v, s)));
    if (wanted.some((s) => !s) || new Set(wanted).size !== wanted.length)
      return {
        ...base,
        status: 'needs_info',
        message: 'Choose an exact Grilli Type style, including the width when applicable.',
        questions: [{ field: 'styles', prompt: 'Styles and packages', choices: available }],
      };
    const lines = wanted as string[];
    for (const style of lines) {
      await page.getByRole('button', { name: 'Add ' + style, exact: true }).click();
      await page.getByRole('button', { name: 'Remove ' + style + ' from cart', exact: true }).waitFor();
    }
    const section = page
      .locator('aside section:visible')
      .filter({ has: page.getByText(font.family, { exact: true }) });
    const parts = (await section.innerText()).split('\n').map((s) => s.trim());
    ensure(
      parts[0] === font.family &&
        parts[1] === 'Web' &&
        parts[2] === tier.coverage &&
        lines.every((l) => parts.includes(l)),
      'The cart does not match the intended family and web coverage.',
    );
    const total = page.locator('aside').getByText('Total', { exact: true });
    const row = await total.evaluate((e) => e.parentElement?.innerText || '');
    const match = row.trim().match(/^Total\s*\$([\d,]+)\.(\d\d)$/);
    ensure(
      match &&
        (await page
          .locator('aside button[aria-label^="Remove "][aria-label$=" from cart"]')
          .count()) === lines.length,
      'Review the Grilli Type cart before purchasing.',
    );
    const amount = Number(match[1]!.replaceAll(',', '') + match[2]);
    ensure(Number.isSafeInteger(amount) && amount > 0, 'No confirmed price. Check Grilli Type.');
    // The anonymous context has no clipboard permission. The site shows its copyable share address.
    await page.getByText('Share', { exact: true }).filter({ visible: true }).first().click();
    const link = (
      await page
        .getByText(/^https:\/\/www\.grillitype\.com\/share\//)
        .first()
        .innerText()
    ).trim();
    ensure(
      /^https:\/\/www\.grillitype\.com\/share\/[A-Za-z0-9_-]+$/.test(link),
      'The seller did not return a recognized cart link.',
    );
    return {
      ...base,
      status: 'checkout_ready',
      actionUrl: link,
      message: 'Grilli Type web cart ready. Confirm tax and the licensee before paying.',
      offer: {
        subtotal: { amount, currency: 'USD' },
        tax: 'at_checkout',
        lines,
        coverage: tier.coverage,
        checkedAt: today(),
      },
    };
  });
}
