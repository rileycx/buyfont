import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { zipSync, unzipSync, strFromU8 } from 'fflate';
import { AxeBuilder } from '@axe-core/playwright';

async function download(page: Page) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download ZIP' }).first().click();
  const file = await waiting;
  expect(file.suggestedFilename()).toMatch(/^buyfont-[a-f0-9]{8}\.zip$/);
  return unzipSync(await readFile(await file.path()));
}
async function search(page: Page, text: string) {
  await page.goto('/');
  await page.getByRole('searchbox').fill(text);
  await page.getByRole('button', { name: 'Find font' }).click();
}
test('select styles in the open web kit and verify the actual archive', async ({ page }) => {
  await search(page, 'Buy Instrument Serif');
  await expect(page.getByRole('heading', { name: 'Instrument Serif' })).toBeVisible();
  await page.getByRole('button', { name: '400 Regular italic' }).click();
  await expect(page.getByText('2 WOFF2 files', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Get web kit' }).click();
  await expect(page.getByRole('heading', { name: 'Web kit ready' })).toBeVisible();
  const files = await download(page);
  expect(Object.keys(files).sort()).toEqual([
    'LICENSE.txt',
    'fonts.css',
    'instrument-serif-latin-400-italic.woff2',
    'instrument-serif-latin-400-normal.woff2',
    'manifest.json',
    'source.json',
  ]);
  expect(strFromU8(files['fonts.css']!)).toContain('font-style: italic');
  expect(strFromU8(files['LICENSE.txt']!)).toContain('OPEN FONT LICENSE');
  expect(JSON.parse(strFromU8(files['manifest.json']!)).location).toBeUndefined();
  await page.locator('main').getByRole('link', { name: 'License library' }).click();
  await expect(page.getByText('Open license').first()).toBeVisible();
});
test('identify a local file, choose a family, and get a variable web kit', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Identify a font' }).click();
  await page.getByLabel('Choose a file').setInputFiles('dist/assets/inter.woff2');
  await expect(page.getByText('100–900 variable', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /Inter 100/ }).click();
  await page.getByRole('button', { name: 'Variable 100–900' }).click();
  await page.getByRole('button', { name: 'Get web kit' }).click();
  const zip = await download(page);
  expect(strFromU8(zip['fonts.css']!)).toContain('font-weight: 100 900');
});
test('static CSS discovery does not navigate or fetch its content', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:')) requests.push(r.url());
  });
  await page.goto('/#identify');
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'app.css',
    mimeType: 'text/css',
    buffer: Buffer.from(
      '@import "https://example.test/private"; body{font-family: "ABC Diatype", serif;font-weight:700}',
    ),
  });
  await expect(page.getByText('ABC Diatype', { exact: true })).toBeVisible();
  expect(requests).toEqual([]);
});
test('an enterprise web request stops for a quote without preparing a cart', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /ABC Diatype/ }).click();
  await page.getByLabel('Styles or package').fill('Regular');
  await page.getByLabel('License owner').fill('Example');
  await page.getByLabel('Website', { exact: true }).fill('example.org');
  await page.getByLabel('A client').check();
  await page.getByLabel('Company size', { exact: true }).fill('50');
  await page.getByLabel('Yes', { exact: true }).check();
  await page.getByRole('button', { name: 'Prepare cart' }).click();
  await expect(page.getByText(/Ask Dinamo for enterprise/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open seller' })).toHaveAttribute(
    'href',
    'https://abcdinamo.com/contact',
  );
  await expect(page.getByRole('button', { name: /Approve/ })).toHaveCount(0);
});
test('review presents amount, owner, and term before a simulated purchase', async ({ page }) => {
  await page.goto('/#demo');
  const approve = page.getByRole('button', { name: 'Approve simulation' });
  await expect(approve).toBeVisible();
  await expect(page.locator('.amount')).toContainText('64.80');
  await expect(page.getByText('Example Studio', { exact: true })).toBeVisible();
  await expect(page.getByText('Renewal', { exact: true })).toBeVisible();
  const url = page.url();
  await approve.click();
  await expect(page.getByRole('heading', { name: 'Demo complete' })).toBeVisible();
  await expect(approve).toHaveCount(0);
  const data = await download(page);
  expect(JSON.parse(strFromU8(data['order.json']!)).simulation).toBe(true);
  expect(strFromU8(data['receipt.txt']!)).toContain('SIMULATION');
  expect(strFromU8(data['fonts.css']!)).toContain('Instrument Serif');
  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(page.getByRole('heading', { name: 'Demo complete' })).toBeVisible();
});
test('decline stops a simulated checkout', async ({ page }) => {
  await page.goto('/#demo');
  await page.getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByRole('heading', { name: 'Order declined' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Download ZIP' })).toHaveCount(0);
});
test('unlisted shops stay in assisted review', async ({ page }) => {
  await search(page, 'https://shop.example/typefaces/test');
  await expect(page.getByText(/Unverified product page/)).toBeVisible();
  await page.getByText('Read the request').click();
  await expect(page.locator('.agent-note pre')).toContainText('review_checkout');
  await expect(page.getByRole('link', { name: 'Open seller' })).toHaveAttribute(
    'rel',
    'noreferrer noopener',
  );
});
test('buyer imports original documents and downloads a private unverified record', async ({
  page,
  browserName,
}) => {
  await page.goto('/#library');
  await page.getByRole('button', { name: 'Import license' }).click();
  const name = 'Private Family ' + browserName;
  for (const [key, val] of Object.entries({
    family: name,
    styles: 'Book',
    licensee: 'Example Studio',
    domain: 'example.org',
    source: 'https://seller.example/fonts/book',
    orderId: 'EX-11',
  })) {
    await page.locator('#' + key).fill(val);
  }
  for (const key of ['license', 'receipt'])
    await page.locator('#' + key).setInputFiles({
      name: 'original.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Test ' + key),
    });
  await page.getByRole('button', { name: 'Import records' }).click();
  const record = page.locator('details.record').filter({ hasText: name });
  await record.locator('summary').click();
  await expect(record).toContainText('unverified');
  const files = await download(page);
  expect(strFromU8(files['license.txt']!)).toBe('Test license');
  expect(strFromU8(files['receipt.txt']!)).toBe('Test receipt');
});
test('phone navigation opens and dismisses with Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('navigation')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation')).toBeHidden();
  await page.getByRole('button', { name: 'Next font specimen' }).click();
  await expect(page.getByRole('link', { name: 'Get Space Grotesk' })).toBeVisible();
});
for (const width of [320, 390, 768, 1440])
  test('no horizontal page overflow at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, expected] of [
      ['/', 'Commercial fonts'],
      ['/#agents', 'Connect your agent'],
      ['/#library', 'License library'],
      ['/#identify', 'Identify a font'],
      ['/#font/dinamo:diatype', 'License details'],
      ['/#font/open:inter', 'Build a web kit'],
      ['/#demo', 'Review your order'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: expected, exact: true })).toBeVisible();
      const overflow = await page.evaluate(async () => {
        await document.fonts.ready;
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(overflow, path).toBeLessThanOrEqual(1);
    }
  });
