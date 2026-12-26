import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { requestFont } from '../../src/engine.js';
import { isolated } from '../fixtures.js';
import type { Request } from '../../src/types.js';

const cases: [string, Request, string, RegExp][] = [
  [
    'Swiss Typefaces',
    {
      font: 'foundry:swiss:suisse:intl',
      swissPlan: 'company',
      companyEmployees: 33,
      sharingExtension: false,
      styles: ['Regular'],
    },
    'swisstypefaces.com',
    /Company · 26 - 100 employees · without Sharing Extension/,
  ],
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
  [
    'Latinotype',
    {
      font: 'fontdue:latin:recoleta',
      styles: ['Basic Regular'],
      licenseTerm: 'Annual',
      monthlyPageviews: 24000,
    },
    'store.latinotype.com',
    /Web · 25\.000 page views per month · Annual/,
  ],
  [
    'Identity Letters',
    {
      font: 'fontdue:identity:allrounder-grotesk',
      styles: ['Regular'],
      licenseTerm: '3 years',
      monthlyPageviews: 32000,
    },
    'store.identity-letters.com',
    /Webfont License · 50\.000 pageviews \/ month · 3 years · 1 Domain/,
  ],
  [
    'Type Du Nord',
    { font: 'fontdue:nord:stockinette', styles: ['Regular'], monthlyPageviews: 38000 },
    'www.typedunord.com',
    /Web · 50k pageviews per month · 1 domain/,
  ],
  [
    'Typejockeys',
    { font: 'fontdue:jockey:marie', styles: ['Regular'], employees: 19 },
    'fontdue.typejockeys.com',
    /Commercial · Company Size: up to 25 people/,
  ],
  [
    'JTD Type Foundry',
    {
      font: 'foundry:jtd:oculi',
      styles: ['Display Regular'],
      monthlyViews: 72000,
      desktopComputers: 7,
    },
    'store.jtdtype.com',
    /Desktop, Web, & Social License · Up To 150,000 Monthly Views · Up To 10 Computers/,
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
      if (seller === 'Swiss Typefaces') {
        assert.ok(
          /^\/cart\/copy\/[a-zA-Z0-9_-]{8}$/.test(action.pathname),
          'Expected a Swiss Typefaces copy link.',
        );
        assert.deepEqual(result.offer?.lines, ["Suisse Int'l Regular"]);
        assert.equal(result.offer?.subtotal?.currency, 'CHF');
      } else assert.match(action.pathname, /^\/(?:share|shared-cart|shared_carts)\//);
      assert.match(result.offer!.coverage, tier);
      assert.equal(result.offer!.tax, 'at_checkout');
      assert.ok(result.offer!.subtotal?.amount || result.offer!.displaySubtotal);
      assert.equal(result.offer!.lines.length, options.styles!.length);
      assert.equal(result.reviewId, undefined);
      assert.equal(result.kit, undefined);
    },
  );
}
