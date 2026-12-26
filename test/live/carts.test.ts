import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { requestFont } from '../../src/engine.js';
import { isolated } from '../fixtures.js';
import type { Request } from '../../src/types.js';

const cases: [string, Request, string, RegExp][] = [
  [
    'Dinamo',
    { font: 'dinamo:diatype', styles: ['Regular'], employees: 14, enterprise: false },
    'abcdinamo.com',
    /Up to 25 people/i,
  ],
  [
    'Klim',
    { font: 'foundry:klim:soehne', styles: ['Buch', 'Fett'], monthlyPageviews: 35000 },
    'klim.co.nz',
    /40,000 monthly page views/,
  ],
  [
    'Commercial Type',
    { font: 'Druk Wide Super', styles: ['Super'], monthlyVisitors: 24000 },
    'commercialtype.com',
    /500K unique visitors\/month, 1 domain/,
  ],
  [
    'Grilli Type',
    { font: 'foundry:grilli:gt-america', styles: ['Standard Regular'], monthlyVisitors: 21111 },
    'www.grillitype.com',
    /25k monthly unique visitors/,
  ],
  [
    'Dopestype',
    { font: 'fontdue:dopestype:postmark', styles: ['Bold'], monthlyVisitors: 22000 },
    'www.dopestype.com',
    /50K monthly visitors/,
  ],
  [
    'Mass-Driver',
    { font: 'fontdue:mass:md-nichrome', styles: ['Regular'], employees: 8 },
    'store.mass-driver.com',
    /6–10 people/,
  ],
  [
    'Domicile Foundry',
    { font: 'fontdue:domicile:rondeau', styles: ['Regular'], monthlyVisitors: 22000 },
    'store.domicilefoundry.com',
    /50 000 visitors/,
  ],
  [
    'Fort Foundry',
    { font: 'fontdue:fort:termina', styles: ['Regular'], monthlyPageviews: 40000 },
    'store.fortfoundry.com',
    /50K Pageviews per Month/,
  ],
];
// Explicitly opt in. These tests use the normal public storefronts and create anonymous share links.
for (const [seller, options, host, tier] of cases) {
  test(
    seller + ' prepares a verified seller cart',
    { skip: process.env.BUYFONT_TEST_CARTS !== '1', timeout: 85_000 },
    async (t) => {
      await isolated(t);
      const result = await requestFont({
        ...options,
        role: 'self',
        domain: 'example.org',
        licensee: 'Example Studio',
        prepareCart: true,
      });
      assert.equal(result.status, 'checkout_ready', result.message);
      const action = new URL(result.actionUrl!);
      assert.equal(action.hostname, host);
      assert.match(action.pathname, /^\/(?:share|shared-cart|shared_carts)\//);
      assert.match(result.offer!.coverage, tier);
      assert.equal(result.offer!.tax, 'at_checkout');
      assert.ok(result.offer!.subtotal?.amount || result.offer!.displaySubtotal);
      assert.equal(result.offer!.lines.length, options.styles!.length);
      assert.equal(result.reviewId, undefined);
      assert.equal(result.kit, undefined);
    },
  );
}
