import type { Locator, Page } from 'playwright-core';
import { inShop } from './browser.js';
import {
  ensure,
  label,
  same,
  today,
  type Font,
  type Plan,
  type Purchase,
  type Question,
} from '../types.js';

type SwissScope = {
  plan: 'company' | 'personal';
  tier?: { value: string; text: string };
  sharing: boolean;
};
interface Item {
  id: string;
  title: string;
  pack?: string;
  detail?: string;
}
interface Choice extends Item {
  name: string;
  line: string;
}
const changed =
  'Swiss Typefaces changed the license choices. Check the plan and sharing rights with the seller.';
const mismatch =
  'The cart did not confirm the exact license and styles. Check directly with Swiss Typefaces.';
const choose =
  'Select the exact style or package on this page. An entire package can’t be combined with individual cuts.';
const ranges = [25, 100, 300, 750, 1500, 2500];
export function companyTier(n: number) {
  const i = ranges.findIndex((v) => v >= n);
  if (!Number.isSafeInteger(n) || n < 0) return;
  if (i < 0) return { value: '9999', text: '2501 or more employees' };
  return {
    value: String(ranges[i]),
    text: (i === 0 ? 0 : ranges[i - 1]! + 1) + ' - ' + ranges[i] + ' employees',
  };
}

export function planSwiss(request: Purchase, font: Font): Plan | Promise<Plan> {
  const base: Plan = {
    font,
    request,
    actionUrl: font.url,
    status: 'manual_review',
    notes: font.notes,
    message: 'Verify the license plan at Swiss Typefaces.',
  };
  const { swissPlan, companyEmployees, sharingExtension } = request;
  if (swissPlan === 'group')
    return { ...base, message: 'Request a group quote for coverage across affiliated entities.' };
  if (swissPlan === 'personal' && (sharingExtension === true || companyEmployees !== undefined))
    return {
      ...base,
      message:
        'Personal covers one individual without sharing. Check the Company plan or separate contractor licensing.',
    };
  const questions: Question[] = [];
  if (!request.styles) questions.push({ field: 'styles', prompt: 'Which exact cuts or package?' });
  if (!request.licensee)
    questions.push({ field: 'licensee', prompt: 'Who is the final license owner?' });
  if (!request.domain) questions.push({ field: 'domain', prompt: 'What is the website domain?' });
  if (!swissPlan)
    questions.push({
      field: 'swissPlan',
      prompt:
        'Personal for one individual, Company for one entity, or Group for multiple affiliated entities? For Company, include companyEmployees and sharingExtension.',
      choices: ['personal', 'company', 'group'],
    });
  if (swissPlan === 'company') {
    if (companyEmployees === undefined)
      questions.push({
        field: 'companyEmployees',
        prompt:
          'How many employees does the single licensed company have? Count all employees, not only font users.',
      });
    if (sharingExtension === undefined)
      questions.push({
        field: 'sharingExtension',
        prompt:
          'Include the Sharing Extension to cover contractors? Without it they need their own license.',
      });
  }
  if (questions.length)
    return {
      ...base,
      status: 'needs_info',
      questions,
      message: 'Choose the plan for the client or person who will own the license.',
    };
  if (!request.prepareCart)
    return {
      ...base,
      status: 'ready_to_prepare',
      message:
        'Ready to create a private Swiss Typefaces cart. The seller receives only the chosen plan, applicable size tier, sharing choice and fonts.',
    };
  const scope: SwissScope =
    swissPlan === 'personal'
      ? { plan: 'personal', sharing: false }
      : { plan: 'company', tier: companyTier(companyEmployees!), sharing: sharingExtension! };
  return inShop(base, (page) => prepare(page, base, scope));
}