test('key routes have no WCAG A or AA findings in axe', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium');
  const results = [];
  for (const [path, expected] of [
    ['/', 'Commercial fonts'],
    ['/#agents', 'Connect your agent'],
    ['/#library', 'License library'],
    ['/#identify', 'Identify a font'],
    ['/#font/dinamo:diatype', 'License details'],
    ['/#font/open:inter', 'Build a web kit'],
    ['/#demo', 'Review your order'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: expected, exact: true })).toBeVisible();
    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    results.push(
      ...scan.violations.map((v) => ({
        path,
        id: v.id,
        targets: v.nodes.map((n) => n.target).slice(0, 3),
      })),
    );
  }
  expect(results).toEqual([]);
});

test('preview uses a real font, keeps typing local and saves only on request', async ({ page }) => {
  await page.goto('/#library');
  await expect(page.locator('.wait')).toHaveCount(0);
  const count = await page.locator('details.record').count();
  const sent: string[] = [];
  page.on('request', (r) => sent.push(r.postData() || ''));
  await page.goto('/#font/open:inter');
  const preview = page.getByLabel('Try the font');
  await expect(preview).toBeEnabled();
  await preview.fill('Confidential project letters');
  await page.getByRole('button', { name: 'Variable 100–900' }).click();
  const weight = page.getByRole('slider', { name: /Weight/ });
  await expect(weight).toBeVisible();
  await weight.press('End');
  await expect(preview).toBeEnabled();
  await expect(preview).toHaveCSS('font-weight', '900');
  await expect(preview).toHaveCSS('font-family', /BuyfontPreview/);
  await expect(preview).toHaveValue('Confidential project letters');
  expect(sent.every((d) => !d.includes('Confidential'))).toBe(true);
  await page.getByRole('link', { name: 'License library' }).click();
  await expect(page.locator('details.record')).toHaveCount(count);
});

