import type { Locator, Page } from 'playwright-core';
import { type Font, ensure, same } from '../types.js';
import { settled } from './settled.js';

const error =
  'The seller did not confirm this exact web-only selection. Review the current options on the product page.';
export function pageviewTier(labels: string[], requested: number, shop: 'ohno' | 'general') {
  if (!Number.isSafeInteger(requested) || requested < 1) return;
  const pattern =
    shop === 'ohno' ? /^([1-9]\d*)(k|M) monthly page views$/ : /^([1-9]\d*)(k|M) pageviews per month$/;
  let previous = 0;
  let chosen;
  for (const [index, label] of labels.entries()) {
    const m = label.match(pattern);
    if (!m) return;
    const limit = Number(m[1]) * (m[2] === 'k' ? 1000 : 1000000);
    if (!Number.isSafeInteger(limit) || limit <= previous) return;
    previous = limit;
    if (!chosen && limit >= requested) chosen = { limit, index, label };
  }
  return chosen;
}
const tidy = (value: string) => value.replace(/\s+/g, ' ').trim();
function subtotal(text: string) {
  const price = tidy(text);
  ensure(/^\$[1-9]\d{0,2}(?:,\d{3})*(?:\.\d\d)?$/.test(price), error);
  return price;
}
const outcome = (
  chosen: { name: string }[],
  limit: number,
  price: string | undefined,
  suffix: string,
) => ({
  lines: chosen.map((c) => c.name),
  tier: 'Web',
  coverage: 'Up to ' + limit.toLocaleString('en-US') + ' monthly pageviews' + suffix,
  ...(price === undefined ? {} : { displaySubtotal: subtotal(price) }),
});

