import { test, expect } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { AxeBuilder } from '@axe-core/playwright';

test('Figma popup selects exact styles and offers a local fallback if clipboard access is unavailable', async ({
  page,
  request,
  browserName,
}) => {
  const result = await request.get('/buyfont-figma.zip');
  expect(result.ok()).toBe(true);
  const files = unzipSync(await result.body());
  const external: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:')) external.push(r.url());
  });
  await page.setViewportSize({ width: 364, height: 488 });
  await page.route('**/plugin-fixture', (route) =>
    route.fulfill({ contentType: 'text/html', body: strFromU8(files['ui.html']!) }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    document.execCommand = () => false;
  });
  await page.goto('/plugin-fixture');
  await page.evaluate(() =>
    postMessage(
      {
        pluginMessage: {
          type: 'type-report',
          report: {
            textLayers: 3,
            missing: true,
            partial: false,
            range: false,
            faces: [
              { family: 'Inter', style: 'Bold', axes: { wght: 700 } },
              { family: 'Example Serif', style: 'Italic' },
              { family: 'Other', style: 'Light' },
            ],
          },
        },
      },
      '*',
    ),
  );
  await expect(page.getByRole('button', { name: 'Copy for agent' })).toBeDisabled();
  await expect(page.getByText(/missing in Figma/)).toBeVisible();
  await page.getByRole('checkbox', { name: /Inter Bold/ }).check();
  await page.getByRole('button', { name: 'Copy family name' }).click();
  const fallback = page.getByRole('textbox');
  await expect(fallback).toHaveValue('Inter');
  await page.getByRole('checkbox', { name: /Example Serif/ }).check();
  await expect(fallback).toHaveCount(0);
  await page.getByRole('button', { name: 'Copy 2 styles for agent' }).click();
  await expect(fallback).toHaveValue(/wght.*700.*Example Serif.*Italic/);
  await expect(fallback).not.toHaveValue(/Other/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  if (browserName === 'chromium') {
    const findings = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(findings.violations.map((v) => v.id)).toEqual([]);
  }
  await page.getByRole('button', { name: 'Select all' }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(3);
  await page.evaluate(() =>
    postMessage({ pluginMessage: { type: 'type-report', report: { textLayers: 0, faces: [] } } }, '*'),
  );
  await expect(page.getByText(/select text or a frame/i)).toBeVisible();
  await expect(fallback).toHaveCount(0);
  expect(external).toHaveLength(0);
});