test('website-only archive contains exactly the license, CSS and WOFF2', async ({ page }) => {
  await page.goto('/#font/open:instrument-serif');
  await page.getByRole('button', { name: 'Get web kit' }).click();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Website files' }).click();
  const zip = unzipSync(await readFile(await (await waiting).path()));
  expect(Object.keys(zip).sort()).toEqual([
    'LICENSE.txt',
    'fonts.css',
    'instrument-serif-latin-400-normal.woff2',
  ]);
  await expect(page.locator('.snippet').first()).toContainText('/fonts/fonts.css');
  await expect(page.locator('.snippet').last()).toContainText('"Instrument Serif"');
});

test('a saved project fills the correct license metric and can be removed separately', async ({
  page,
  browserName,
}) => {
  const name = 'studio-' + browserName;
  await page.goto('/#library');
  await page.getByText('Saved projects', { exact: false }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill(name);
  await page.getByLabel('Website', { exact: true }).fill('sample.example');
  await page.getByLabel('License owner').fill('Studio Example');
  await page.getByLabel('Monthly pageviews').fill('45678');
  await page.getByLabel('Monthly unique visitors').fill('12345');
  await page.getByLabel('Company size').fill('14');
  await page.getByLabel('Buying for').selectOption('client');
  await page.getByLabel(/publicly traded/).selectOption('no');
  await page.getByRole('button', { name: 'Save project' }).click();
  await expect(page.getByRole('status')).toContainText('Saved ' + name);
  for (const [id, metric, value] of [
    ['foundry:klim:soehne', 'monthlyPageviews', '45678'],
    ['foundry:commercial:druk:druk_wide', 'monthlyVisitors', '12345'],
    ['dinamo:diatype', 'employees', '14'],
  ] as const) {
    await page.goto('/#font/' + id);
    await page.getByLabel('Saved project', { exact: true }).selectOption(name);
    await expect(page.getByLabel('License owner')).toHaveValue('Studio Example');
    await expect(page.getByLabel('Website', { exact: true })).toHaveValue('sample.example');
    await expect(page.locator('#' + metric)).toHaveValue(value);
    if (metric === 'employees') {
      await expect(page.getByLabel('A client')).toBeChecked();
      await expect(page.getByLabel('No', { exact: true })).toBeChecked();
    }
  }
  await page.goto('/#library');
  await page.getByText('Saved projects', { exact: false }).click();
  const saved = page.locator('.project-line').filter({ hasText: name });
  await saved.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Buying for')).toHaveValue('client');
  await expect(page.getByLabel(/publicly traded/)).toHaveValue('no');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await saved.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('button', { name: 'Remove project' }).click();
  await expect(page.getByRole('status')).toContainText('Removed the saved project');
});

test('seller ZIP works on a phone and missing proof can be added without starting over', async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/#library');
  await page.getByRole('button', { name: 'Import license' }).click();
  const family = 'Archive ' + browserName;
  for (const [key, val] of Object.entries({
    family,
    styles: 'Bold',
    licensee: 'Example Studio',
    domain: 'example.org',
    source: 'https://seller.example/fonts/book',
    orderId: 'EX-11',
  })) {
    await page.locator('#' + key).fill(val);
  }
  await page.getByLabel('Seller ZIP').setInputFiles({
    name: 'My ZIP.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({
        'Web Licence.txt': Buffer.from('Terms'),
        'Web/Söhne Buch.woff2': await readFile('dist/assets/instrument.woff2'),
      }),
    ),
  });
  await page.getByRole('button', { name: 'Import records' }).click();
  await expect(page.getByText(/Attach the original receipt/)).toBeVisible();
  await page
    .locator('#receipt')
    .setInputFiles({ name: 'Receipt.txt', mimeType: 'text/plain', buffer: Buffer.from('My receipt') });
  await expect(page.locator('#family')).toHaveValue(family);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Import records' }).click();
  const record = page.locator('details.record').filter({ hasText: family });
  await record.locator('summary').click();
  await expect(record).toContainText('unverified');
  const files = await download(page);
  expect(strFromU8(files['receipt.txt']!)).toBe('My receipt');
  expect(strFromU8(files['license.txt']!)).toBe('Terms');
  expect(files['Söhne Buch.woff2']).toBeTruthy();
});