// Public product controls only. No checkout or cart submission.
export async function ohno(page: Page, font: Font) {
  ensure(/^https:\/\/ohnotype\.co\/fonts\/[a-z0-9-]+$/.test(font.url), error);
  await page.goto(font.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const form = page.locator('form.buy');
  await form.waitFor({ state: 'visible' });
  const title = (await page.title()).split('☠')[0]!.trim();
  ensure(
    page.url().replace(/\/$/, '') === font.url &&
      [font.family, ...(font.aliases ?? [])].some((s) => same(title, s)),
    error,
  );
  const entries = form.locator('label.buy__package, label.buy__style');
  const cuts = await entries.evaluateAll((nodes) =>
    nodes.map((node, index) => {
      const family = node
        .closest('.buy__family')
        ?.querySelector('.buy__family-name')
        ?.textContent?.trim();
      const style = node.querySelector('.buy__style-name')?.textContent?.trim();
      const name =
        node.querySelector('.buy__package-name')?.textContent?.trim() ||
        (family && style ? family + ' ' + style : '');
      return { name: name.replace(/\s+/g, ' '), index };
    }),
  );
  return {
    cuts,
    check: async (chosen: { name: string }[], views: number) => {
      const picked = chosen.map((c) => cuts.find((x) => x === c)?.index);
      ensure(
        picked.every((x) => x !== undefined),
        error,
      );
      const license = (name: string) =>
        form.locator('.buy__license').filter({
          has: page.locator('.buy__license-name').filter({ hasText: new RegExp('^' + name + '$') }),
        });
      const web = license('Web'),
        desktop = license('Desktop');
      const tiers = web.locator('label.buy__license-tier--web');
      await web.locator('button.buy__license-toggle').click();
      const labels = (await tiers.allInnerTexts()).map(tidy);
      const tier = pageviewTier(labels, views, 'ohno');
      ensure(tier, 'No matching OH no Type Co web tier. Confirm the usage with the foundry.');
      const target = tiers.nth(tier.index);
      if (!(await target.locator('input').isChecked())) await target.click();
      if (await desktop.locator('input:checked').count())
        await desktop.locator('button.buy__license-clear').click();
      const toggle = async (index: number) => {
        const item = entries.nth(index);
        if (!(await item.isVisible())) {
          const group = form.locator('.buy__family').filter({ has: page.locator('label.buy__style') });
          const cname = await item.evaluate((n) =>
            n.closest('.buy__family')?.querySelector('.buy__family-name')?.textContent?.trim(),
          );
          ensure(cname, error);
          await group
            .filter({ has: page.getByText(cname, { exact: true }) })
            .locator('button.buy__family-toggle')
            .click();
        }
        await item.click();
      };
      const selected = () =>
        entries.evaluateAll((nodes) =>
          nodes.flatMap((n, i) => (n.querySelector('input:checked') ? [i] : [])),
        );
      for (const idx of await selected()) if (!picked.includes(idx)) await toggle(idx);
      for (const idx of picked) if (!(await selected()).includes(idx!)) await toggle(idx!);
      await settled(form);
      const active = await selected();
      ensure(
        active.length === picked.length &&
          picked.every((i) => active.includes(i!)) &&
          (await form.locator('input[type=checkbox]:checked').count()) === picked.length + 1 &&
          (await target.locator('input').isChecked()) &&
          tidy((await target.textContent()) ?? '') === tier.label &&
          tidy(await web.locator('.buy__license-header').innerText()).includes(tier.label),
        error,
      );
      // The form can display the previous package total after every input
      // reflects the new styles. Only report the verified style and tier.
      return outcome(chosen, tier.limit, undefined, '');
    },
  };
}

export async function generalType(page: Page, font: Font) {
  ensure(/^https:\/\/www\.generaltypestudio\.com\/fonts\/[a-z0-9-]+$/.test(font.url), error);
  await page.goto(font.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const row = page.locator('.font-family-block__wrapper, .type-tester__toolbar');
  await page.locator('button.type-tester__select-button-element').first().waitFor();
  ensure(
    page.url().replace(/\/$/, '') === font.url &&
      same((await page.title()).replace(/^General Type Studio: /, ''), font.family),
    error,
  );
  const cuts = await row.evaluateAll((nodes) =>
    nodes.map((node, index) => {
      const title = node.querySelector('.type-tester__name,.font-family-block__label');
      const name = (title as HTMLElement | null)?.innerText?.trim().split('\n')[0]?.trim() ?? '';
      return { name: name.replace(/\s+/g, ' '), index };
    }),
  );
  const button = (r: Locator) =>
    r.locator(
      'button.type-tester__select-button-element,button.font-family-block__select-button-element',
    );
  return {
    cuts,
    check: async (chosen: { name: string }[], views: number) => {
      const picked = chosen.map((c) => cuts.find((x) => x === c)?.index);
      ensure(
        picked.every((x) => x !== undefined),
        error,
      );
      for (const idx of picked) {
        const btn = button(row.nth(idx!));
        ensure(!(await btn.evaluate((b) => b.classList.contains('select-button--selected'))), error);
        await btn.click();
      }
      const cart = page.locator('.pre-cart');
      const license = (name: string) =>
        cart.locator('.pre-cart__license').filter({
          has: page
            .locator('label.pre-cart__license__name')
            .filter({ hasText: new RegExp('^' + name + '$') }),
        });
      const web = license('Web'),
        desktop = license('Desktop');
      const toggle = async (block: Locator, needed: boolean) => {
        if ((await block.locator('input[type=checkbox]').isChecked()) !== needed)
          await block.locator('label.pre-cart__license__name').click();
      };
      await toggle(web, true);
      await toggle(desktop, false);
      const menu = web.locator('select').first();
      const domains = web.locator('select').nth(1);
      const labels = await menu.evaluate((s) =>
        Array.from((s as HTMLSelectElement).options)
          .map((o) => o.label)
          .filter((label) => label !== 'Select one'),
      );
      const tier = pageviewTier(labels, views, 'general');
      ensure(tier, 'No matching General Type Studio web tier. Confirm the usage with the foundry.');
      await menu.selectOption({ label: tier.label });
      await domains.selectOption({ label: '1 domain' });
      await settled(cart);
      const selected = (menu: Locator) =>
        menu.evaluate((s) => (s as HTMLSelectElement).selectedOptions[0]?.label);
      ensure(
        (await web.locator('input[type=checkbox]').isChecked()) &&
          (await cart.locator('input[type=checkbox]:checked').count()) === 1 &&
          (await web.locator('select').count()) === 2 &&
          (await selected(menu)) === tier.label &&
          (await selected(domains)) === '1 domain',
        error,
      );
      for (const idx of picked)
        ensure(
          await button(row.nth(idx!)).evaluate((b) => b.classList.contains('select-button--selected')),
          error,
        );
      // Packages may cause every individual cut to be checked. Reject silent
      // changes to the selected cuts when the request was for single styles.
      if (
        !(await page
          .locator('button.font-family-block__select-button-element.select-button--selected')
          .count())
      ) {
        ensure(
          (await page
            .locator('button.type-tester__select-button-element.select-button--selected')
            .count()) === picked.length,
          error,
        );
      } else {
        ensure(
          picked.length === 1 &&
            (await row
              .nth(picked[0]!)
              .evaluate((n) => n.classList.contains('font-family-block__wrapper'))),
          error,
        );
      }
      return outcome(
        chosen,
        tier.limit,
        await cart.locator('.pre-cart__cta .price').innerText(),
        ' for one domain',
      );
    },
  };
}
