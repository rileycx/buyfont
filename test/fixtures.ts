import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import type { Terms } from '../src/checkout/terms.js';
export async function isolated(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'buyfont-test-'));
  const old = process.env.BUYFONT_HOME;
  process.env.BUYFONT_HOME = dir;
  t.after(async () => {
    if (old) process.env.BUYFONT_HOME = old;
    else delete process.env.BUYFONT_HOME;
    await rm(dir, { recursive: true, force: true });
  });
  return dir;
}
export function sample(): Terms {
  return {
    seller: 'Example Foundry',
    scope: {
      family: 'Example Sans',
      styles: ['Bold'],
      use: 'web',
      domain: 'example.org',
      licensee: 'Example Studio',
      monthlyPageviews: 20000,
    },
    productUrl: 'https://seller.example/fonts/example-sans',
    termsUrl: 'https://seller.example/terms',
    termsVersion: '1',
    coverage: 'Up to 25,000 monthly pageviews',
    duration: 'Perpetual',
    renewal: 'None',
    paymentLabel: 'Test wallet',
    total: { amount: 8750, currency: 'USD' },
    tax: 750,
    notices: [],
    final: true,
    ownerConfirmed: true,
  };
}