test('reopen an offline kit and switch the saved specimen without requesting a second download', async ({
  page,
}) => {
  await search(page, 'Instrument Serif');
  await page.getByRole('button', { name: '400 Regular italic' }).click();
  await page.getByRole('button', { name: 'Get web kit' }).click();
  await page.locator('main').getByRole('link', { name: 'License library' }).click();
  const saved = page.locator('details.record').filter({ hasText: 'Instrument Serif' }).first();
  await saved.locator('summary').click();
  await page.setViewportSize({ width: 320, height: 844 });
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST') requests.push(new URL(r.url()).pathname);
  });
  await saved.getByRole('link', { name: 'Try saved files' }).click();
  await expect(page.getByRole('heading', { name: 'Instrument Serif' })).toBeVisible();
  await expect(page.locator('#sample')).toBeEnabled();
  await page.locator('#sample').fill('Title test');
  const second = page.waitForResponse((r) => r.url().endsWith('/api/face'));
  await page.getByLabel('Preview style and subset').selectOption('1');
  expect(await (await second).body()).toEqual(await readFile('dist/assets/instrument-italic.woff2'));
  await expect(page.locator('#sample')).toBeEnabled();
  await expect(page.locator('#sample')).toHaveValue('Title test');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(requests).toEqual(['/api/website', '/api/face', '/api/face']);
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Website files' }).click();
  const zip = unzipSync(await readFile(await (await wait).path()));
  expect(Object.keys(zip)).toHaveLength(4);
  expect(zip['manifest.json']).toBeUndefined();
});

test('library search and the pre-cart warning respect both the named owner and site', async ({
  page,
  browserName,
}) => {
  await page.goto('/#library');
  await page.getByRole('button', { name: 'Import license' }).click();
  const orderId = 'OLD-' + browserName;
  for (const [key, value] of Object.entries({
    family: 'ABC Diatype',
    styles: 'Bold',
    licensee: 'Café Studio',
    domain: 'cafe.example',
    source: 'https://abcdinamo.com/typefaces/diatype',
    orderId,
  }))
    await page.locator('#' + key).fill(value);
  await page.locator('#bundle').setInputFiles({
    name: 'Original.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({
        'Invoice.txt': Buffer.from(orderId),
        'Web License.txt': Buffer.from('Test license'),
      }),
    ),
  });
  await page.getByRole('button', { name: 'Import records' }).click();
  const field = page.getByLabel('Search your library');
  await expect(page.getByRole('button', { name: 'Import license' })).toBeVisible();
  await field.fill('cafe ' + orderId + ' diatype');
  await expect(page.locator('details.record')).toHaveCount(1);
  await field.fill('unrelated project');
  await expect(page.getByText('No matching records.')).toBeVisible();
  await page.goto('/#font/dinamo%3Adiatype');
  await page.locator('#licensee').fill('Café Studio');
  await page.locator('#domain').fill('cafe.example');
  const previous = page.getByText('Check your existing license first');
  await expect(previous).toBeVisible();
  await expect(page.locator('.notice').filter({ hasText: orderId })).toBeVisible();
  await expect(page.getByRole('link', { name: 'View in library' })).toHaveAttribute(
    'href',
    '#library/ABC%20Diatype',
  );
  const find = page.waitForResponse((r) => r.url().endsWith('/api/previous'));
  await page.locator('#licensee').fill('Different client');
  expect(await (await find).json()).toEqual([]);
  await expect(previous).toHaveCount(0);
});

