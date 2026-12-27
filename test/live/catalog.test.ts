import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';
import { version } from '../../src/version.js';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { requestFont, findFonts, fontOptions } from '../../src/engine.js';
import { openIndex } from '../../src/providers/open.js';
import { isolated } from '../fixtures.js';

// Public, anonymous lookups and open-license files only. No accounts, payments or private links in logs.
test(
  'Fontsource catalog and real static, variable, and CJK web kits',
  { timeout: 150_000 },
  async (t) => {
    await isolated(t);
    const index = await openIndex();
    assert.ok(index.length > 1500);
    t.diagnostic(index.length + ' families listed by Fontsource');
    const about = index.find((f) => f.id === 'open:inter')!.termsUrl!;
    const details = await fetch(about, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    assert.ok(details.ok, 'Check the public Fontsource license link');
    assert.ok((await details.text()).includes('id="license"'));
    for (const input of [
      { font: 'open:dejavu-math' },
      { font: 'open:pass-a38' },
      { font: 'Inter Bold', subsets: ['latin', 'latin-ext'] },
      { font: 'Instrument Serif', styles: ['400', '400 italic'] },
      { font: 'Fraunces', styles: ['variable italic'] },
      { font: 'Noto Sans JP', styles: ['400'], subsets: ['latin', 'japanese'] },
    ]) {
      const plan = await requestFont(input);
      assert.equal(plan.status, 'delivered', plan.message);
      const css = await readFile(join(plan.kit!.location, 'fonts.css'), 'utf8');
      assert.match(css, /format\("woff2"\)/);
      if (input.subsets) assert.match(css, /unicode-range: U\+/);
      if (input.styles?.includes('variable italic')) assert.match(css, /font-weight: 100 900;/);
      assert.ok(plan.kit?.files.some((f) => f.name === 'LICENSE.txt'));
    }
  },
);
test(
  'MyFonts returns a verified web tier for the requested product',
  { timeout: 75_000 },
  async (t) => {
    await isolated(t);
    const name = 'Neue Helvetica Pro 55 Roman';
    const hit = await requestFont({
      font: name,
      monthlyPageviews: 22500,
      domain: 'example.org',
      licensee: 'Example Studio',
    });
    assert.equal(hit.status, 'checkout_ready', hit.message);
    assert.equal(hit.font?.family, name);
    assert.equal(new URL(hit.actionUrl!).hostname, 'www.myfonts.com');
    assert.equal(hit.offer?.coverage, '25,000 pageviews per month');
    assert.ok(hit.offer?.subtotal?.amount);
    assert.equal(hit.offer.tax, 'at_checkout');
    assert.equal(hit.reviewId, undefined);
    // Check the arguments locally against the service's public schema. Never create a checkout.
    const protocol = '2026-07-28';
    const response = await fetch('https://mcp.shop.com/', {
      method: 'POST',
      signal: AbortSignal.timeout(10000),
      headers: {
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        'MCP-Protocol-Version': protocol,
        'Mcp-Method': 'tools/list',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {
          _meta: {
            'io.modelcontextprotocol/protocolVersion': protocol,
            'io.modelcontextprotocol/clientCapabilities': {},
            'io.modelcontextprotocol/clientInfo': { name: 'buyfont', version },
          },
        },
      }),
    });
    assert.ok(response.ok);
    const schema = (await response.json()).result.tools.find(
      (v: { name: string }) => v.name === 'create_checkout',
    ).inputSchema;
    const validate = new AjvJsonSchemaValidator().getValidator(schema);
    const args = hit.offer.shop?.createCheckout;
    assert.ok(args && validate(args).valid);
    assert.equal(args.checkout.context.reviewer, 'human');
    assert.equal(args.checkout.line_items[0].item.id, hit.offer.shop?.variantId);
    const products = await findFonts('Gotham');
    assert.ok(products.results.some((p) => p.family.includes('Gotham') && p.webOffer));
  },
);

test(
  'MyFonts family search confirms individual cuts and keeps different edition names distinct',
  { timeout: 90000 },
  async (t) => {
    await isolated(t);
    const facts = { domain: 'example.org', licensee: 'Example Studio', monthlyPageviews: 22500 };
    const list = await fontOptions('Gotham');
    assert.ok(list.options?.styles.includes('Book'));
    for (const font of ['Gotham Book', 'Avenir Next Pro Regular']) {
      const plan = await requestFont({ font, ...facts });
      assert.equal(plan.status, 'checkout_ready', plan.message);
      assert.equal(plan.font?.family, font);
      assert.ok(plan.font?.publisher);
      assert.equal(plan.offer?.coverage, '25,000 pageviews per month');
      assert.equal(plan.offer?.tax, 'at_checkout');
      assert.equal(plan.reviewId, undefined);
    }
    const uncertain = await requestFont({ font: 'Avenir Next', styles: ['Regular'], ...facts });
    assert.ok(['needs_info', 'manual_review'].includes(uncertain.status));
    assert.equal(uncertain.offer, undefined);
  },
);
