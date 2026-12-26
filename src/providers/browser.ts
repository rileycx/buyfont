import type { Page } from 'playwright-core';
import { BuyfontError, type Plan } from '../types.js';

// A one-use, signed-out browser. No buyer credentials, checkout automation or cookies carried across requests.
export async function inShop(base: Plan, run: (page: Page) => Promise<Plan>): Promise<Plan> {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ headless: true }).catch(() => null);
  if (!browser)
    return {
      ...base,
      message:
        'Install Chromium with buyfont install-browser to prepare this cart, or continue at the seller.',
    };
  try {
    const page = await browser.newPage({ viewport: { width: 1500, height: 1040 }, locale: 'en-US' });
    page.setDefaultTimeout(12_000);
    return await run(page);
  } catch (e) {
    return {
      ...base,
      message:
        e instanceof BuyfontError
          ? e.message
          : 'Could not verify the current cart. Continue on the official purchase page.',
    };
  } finally {
    await browser.close();
  }
}