test('cart forms show duration or computer choices only where needed', async ({ page }) => {
  await search(page, 'Recoleta Basic Regular');
  await expect(page.getByRole('heading', { name: 'Recoleta', exact: true })).toBeVisible();
  await expect(page.getByLabel('License duration')).toHaveValue('');
  await page.getByLabel('License duration').selectOption('Annual');
  await expect(page.getByLabel('Monthly pageviews')).toBeVisible();
  await expect(page.getByLabel('Desktop computers')).toHaveCount(0);
  await page.goto('/#font/foundry%3Ajtd%3Aoculi');
  await expect(page.getByLabel('Monthly views')).toBeVisible();
  const computers = page.getByLabel('Desktop computers');
  await computers.fill('0');
  expect(await computers.evaluate((n) => (n as HTMLInputElement).checkValidity())).toBe(true);
  await expect(page.getByLabel('Monthly pageviews')).toHaveCount(0);
  await expect(page.getByLabel('License duration')).toHaveCount(0);
});
test('a seller quote draft stays local, editable and separate from the agent request', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 820 });
  const external: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:')) external.push(r.url());
  });
  await search(page, 'https://foundry.example/products/rose?utm_source=client');
  await page.getByRole('button', { name: 'Ask for a quote' }).click();
  const subject = page.getByRole('textbox', { name: 'Subject' });
  const body = page.getByRole('textbox', { name: 'Message' });
  await expect(subject).toHaveValue('License quote for a website');
  await expect(body).toHaveValue(/products\/rose/);
  expect(await body.inputValue()).not.toContain('utm_source');
  expect(await body.inputValue()).not.toContain('review_checkout');
  await body.fill('A separate message for the seller');
  await page.getByRole('button', { name: 'For your agent' }).click();
  await page.getByText('Read the request').click();
  await expect(page.locator('.agent-note pre')).not.toContainText('A separate message');
  await page.getByRole('button', { name: 'Ask for a quote' }).click();
  await expect(body).toHaveValue('A separate message for the seller');
  await expect(page.getByRole('button', { name: 'Copy message' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  expect(external).toEqual([]);
});
test('multi-file inspection separates identical bytes, fallbacks and private information', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 840 });
  await search(page, 'Instrument Serif');
  await page.getByRole('button', { name: 'Get web kit' }).click();
  await expect(page.getByRole('heading', { name: 'Web kit ready' })).toBeVisible();
  await page.goto('/#identify');
  await page.getByLabel('Choose a file').setInputFiles([
    {
      name: 'site-internal.css',
      mimeType: 'text/css',
      buffer: Buffer.from(
        'p{font-family:"Instrument Serif",Georgia,serif} h1{font-family:Trade; font-weight:700}',
      ),
    },
    {
      name: 'private-original.woff2',
      mimeType: 'font/woff2',
      buffer: await readFile('dist/assets/instrument.woff2'),
    },
  ]);
  await expect(page.getByText('Identical file', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Only listed as a fallback.', { exact: false })).toBeVisible();
  await page.getByText('Read the request').click();
  const copied = await page.locator('.agent-note pre').innerText();
  expect(copied).toContain('Instrument Serif');
  expect(copied).toContain('Trade');
  expect(copied).not.toContain('Georgia');
  expect(copied).not.toContain('private-original');
  expect(copied).not.toContain('site-internal');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('link', { name: 'Try saved files' }).first().click();
  await expect(page.getByRole('heading', { name: 'Instrument Serif' })).toBeVisible();
});
test('a file selection carries exact styles into a kit and an unconfirmed weight into a seller draft', async ({
  page,
}) => {
  await page.goto('/#identify');
  await page.getByLabel('Choose a file').setInputFiles({
    name: 'private.css',
    mimeType: 'text/css',
    buffer: Buffer.from(
      'p {font-family:"Instrument Serif";font-style:italic;font-weight:400} h1 {font-family:Suisse Intl;font-weight:500}',
    ),
  });
  await page.getByRole('link', { name: /Instrument Serif/ }).click();
  await expect(page.getByRole('button', { name: '400 Regular italic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: '400 Regular', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.getByRole('link', { name: 'Back to files' }).click();
  await page.getByRole('link', { name: /Suisse Intl/ }).click();
  await page.getByRole('button', { name: 'Ask for a quote' }).click();
  await expect(page.getByRole('textbox', { name: 'Message' })).toHaveValue(
    /500.*confirm the matching styles/,
  );
  expect(page.url()).not.toContain('private.css');
  await page.getByRole('link', { name: 'Back to files' }).first().click();
  await expect(page.getByRole('link', { name: /Instrument Serif/ })).toBeVisible();
});
test('agent setup offers versioned installs and the local server configuration', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/#agents');
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const setup = page.locator('article.setup');
  await expect(setup.locator('pre')).toContainText(
    'codex plugin marketplace add rileycx/buyfont --ref v' + version,
  );
  await expect(setup.locator('pre')).toContainText('codex plugin add buyfont@buyfont-tools');
  await setup.getByRole('button', { name: 'Claude Code' }).click();
  await expect(setup.locator('pre')).toHaveText(
    'claude plugin install buyfont --marketplace rileycx/buyfont#v' + version,
  );
  await setup.getByRole('button', { name: 'Other' }).click();
  await expect(setup.locator('pre')).toContainText('mcpServers');
  const config = JSON.parse(await setup.locator('pre').innerText());
  expect(config.mcpServers.buyfont.args.at(-1)).toBe('mcp');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('a related edition requires confirmation and a Lineto selection has no payment action', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await search(page, 'Circular Std');
  await expect(page.getByRole('heading', { name: 'Choose a listing' })).toBeVisible();
  await page.getByRole('link', { name: /Circular Lineto/ }).click();
  await expect(page.getByText(/confirm the exact edition/i)).toBeVisible();
  await expect(page.getByLabel('Monthly pageviews')).toBeVisible();
  await expect(page.getByLabel('Desktop computers')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Prepare cart' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check selection' })).toBeVisible();
});
test('individual seller selections retain their usage and can be edited without a purchase', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 920 });
  await search(page, 'Forma DJR');
  const link = 'https://djr.com/forma#buy';
  await page.route('**/api/options', (route) =>
    route.fulfill({ json: { options: { styles: ['Forma DJR Starter Pack', 'Forma DJR Regular'] } } }),
  );
  await page.getByRole('button', { name: 'Choose styles' }).click();
  await page.getByLabel('Forma DJR Regular', { exact: true }).check();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByLabel('License owner').fill('Example Studio');
  await page.getByLabel('Website', { exact: true }).fill('example.org');
  await page.getByLabel('Monthly unique visitors').fill('14000');
  await page.getByLabel('Desktop computers').fill('0');
  let request;
  await page.route('**/api/plan', (route) => {
    request = route.request().postDataJSON();
    return route.fulfill({
      json: {
        request,
        status: 'manual_review',
        message: 'Check the final tax and total at checkout.',
        actionUrl: link,
        font: {
          id: 'foundry:djr:forma',
          family: 'Forma DJR',
          seller: 'DJR',
          source: 'foundry',
          url: link,
          metric: 'monthlyVisitors',
          hasDesktopTier: true,
        },
        selection: {
          lines: ['Forma DJR Regular · Micro, Text, Deck, Display, Banner · $50 per style'],
          tier: 'Mini',
          coverage: '15,000 monthly unique visitors and 3 workstations',
        },
        task: 'Check the final checkout.',
        inquiry: { subject: 'Quote', body: 'Confirm the rights.' },
      },
    });
  });
  await page.getByRole('button', { name: 'Check selection' }).click();
  await expect(page.getByRole('heading', { name: 'Check your selection' })).toBeVisible();
  expect(request).toMatchObject({
    styles: ['Forma DJR Regular'],
    monthlyVisitors: 14000,
    desktopComputers: 0,
    prepareCart: false,
  });
  await expect(page.getByText('Example Studio', { exact: true })).toBeVisible();
  await expect(page.getByText('Mini', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open seller/ })).toHaveAttribute('href', link);
  await expect(page.getByRole('button', { name: /Pay|Approve|Prepare cart/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await page.getByRole('button', { name: 'Edit details' }).click();
  await expect(page.getByLabel('Desktop computers')).toHaveValue('0');
  await expect(page.getByLabel('Styles or package')).toHaveValue('Forma DJR Regular');
});

test('one review shows the exact owner and total, with no preselected wallet', async ({ page }) => {
  const id = 'bb7affac-5210-4721-ba47-8535d3c8dcfa';
  const terms = JSON.parse(await readFile('examples/terms.json', 'utf8'));
  const choices = ['Company wallet ending 0123', 'Personal wallet ending 4567'];
  const pending = {
    id,
    phase: 'pending',
    channel: 'agent',
    quote: { terms: { ...terms, paymentLabel: 'Awaiting buyer selection' } },
    paymentChoices: choices,
    deadline: new Date(Date.now() + 600000).toISOString(),
  };
  let decision;
  await page.route('**/api/review', (route) => route.fulfill({ json: pending }));
  await page.route('**/api/decision', (route) => {
    decision = route.request().postDataJSON();
    return route.fulfill({
      json: {
        ...pending,
        phase: 'approved',
        paymentChoices: undefined,
        quote: { terms: { ...terms, paymentLabel: choices[1] } },
      },
    });
  });
  await page.setViewportSize({ width: 320, height: 960 });
  await page.goto('/#review/' + id);
  await expect(page.getByRole('heading', { name: 'Review your order' })).toBeVisible();
  await expect(page.getByText('Example Studio', { exact: true })).toBeVisible();
  const approve = page.getByRole('button', { name: /Approve .*87\.50/ });
  await expect(approve).toBeDisabled();
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Decline' })).toBeEnabled();
  await page.getByRole('radio', { name: choices[1] }).check();
  await expect(approve).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  expect(decision).toBeUndefined();
  await approve.click();
  await expect(page.getByRole('heading', { name: 'Approved for your agent' })).toBeVisible();
  expect(decision).toEqual({ id, approved: true, paymentChoice: choices[1] });
  await expect(page.getByText(choices[1]!, { exact: true })).toBeVisible();
  await expect(page.getByText(choices[0]!, { exact: true })).toHaveCount(0);
});

test('paste bare design styles, check the weight and return to the same private CSS', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const outside: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('private.example')) outside.push(r.url());
  });
  await page.goto('/#identify');
  await page.getByRole('button', { name: 'Paste CSS' }).click();
  const input = page.getByLabel('CSS from your design or website');
  const css =
    'font-family: "Inter", Arial, sans-serif;\nfont-weight: 700;\nbackground-image: url("https://private.example/studio");';
  await input.fill(css);
  await input.press('Control+Enter');
  const family = page.getByRole('link', { name: /Inter 700/ });
  await expect(family).toBeVisible();
  await expect(page.getByText(/only listed as a fallback/i)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await family.click();
  await expect(page.getByRole('button', { name: '700 Bold' })).toHaveAttribute('aria-pressed', 'true');
  expect(page.url()).not.toContain('private.example');
  await page.getByRole('link', { name: /Back to files/ }).click();
  await expect(input).toHaveValue(css);
  await expect(family).toBeVisible();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(input).toHaveValue('');
  await expect(family).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check CSS' })).toBeDisabled();
  expect(outside).toHaveLength(0);
});

