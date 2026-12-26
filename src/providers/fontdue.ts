import type { Locator, Page } from 'playwright-core';
import { stores } from '../catalog/more.js';
import { type Font, type Plan, type Purchase, ensure, normalize, same, today } from '../types.js';
import { inShop } from './browser.js';

export function storeTier(key: string, labels: string[], need: number) {
  return labels
    .flatMap((label) => {
      let count: number | undefined;
      if (key === 'jockey') {
        const cap = label.match(/^Company Size: up to ([1-9]\d*) people$/);
        if (cap) count = Number(cap[1]);
      }
      if (key === 'latin' || key === 'identity') {
        const match = label.match(
          key === 'latin'
            ? /^([1-9]\d{0,2}(?:\.\d{3})+) page views per month$/
            : /^([1-9]\d{0,2}(?:\.\d{3})+) pageviews \/ month$/,
        );
        if (match) count = Number(match[1]!.replaceAll('.', ''));
      }
      if (key === 'nord') {
        const cap = label.match(/^([1-9]\d*)(k|M) pageviews per month$/);
        if (cap) count = Number(cap[1]) * (cap[2] === 'k' ? 1000 : 1_000_000);
      }
      if (key === 'jtd') {
        const cap = label.match(/^Up To ([1-9]\d{0,2}(?:,\d{3})+) Monthly Views$/);
        if (cap) count = Number(cap[1]!.replaceAll(',', ''));
      }
      if (key === 'jtd-computers') {
        const cap = label.match(/^Up To ([1-9]\d*) Computers$/);
        if (cap) count = Number(cap[1]);
      }
      if (key === 'mass') {
        const range = label.match(/^(\d+)[–-](\d+) people$/);
        if (range && Number(range[1]) <= need) count = Number(range[2]);
        if (label === '1 Person') count = 1;
        if (label === 'Up to 5 people') count = 5;
      }
      if (key === 'domicile') {
        const cap = label.match(/^([1-9]\d{0,2}(?: \d{3})+) visitors$/);
        if (cap) count = Number(cap[1]!.replaceAll(' ', ''));
      }
      if (key === 'fort' || key === 'dopestype') {
        const match = label.match(
          key === 'fort' ? /^(\d+)(K|M) Pageviews per Month$/ : /^(\d+)(K|M) monthly visitors$/,
        );
        if (match) count = Number(match[1]) * (match[2] === 'K' ? 1000 : 1_000_000);
      }
      return count && Number.isSafeInteger(count) && count >= need ? [{ label, count }] : [];
    })
    .sort((a, b) => a.count - b.count)[0];
}
function store(font: Font) {
  const key = font.id.split(':')[1]!;
  const entry = stores[key];
  ensure(
    entry && entry.origin === new URL(font.url).origin && entry.families.includes(font.family),
    'Unknown Fontdue storefront.',
  );
  return { key, ...entry };
}
async function openPage(page: Page, font: Font) {
  const config = store(font);
  await page.goto(font.url, { waitUntil: 'load', timeout: 25_000 });
  const current = new URL(page.url());
  ensure(
    current.origin === config.origin &&
      current.pathname.replace(/\/$/, '') === new URL(font.url).pathname,
    'Check the redirected product page.',
  );
  const reject = page
    .getByRole('button', { name: /^(Reject All|Necessary only)$/i })
    .filter({ visible: true })
    .first();
  await page.addLocatorHandler(reject, () => reject.click(), { noWaitAfter: true, times: 1 });
  const buy = page.locator('button.buy-button:visible');
  await buy.first().waitFor();
  const dialog = page.locator('[role="dialog"].store-modal__container__container:visible');
  // Some sites render a static button while their store code is still loading.
  await buy.first().click();
  if (!(await dialog.isVisible())) {
    await dialog.waitFor({ timeout: 2300 }).catch(() => {});
    if (!(await dialog.isVisible())) await buy.first().click();
  }
  await dialog.locator('.store-modal__license-selection__license-button').first().waitFor();
  return dialog;
}

