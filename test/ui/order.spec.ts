import { test, expect } from '@playwright/test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { askAgentReview, claimReview, reportOrder, collectOrder, inbox } from '../../dist/index.js';
import { serve } from '../../dist/http.js';
import { sample } from '../fixtures.js';

test('one buyer decision follows an agent from claim to filed documents without another click', async ({
  page,
}) => {
  const old = process.env.BUYFONT_HOME;
  const dir = await mkdtemp(join(tmpdir(), 'buyfont-assisted-'));
  process.env.BUYFONT_HOME = dir;
  const server = await serve({ reviewOnly: true });
  try {
    const terms = sample();
    const { id } = await askAgentReview(terms);
    await page.goto(server.reviewLink(id));
    await expect(page.locator('.top-total')).toContainText('87.50');
    await expect(page.locator('.top-total')).toContainText('Example Studio');
    await page.getByRole('button', { name: /Approve .*87\.50/ }).click();
    await expect(page.getByRole('button', { name: 'Withdraw approval' })).toBeVisible();
    let decisions = 0;
    page.on('request', (req) => {
      if (req.url().endsWith('/api/decision') || req.url().endsWith('/api/status')) decisions++;
    });
    await claimReview(id, terms);
    await expect(page.getByRole('heading', { name: 'Approval used' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Withdraw approval' })).toHaveCount(0);
    const reported = await reportOrder(id, { orderId: 'TEST-55', total: terms.total });
    await expect(page.getByRole('heading', { name: 'Order recorded' })).toBeVisible();
    const folder = await inbox(reported);
    await writeFile(
      join(folder, 'delivery.zip'),
      zipSync({
        'License.txt': Buffer.from('Original terms'),
        'Receipt.txt': Buffer.from('Receipt TEST-55'),
      }),
    );
    await collectOrder(id);
    await expect(page.getByRole('heading', { name: 'Documents saved' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download ZIP' })).toBeVisible();
    await expect(page.getByText('TEST-55')).toBeVisible();
    expect(decisions).toBe(0);
  } finally {
    server.close();
    if (old) process.env.BUYFONT_HOME = old;
    else delete process.env.BUYFONT_HOME;
    await rm(dir, { recursive: true, force: true });
  }
});
