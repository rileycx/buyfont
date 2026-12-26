/// <reference types="chrome" />
import { test, expect, chromium, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';

test('the extension archive uses temporary tab access and includes its assets and notices', async ({
  request,
}) => {
  const response = await request.get('/buyfont-chrome.zip');
  expect(response.ok()).toBe(true);
  const files = unzipSync(await response.body());
  const manifest = JSON.parse(Buffer.from(files['manifest.json']!).toString());
  expect(manifest.permissions.sort()).toEqual(['activeTab', 'scripting', 'storage']);
  expect(manifest.host_permissions).toBeUndefined();
  expect(manifest.content_scripts).toBeUndefined();
  expect(manifest.background).toBeUndefined();
  expect(manifest.content_security_policy.extension_pages).toContain("connect-src 'none'");
  expect(manifest.version).toBe(JSON.parse(await readFile('package.json', 'utf8')).version);
  expect(Object.keys(files).sort()).toEqual(
    [
      'manifest.json',
      'popup.js',
      'popup.css',
      'popup.html',
      'icon16.png',
      'icon32.png',
      'icon48.png',
      'icon128.png',
      'inter.woff2',
      'inter.LICENSE.txt',
      'preact.LICENSE.txt',
      'LICENSE.txt',
    ].sort(),
  );
});
test('selected CSS hints preselect an exact available style but never silently substitute', async ({
  page,
}) => {
  const show = async (weight: number, style: string) =>
    page.goto(
      '/#pick/' + encodeURIComponent(JSON.stringify({ family: 'Instrument Serif', weight, style })),
    );
  await show(400, 'italic');
  await expect(page.getByRole('button', { name: '400 Regular italic' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('button', { name: '400 Regular', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await show(900, 'oblique');
  await expect(page.getByText(/weight 900, oblique/)).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Weights and styles' }).locator('[aria-pressed="true"]'),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Get web kit' }).click();
  await expect(page.getByText('Choose a style and a character subset.')).toBeVisible();
});

async function popupText(helper: Page) {
  return helper.evaluate(
    () => chrome.extension.getViews({ type: 'popup' })[0]?.document.body.innerText ?? '',
  );
}
async function clickInPopup(helper: Page, label: string) {
  await helper.evaluate((label) => {
    const view = chrome.extension.getViews({ type: 'popup' })[0];
    const target = Array.from(view!.document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label),
    );
    if (!target) throw Error('Missing popup button ' + label);
    target.click();
  }, label);
}
test('Chrome popup reads the style of selected text and sends only the hint to Buyfont', async ({
  browserName,
  baseURL,
}) => {
  test.skip(browserName !== 'chromium', 'Chrome extension integration');
  const folder = await mkdtemp(join(tmpdir(), 'buyfont-picker-'));
  const files = unzipSync(await readFile('dist/buyfont-chrome.zip'));
  const manifest = JSON.parse(Buffer.from(files['manifest.json']!).toString());
  // Chrome does not grant activeTab for a scripted popup. Grant only the loopback test
  // page in an ephemeral copy. The distributed archive is tested independently above.
  manifest.host_permissions = ['http://127.0.0.1/*'];
  files['manifest.json'] = Buffer.from(JSON.stringify(manifest));
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(folder, name), bytes);
  const ctx = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + folder, '--load-extension=' + folder],
  });
  try {
    const page = ctx.pages()[0]!;
    await page.goto('chrome://extensions');
    const id = await page
      .locator('extensions-item')
      .filter({ hasText: 'Buyfont' })
      .first()
      .getAttribute('id');
    const helper = await ctx.newPage();
    await helper.goto('chrome-extension://' + id + '/popup.html');
    await expect(helper.getByRole('alert')).toBeVisible();
    await page.goto(baseURL!);
    await page.bringToFront();
    const open = () => helper.evaluate(() => chrome.action.openPopup());
    const close = () => helper.evaluate(() => chrome.extension.getViews({ type: 'popup' })[0]?.close());
    await open();
    await expect.poll(() => popupText(helper)).toContain('Connect Buyfont');
    await clickInPopup(helper, 'Connect to port');
    await expect.poll(() => popupText(helper)).toContain('Connected');
    await close();
    const sampleURL = baseURL + '/sample-page';
    await page.route(sampleURL, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<h1 style="font-family: Georgia">Other title</h1><p style="font:italic 400 20px &quot;Instrument Serif&quot;, Arial, serif">Private sample words</p>',
      }),
    );
    await page.goto(sampleURL);
    await expect(page.locator('p')).toHaveCSS('font-style', 'italic');
    await page.locator('p').selectText();
    await open();
    await expect.poll(() => popupText(helper)).toContain('Selected text');
    const popup = await popupText(helper);
    expect(popup).toContain('Instrument Serif');
    expect(popup).toContain('Italic');
    expect(popup).not.toContain('Private sample words');
    await helper.evaluate(() => {
      const view = chrome.extension.getViews({ type: 'popup' })[0]!;
      // Keep the test away from the user's clipboard.
      Object.defineProperty(view.navigator, 'clipboard', {
        value: {
          writeText: async (text: string) => {
            view.document.body.dataset.copy = text;
          },
        },
      });
    });
    await clickInPopup(helper, 'Copy for agent');
    const copied = await helper.evaluate(
      () => chrome.extension.getViews({ type: 'popup' })[0]?.document.body.dataset.copy,
    );
    expect(copied).toContain('Instrument Serif');
    expect(copied).not.toContain('Private sample words');
    expect(copied).not.toContain('127.0.0.1');
    const target = ctx.waitForEvent('page');
    await clickInPopup(helper, 'Find in Buyfont');
    const app = await target;
    await expect(app.getByRole('heading', { name: 'Instrument Serif' })).toBeVisible();
    await expect(app.getByRole('button', { name: '400 Regular italic' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(new URL(app.url()).origin).toEqual(baseURL);
    expect(decodeURIComponent(app.url())).not.toContain('Private sample words');
    expect(await helper.evaluate(() => chrome.storage.session.get())).toEqual({ origin: baseURL });
  } finally {
    await ctx.close();
    await rm(folder, { recursive: true, force: true });
  }
});