async function choicesOf(dialog: Locator, font: Font) {
  const buttons = dialog.locator(
    [
      'button.store-modal__family-button__button[aria-pressed]',
      'button.store-modal__family__style-button[aria-pressed]',
      'button.store-modal__family__bundle-button[aria-pressed]',
    ].join(','),
  );
  await buttons.first().waitFor();
  const names = await buttons.evaluateAll((nodes) =>
    nodes.map((n) => {
      if (n.matches('.store-modal__family__style-button')) {
        const family = n
          .closest('.store-modal__family__container')
          ?.querySelector('.store-modal__family-button__name')
          ?.textContent?.trim()
          .replace(/ Family$/, '');
        const style = n.querySelector('.store-modal__style-button__style-name')?.textContent?.trim();
        return family && style ? family + ' ' + style : '';
      }
      const parts = (n as HTMLElement).innerText.trim().split('\n');
      return (
        (n.classList.contains('store-modal__family__bundle-button') ? parts[1] : parts[0])?.trim() ?? ''
      );
    }),
  );
  const valid = names.map((name) =>
    normalize(name).startsWith(normalize(font.family) + ' ') &&
    !/\b(?:demo|trial|sample|free test)\b/i.test(name)
      ? name
      : '',
  );
  ensure(valid.some(Boolean), 'Confirm the exact family at the seller.');
  return { buttons, names: valid };
}
export function fontdueOptions(base: Plan) {
  return inShop(base, async (page) => {
    const { names } = await choicesOf(await openPage(page, base.font!), base.font!);
    return { ...base, options: { styles: names.filter(Boolean) } };
  });
}
export async function planFontdue(request: Purchase, font: Font): Promise<Plan> {
  const config = store(font);
  const base: Plan = {
    request,
    font,
    status: 'manual_review',
    actionUrl: font.url,
    notes: font.notes,
    message: 'Review the web license at the seller.',
  };
  if (config.key === 'mass' && Number(request.employees) > 300)
    return { ...base, message: 'Ask Mass-Driver for a custom quote above 300 staff.' };
  const fields = {
    styles: 'Exact styles or package',
    licensee: 'Legal name of the licensee',
    domain: 'Website domain',
    role: 'Is the buyer the licensee or buying for a client?',
    employees: 'Total company size',
    monthlyPageviews: 'Monthly pageviews',
    monthlyVisitors: 'Monthly visitors',
    monthlyViews: 'Monthly views as defined by the seller',
  };
  if (config.key === 'jockey' && Number(request.employees) > 250)
    return { ...base, message: 'Ask Typejockeys for a quote above 250 staff.' };
  const duration = config.durationChoices?.find((d) => same(d, request.licenseTerm ?? ''));
  if (request.licenseTerm && !duration)
    return {
      ...base,
      message:
        'This term is not available through the cart. Confirm the requested duration directly with the foundry.',
    };
  const questions: NonNullable<Plan['questions']> = (
    ['styles', 'licensee', 'domain', 'role', config.metric] as const
  )
    .filter((k) => !request[k])
    .map((field) => ({
      field,
      prompt: fields[field],
      ...(field === 'role' ? { choices: ['self', 'client'] } : {}),
    }));
  if (config.durationChoices && !duration)
    questions.push({
      field: 'licenseTerm',
      prompt: 'License duration',
      choices: config.durationChoices,
    });
  if (config.hasDesktopTier && request.desktopComputers === undefined)
    questions.push({
      field: 'desktopComputers',
      prompt:
        'Number of desktop computers in the bundle. Enter zero if no desktop installation is planned.',
    });
  if (questions.length)
    return {
      ...base,
      status: 'needs_info',
      questions,
      message: 'Choose the web coverage and who will hold the license.',
    };
  if (!request.prepareCart)
    return {
      ...base,
      status: 'ready_to_prepare',
      message: 'Prepare a shareable cart. Confirm licensee and billing details at checkout.',
    };
  return inShop(base, async (page) => {
    const dialog = await openPage(page, font);
    const owner = dialog.getByRole('button', {
      name: request.role === 'client' ? 'Your client' : 'Yourself',
      exact: true,
    });
    await owner.click();
    ensure(
      (await owner.getAttribute('aria-pressed')) === 'true',
      'The cart did not confirm the buyer’s role.',
    );
    const licenses = dialog.locator('button.store-modal__license-selection__license-button');
    const selected = licenses.filter({ has: page.getByText(config.license, { exact: true }) });
    if ((await selected.getAttribute('aria-pressed')) !== 'true')
      await selected.getByText(config.license, { exact: true }).click();
    // Bind each pricing dimension independently and verify every one again in the cart.
    const dimensions = new Map<string, string>();
    async function select(label: string, target: string | { key: string; amount: number }) {
      const field = selected.locator(`select[aria-label="${label}"]`);
      ensure((await field.count()) === 1, 'The store changed its pricing metric.');
      const options = await field.locator('option').allTextContents();
      const choice =
        typeof target === 'string' ? target : storeTier(target.key, options, target.amount)?.label;
      ensure(
        choice && options.filter((o) => o === choice).length === 1,
        'No confirmed tier covers this usage. Ask the foundry for a quote.',
      );
      await field.selectOption({ label: choice });
      dimensions.set(label, choice);
    }
    await select(config.variable, { key: config.key, amount: request[config.metric]! });
    if (config.key === 'latin') {
      const shown = selected.locator('..').locator('.store-modal__license-selection__description');
      ensure(
        duration === 'Annual' && (await shown.innerText()).trim() === 'License: Annual',
        'The web term changed. Confirm renewal at the seller.',
      );
    }
    if (config.key === 'identity') {
      await select('License Duration', duration!);
      await select('Domain', '1 Domain');
    }
    if (config.key === 'nord') await select('Domain', '1 domain');
    if (config.hasDesktopTier)
      await select('Desktop License', { key: 'jtd-computers', amount: request.desktopComputers! });
    ensure(
      (await selected.locator('select').count()) === dimensions.size,
      'Extra license options require manual review.',
    );
    for (const other of await licenses.all()) {
      if ((await other.getAttribute('aria-pressed')) !== 'true') continue;
      const label = (await other.innerText()).split('\n')[0]!;
      if (label === config.license) continue;
      ensure(
        ['Desktop', 'Desktop License', 'Standard'].includes(label),
        'An unrecognized license is preselected. Check with the seller.',
      );
      await other.getByText(label, { exact: true }).click();
    }
    const active = await licenses.evaluateAll((nodes) =>
      nodes
        .filter((n) => n.getAttribute('aria-pressed') === 'true')
        .map((n) => (n as HTMLElement).innerText.split('\n')[0]),
    );
    ensure(
      active.length === 1 && active[0] === config.license,
      'Unexpected licenses selected. Review the cart with the seller.',
    );
    const { buttons, names } = await choicesOf(dialog, font);
    const wanted = request.styles!.map((s) =>
      names.flatMap((name, i) => (same(name, s) || same(name, font.family + ' ' + s) ? [i] : [])),
    );
    const rows = wanted.flat();
    if (wanted.some((matches) => matches.length !== 1) || new Set(rows).size !== rows.length)
      return {
        ...base,
        status: 'needs_info',
        message: 'Use the exact style or package names from this shop.',
        questions: [
          { field: 'styles', prompt: 'Choose styles or packages', choices: names.filter(Boolean) },
        ],
      };
    for (const index of rows) {
      await buttons.nth(index).click();
      ensure(
        (await buttons.nth(index).getAttribute('aria-pressed')) === 'true',
        'Check the selected styles at the seller.',
      );
    }
    const add = dialog.getByRole('button', { name: 'Add to cart', exact: true });
    await dialog
      .getByText(/Calculating price/i)
      .first()
      .waitFor({ state: 'hidden' });
    // Keyboard activation handles layouts where the sticky checkout bar overlaps the modal.
    await add.focus();
    ensure(await add.isEnabled(), 'Wait for the seller’s selection to finish pricing.');
    await add.press('Enter');
    const cart = dialog.locator('.cart-item:visible');
    await cart.first().waitFor();
    const lines = await cart.locator('.cart-item__name').allInnerTexts();
    ensure(
      lines.length === rows.length &&
        rows.every(
          (i) =>
            lines.filter(
              (s) =>
                same(s, names[i]!) ||
                (config.key === 'fort' &&
                  names[i] === font.family + ' Collection' &&
                  same(s, font.family)),
            ).length === 1,
        ),
      'Cart changed the selected items. Review it at the seller.',
    );
    for (const item of await cart.all()) {
      const license = item.locator('.cart-item__license');
      ensure(
        (await license.count()) === 1 &&
          (await license.locator('button').first().getAttribute('aria-label')) ===
            'Remove ' + config.license + ' license',
        'An additional or different license appeared in the cart.',
      );
      ensure(
        (await license.locator('select').count()) === dimensions.size,
        'Cart options changed. Check the seller’s terms.',
      );
      for (const [label, choice] of dimensions) {
        const field = license.locator(`select[aria-label="${label}"]`);
        ensure(
          (await field.evaluate((n) => (n as HTMLSelectElement).selectedOptions[0]?.text)) === choice,
          'The cart tier no longer matches the request.',
        );
      }
    }
    const subtotal = (
      await dialog.locator('[data-line="subtotal"] .price[data-loading="false"]').innerText()
    ).trim();
    const check = subtotal.match(/^([€$])([\d,]+)\.(\d\d)$/);
    ensure(check, 'Review the price in the shop.');
    const amount = Number(check[2]!.replaceAll(',', '') + check[3]);
    ensure(Number.isSafeInteger(amount) && amount > 0, 'Review the price in the shop.');
    await dialog.getByText('Share cart', { exact: true }).click();
    const url = new URL(await dialog.locator('input.cart__share-url-input').inputValue());
    ensure(
      [config.origin, config.cartOrigin].includes(url.origin) &&
        /^\/shared-cart\/[a-zA-Z0-9_-]+$/.test(url.pathname) &&
        !url.search &&
        !url.hash &&
        !url.username &&
        !url.password,
      'The seller did not provide a recognized cart link.',
    );
    return {
      ...base,
      status: 'checkout_ready',
      actionUrl: url.href,
      message: 'Shareable cart prepared. Recheck currency, license owner and final tax at the seller.',
      offer: {
        lines,
        coverage: [
          config.license,
          ...dimensions.values(),
          ...(config.key === 'latin' ? ['Annual'] : []),
        ].join(' · '),
        checkedAt: today(),
        tax: 'at_checkout',
        displaySubtotal: subtotal,
        ...(check[1] === '€' ? { subtotal: { currency: 'EUR', amount } } : {}),
      },
    };
  });
}