const key = (v: string) => v.replaceAll("'", '’');
// A short style like "Regular" belongs to its specific subfamily. On a collection,
// require the full item name instead of choosing the first cut with that name.
export function swissChoices(font: Font, items: Item[]): Choice[] {
  return items.flatMap((item) => {
    const { title, pack, detail } = item;
    const subfamily = font.parent !== undefined;
    if (subfamily && (!pack || !same(pack, font.family))) return [];
    const line = pack && !detail ? pack + ' ' + title : title;
    // A bare family name should never select a multi-style bundle.
    const quantity = detail?.match(/\b(\d+) styles?\b/i)?.[1];
    if (detail && !quantity) return [];
    const name =
      quantity && quantity !== '1'
        ? title + ' (' + quantity + ' styles)'
        : !subfamily && pack
          ? line
          : title;
    if (
      !label.safeParse(name).success ||
      name.includes(',') ||
      !label.safeParse(line).success ||
      !/^\d+$/.test(item.id)
    )
      return [];
    return [{ ...item, name, line }];
  });
}
export function chooseSwiss(options: Choice[], styles: string[]) {
  const selected: Choice[] = [];
  for (const s of styles) {
    const matches = options.filter(
      (row) => same(key(s), key(row.name)) || (!row.detail && same(key(s), key(row.line))),
    );
    if (matches.length !== 1 || selected.some((row) => row.id === matches[0]!.id)) return;
    selected.push(matches[0]!);
  }
  if (selected.length === 0 || (selected.length > 1 && selected.some((row) => row.detail))) return;
  return selected;
}
async function open(page: Page, font: Font) {
  ensure(/^https:\/\/www\.swisstypefaces\.com\/fonts\/[a-z0-9-]+\/$/.test(font.url), mismatch);
  await page.goto(font.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  ensure(page.url() === font.url, mismatch);
  const family = (await page.title()).split(' – ')[0]!;
  ensure(font.parent ? font.family.startsWith(family + ' ') : same(family, font.family), mismatch);
  await page
    .locator('button[name=open][value="#cart-dialog"]')
    .filter({ hasText: /buy /i })
    .first()
    .click();
  const dialog = page.locator('#cart-dialog');
  await dialog.locator('#buy-form button[name=cart-toggle]').first().waitFor({ state: 'visible' });
  ensure(same(await dialog.locator('header h2').innerText(), 'Buy ' + family), mismatch);
  const buttons = dialog.locator('#buy-form button[name=cart-toggle]');
  const items = await buttons.evaluateAll((bs) =>
    bs.map((n) => ({
      id: (n as HTMLButtonElement).value,
      title: n.querySelector('span')?.textContent?.trim() || '',
      pack: n.closest('.pack-fieldset')?.querySelector('button > span')?.textContent?.trim(),
      detail: n.querySelector('p')?.textContent?.replace(/\s+/g, ' ').trim(),
    })),
  );
  ensure(items[0] && same(items[0].title, family), mismatch);
  const choices = swissChoices(font, items);
  ensure(choices.length, mismatch);
  const styles = choices.map((o) => o.name);
  return { dialog, choices, styles };
}
export function swissOptions(base: Plan) {
  return inShop(
    base,
    async (page) => {
      const { styles } = await open(page, base.font!);
      return { ...base, options: { ...base.options, styles } };
    },
    'selection',
  );
}

const planLabel = (scope: SwissScope) =>
  scope.plan === 'company'
    ? 'Company · ' +
      scope.tier!.text +
      ' · ' +
      (scope.sharing ? 'with' : 'without') +
      ' Sharing Extension'
    : 'Personal · 1 individual · no sharing';

async function checkPlan(form: Locator, scope: SwissScope) {
  const company = scope.plan === 'company';
  const radio = form.locator('input[name=is_company]:checked');
  ensure((await radio.getAttribute('value')) === String(company), changed);
  if (company) {
    const selected = form.locator('select[name=quantity] option:checked');
    ensure(
      scope.tier &&
        (await selected.getAttribute('value')) === scope.tier.value &&
        (await selected.textContent())?.trim() === scope.tier.text &&
        (await form.locator('input[name=contractor]:checked').getAttribute('value')) ===
          String(scope.sharing),
      changed,
    );
  } else {
    ensure(!(await form.locator('input[name=contractor][value=true]:checked').count()), changed);
  }
}
async function selectPlan(dialog: Locator, scope: SwissScope) {
  const form = dialog.locator('#buy-form');
  const company = scope.plan === 'company';
  const checked = form.locator('input[name=is_company]:checked');
  if ((await checked.getAttribute('value')) !== String(company)) {
    await form.locator(company ? 'label[for=buy-quantity-many]' : 'label[for=buy-quantity-1]').click();
  }
  if (company) {
    const menu = form.locator('select[name=quantity]');
    const t = scope.tier!;
    ensure(t, changed);
    await menu.selectOption({ label: t.text, value: t.value });
    await form
      .locator(scope.sharing ? 'label[for=share-contractor-yes]' : 'label[for=share-contractor-no]')
      .click();
  }
  await dialog.locator('footer abbr.currency-abbr').waitFor({ state: 'visible' });
  await checkPlan(form, scope);
}

export function chfPrice(text: string) {
  const m = text
    .replace(/\s+/g, ' ')
    .trim()
    .match(/^([1-9]\d{0,2}(?:,\d{3})*)(?:\.(\d\d))? CHF$/);
  const price = m ? Number(m[1]!.replaceAll(',', '') + (m[2] ?? '00')) : 0;
  ensure(price > 0 && Number.isSafeInteger(price), mismatch);
  return price;
}
interface CartLine {
  title: string;
  detail: string;
  price: string;
}
export function verifySwissCart(
  selected: Choice[],
  rows: CartLine[],
  subtotal: string,
  expected: number,
) {
  ensure(selected.length > 0 && rows.length === selected.length, mismatch);
  let sum = 0;
  for (const item of selected) {
    const matches = rows.filter((row) => same(key(row.title), key(item.line)));
    ensure(matches.length === 1, mismatch);
    const row = matches[0]!;
    const quantity = item.detail?.match(/\b(\d+) styles?\b/i)?.[1] ?? '1';
    ensure(same(row.detail, quantity + (quantity === '1' ? ' style' : ' styles')), mismatch);
    sum += chfPrice(row.price);
  }
  ensure(sum === expected && sum === chfPrice(subtotal), mismatch);
}

export function swissShare(value: string) {
  ensure(
    /^https:\/\/swisstypefaces\.com\/cart\/copy\/[a-zA-Z0-9_-]{8}$/.test(value),
    'Verify the private cart link with Swiss Typefaces.',
  );
  return value;
}

async function prepare(page: Page, base: Plan, scope: SwissScope): Promise<Plan> {
  const { dialog, choices, styles } = await open(page, base.font!);
  const selected = chooseSwiss(choices, base.request.styles!);
  if (!selected)
    return {
      ...base,
      status: 'needs_info',
      questions: [{ field: 'styles', prompt: choose, choices: styles }],
      message: choose,
    };
  await selectPlan(dialog, scope);
  // No billing information, login or acceptance of terms. Only the seller's public cart controls.
  const total = dialog.locator('footer > span').nth(1);
  let expected = 0;
  for (const item of selected) {
    // The store can reuse a numeric value for a cut and an unrelated package.
    const group = dialog
      .locator('fieldset.pack-fieldset')
      .filter({ has: page.getByText(item.pack ?? item.title, { exact: true }) });
    const container = item.pack ? group : dialog;
    const toggle = container
      .locator('button[name=cart-toggle][value="' + item.id + '"]')
      .filter({ has: page.getByText(item.title, { exact: true }) });
    if (!item.detail) {
      if (!(await group.locator('details-toggle[open]').count())) {
        await group.getByTitle('Show styles').click();
      }
      ensure((await toggle.getAttribute('title')) === 'Add to cart', mismatch);
    }
    ensure(same(await toggle.locator('span').first().innerText(), item.title), mismatch);
    expected += chfPrice(await toggle.locator('span').nth(1).innerText());
    const before = await total.innerText();
    await toggle.click();
    await total
      .filter({
        hasNotText: new RegExp('^' + before.replaceAll('.', '\\.').replace(/\s+/g, '\\s+') + '$'),
      })
      .waitFor({ state: 'visible' });
    ensure(chfPrice(await total.innerText()) === expected, mismatch);
  }
  await checkPlan(dialog.locator('#buy-form'), scope);
  await dialog.getByRole('link', { name: 'Go to cart', exact: true }).click();
  const fields = page.locator('form.checkout-block .items-fieldset');
  const items = fields.locator('.item-cart-button');
  await items.first().waitFor({ state: 'visible' });
  ensure(page.url() === 'https://www.swisstypefaces.com/checkout/review/', mismatch);
  await checkPlan(page.locator('form.checkout-block'), scope);
  const rows = await items.evaluateAll((es) =>
    es.map((e) => {
      const [title, detail, price] = Array.from(e.querySelectorAll(':scope > span'), (s) =>
        (s as HTMLElement).innerText.trim(),
      );
      return { title: title ?? '', detail: detail ?? '', price: price ?? '' };
    }),
  );
  const sum = fields.locator('.stretch-cart-button').filter({ hasText: 'Subtotal' }).locator('.x-end');
  verifySwissCart(selected, rows, await sum.innerText(), expected);
  const copy = page.locator('form.copy-action-form-block input[readonly]');
  const link = swissShare(await copy.inputValue());
  return {
    ...base,
    status: 'checkout_ready',
    actionUrl: link,
    message:
      'Private cart ready. Sign in at Swiss Typefaces and confirm the license owner, terms and tax.',
    notes: [
      ...(base.notes ?? []),
      'A client order must name the client as licensee. Anyone with the link may see the cart.',
    ],
    offer: {
      subtotal: { currency: 'CHF', amount: expected },
      tax: 'at_checkout',
      coverage: planLabel(scope),
      lines: rows.map((row) =>
        same(row.detail, '1 style') ? row.title : row.title + ' (' + row.detail + ')',
      ),
      checkedAt: today(),
    },
  };
}
