import type { Locator, Page } from 'playwright-core';
import { type Font, ensure, label, same } from '../types.js';

interface Package {
  name: string;
  detail?: string;
  option: string;
  price?: string;
}
const error =
  'Pangram Pangram did not confirm a web-only selection. Check the license on the product page.';

// The native menu can include generated combinations from earlier configurations.
// Only expose the current public cuts. Descriptions contain commas, so keep them separate.
export function packages(options: string[]): Package[] {
  return options.flatMap((option) => {
    const text = option.trim().replace(/\s+/g, ' ');
    if (!text || /\(D#/i.test(text) || /^choose /i.test(text)) return [];
    const match = text.match(/^(.+?) \((.+)\)$/);
    const name = match?.[1] ?? text;
    if (name.includes(',') || !label.safeParse(name).success || !label.safeParse(text).success)
      return [];
    return [{ name, detail: match?.[2], option: text }];
  });
}

export function webTier(labels: string[], pageviews: number) {
  const rows = labels.map((text) => {
    const m = text
      .trim()
      .match(
        /^Up to (\d+(?:\.\d+)?)([kM]) Pageviews\/Month \+(\$[1-9]\d{0,2}(?:,\d{3})*(?:\.\d\d)?)$/i,
      );
    if (!m) return;
    const limit = Number(m[1]) * (m[2]!.toLowerCase() === 'k' ? 1_000 : 1_000_000);
    if (!Number.isSafeInteger(limit) || limit < 1) return;
    return { limit, label: text.trim(), price: m[3]! };
  });
  if (!rows.length || rows.some((r, i) => !r || (i > 0 && r.limit <= rows[i - 1]!.limit))) return;
  return rows.find((r) => r && r.limit >= pageviews);
}

// The storefront replaces the license controls and resets the default on a package change.
// Wait for the visible form to settle, then verify every selection against the new controls.
async function settled(form: Locator) {
  await form.evaluate(
    (el) =>
      new Promise<void>((done, fail) => {
        let changed = performance.now();
        const start = changed;
        const observer = new MutationObserver(() => {
          changed = performance.now();
        });
        const timer = setInterval(() => {
          const now = performance.now();
          if (now - changed < 650 && now - start < 5000) return;
          clearInterval(timer);
          observer.disconnect();
          if (now - changed >= 650) done();
          else fail(new Error('Form is still changing'));
        }, 100);
        observer.observe(el, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['disabled', 'checked'],
        });
      }),
  );
}

export async function pangram(page: Page, font: Font) {
  ensure(/^https:\/\/pangrampangram\.com\/products\/[a-z0-9-]+$/.test(font.url), error);
  await page.goto(font.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const title = font.family.replace(/^PP /, '');
  const actual = (await page.locator('h1').first().innerText()).replace(/\s+/g, ' ').trim();
  ensure(
    page.url().replace(/\/$/, '') === font.url &&
      (same(actual, title) || same(actual, title + ' ' + title) || same(actual, font.family)),
    error,
  );
  const buy = page.getByRole('button', { name: 'Buy Now', exact: true }).first();
  await buy.click();
  const menu = page.locator('select.product-form__variant-select[name=id]:visible');
  await menu.waitFor({ state: 'visible' });
  const form = page.locator('form').filter({ has: menu });
  const cuts = packages(
    await menu.evaluate((e) =>
      Array.from((e as HTMLSelectElement).options)
        .filter((o) => !o.disabled && o.value)
        .map((o) => o.label),
    ),
  );
  return {
    cuts,
    check: async (chosen: Pick<Package, 'name' | 'detail'>[], views: number) => {
      // Select on the product page only. The default print option must never appear in the quote.
      const row = (s: string) =>
        form
          .locator('tr.fields')
          .filter({ has: page.locator('label[for]').filter({ hasText: new RegExp('^' + s + '$') }) });
      const web = row('Web License'),
        print = row('Print License');
      const box = (row: Locator) => row.locator('input[type=checkbox]');
      const price = form.locator('.product-form__price:visible');
      const webSelect = web.locator('select');
      const amounts: string[] = [];
      let limit: number | undefined;
      await web.locator('label[for]').waitFor({ state: 'visible', timeout: 18000 });
      for (const source of chosen) {
        const item = cuts.find((c) => c === source);
        ensure(item, error);
        await menu.selectOption({ label: item.option });
        await settled(form);
        if (!(await box(web).isChecked())) await web.locator('label[for]').click();
        if (await box(print).isChecked()) await print.locator('label[for]').click();
        await web.locator('select:enabled').waitFor({ state: 'visible' });

        const options = await webSelect.evaluate((s) =>
          Array.from((s as HTMLSelectElement).options)
            .filter((o) => !o.disabled && o.value)
            .map((o) => o.label),
        );
        const tier = webTier(options, views);
        ensure(
          tier && (!limit || limit === tier.limit),
          'Confirm this traffic tier with Pangram Pangram. It may require a custom quote.',
        );
        await webSelect.selectOption({ label: tier.label });
        await settled(form);
        await print.locator('select:disabled').waitFor({ state: 'attached' });
        await price.filter({ hasText: tier.price }).waitFor({ state: 'visible' });
        const selected = async (loc: Locator) =>
          loc.evaluate((s) => (s as HTMLSelectElement).selectedOptions[0]?.label);
        ensure(
          (await selected(menu)) === item.option &&
            (await selected(webSelect)) === tier.label &&
            (await box(web).isChecked()) &&
            (await form.locator('input[type=checkbox]:checked').count()) === 1 &&
            (await form.locator('tr.fields select:enabled').count()) === 1 &&
            (await price.innerText()).trim() === tier.price &&
            (await form.getByText('Subtotal in USD', { exact: true }).isVisible()),
          error,
        );
        limit = tier.limit;
        amounts.push(tier.price + ' USD');
      }
      ensure(limit, error);
      return {
        lines: chosen.map((c, i) => [c.name, c.detail, amounts[i]].filter(Boolean).join(' · ')),
        tier: 'Web License',
        coverage: 'Up to ' + limit.toLocaleString('en-US') + ' combined monthly pageviews',
      };
    },
  };
}