test('a company plan keeps sharing explicit, a group request stays local', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await search(page, 'Suisse Intl');
  const plan = page.getByLabel('License plan');
  await expect(plan).toHaveValue('');
  const attempts: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/buy')) attempts.push('buy');
  });
  await page.getByLabel('Styles or package').fill('Regular');
  await page.getByLabel('License owner').fill('Example Studio');
  await page.getByLabel('Website', { exact: true }).fill('example.org');
  await plan.selectOption('company');
  const employees = page.getByLabel('Employees at the licensed company');
  await expect(employees).toHaveValue('');
  await employees.fill('26');
  const share = page.getByRole('group', { name: 'Include the Sharing Extension?' });
  await expect(share.locator(':checked')).toHaveCount(0);
  await share.getByLabel('No', { exact: true }).check();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Ask for a quote' }).click();
  const draft = page.getByRole('textbox', { name: 'Message' });
  await expect(draft).toHaveValue(/licensed company — 26[\s\S]*Sharing Extension — exclude/);
  await page.getByRole('button', { name: 'Discard draft and return to details' }).click();
  await expect(plan).toHaveValue('company');
  await expect(employees).toHaveValue('26');
  await plan.selectOption('personal');
  await expect(employees).toHaveCount(0);
  await expect(share).toHaveCount(0);
  await plan.selectOption('group');
  await expect(page.getByRole('button', { name: 'Prepare cart' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Draft group request' }).click();
  await expect(draft).toHaveValue(/Swiss Typefaces plan — group/);
  await expect(draft).not.toHaveValue(/26|Sharing Extension/);
  expect(attempts).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
test('get a quote from incomplete coverage details without visiting the seller', async ({ page }) => {
  await search(page, 'PP Neue Montreal');
  await expect(page.getByRole('button', { name: 'Check selection' })).toBeVisible();
  await expect(page.getByText(/Combine pageviews for the covered domains/)).toBeVisible();
  await page.getByLabel('Styles or package').fill('Bold');
  const emitted: string[] = [];
  const icon = new URL('/assets/clipboard-document.svg', page.url()).href;
  page.on('request', (r) => {
    if (r.method() !== 'GET' || r.url() !== icon) emitted.push(r.url());
  });
  await page.getByRole('button', { name: 'Ask for a quote' }).click();
  const msg = page.getByRole('textbox', { name: 'Message' });
  await expect(msg).toHaveValue(/Requested styles — Bold/);
  await expect(msg).not.toHaveValue(/Monthly pageviews|undefined|Website —/);
  expect(emitted).toEqual([]);
});

test('a link followed as soon as the home screen appears reaches its destination', async ({ page }) => {
  await page.addInitScript(() => {
    const follow = new MutationObserver(() => {
      const link = document.querySelector<HTMLAnchorElement>('nav a[href="#agents"]');
      if (!link) return;
      follow.disconnect();
      link.click();
    });
    follow.observe(document, { childList: true, subtree: true });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Connect your agent' })).toBeVisible();
});

test('switching clients clears company-specific pricing and sharing choices', async ({ page }) => {
  await page.route('**/api/profiles', (r) =>
    r.fulfill({
      json: [
        {
          name: 'next',
          details: { licensee: 'Another company', domain: 'second.example', employees: 988 },
        },
      ],
    }),
  );
  await page.goto('/#font/foundry:swiss:suisse:intl');
  const plan = page.getByLabel('License plan');
  await plan.selectOption('company');
  const headcount = page.getByLabel('Employees at the licensed company');
  await headcount.fill('25');
  await page.getByRole('radio', { name: 'Yes', exact: true }).check();
  await page.getByLabel('Saved project').selectOption('next');
  await expect(page.getByLabel('License owner')).toHaveValue('Another company');
  await expect(plan).toHaveValue('');
  await plan.selectOption('company');
  await expect(headcount).toHaveValue('');
  await expect(page.getByRole('radio', { name: 'Yes', exact: true })).not.toBeChecked();
  await expect(page.getByRole('radio', { name: 'No', exact: true })).not.toBeChecked();
});
