import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { manifestSchema, inspectFoundry, publishedListings, discoveryPath } from '../src/discovery.js';
import { planFonts } from '../src/plan.js';

const examples = [
  ['dinamo', 'ABC Diatype Regular', 'dinamo:diatype', 'employees'],
  ['mass-driver', 'MD Nichrome Regular', 'fontdue:mass:md-nichrome', 'employees'],
  ['klim', 'Söhne Buch', 'foundry:klim:soehne', 'monthlyPageviews'],
  ['pangram', 'PP Neue Montreal Regular', 'foundry:pangram:neue-montreal', 'monthlyPageviews'],
] as const;
for (const [slug, request, id, metric] of examples) {
  test(
    'Proposed one-family listing matches public planning and needs no account · ' + slug,
    async (t) => {
      const path = 'docs/foundries/' + slug + '/';
      const content = await readFile(path + 'buyfont.json', 'utf8');
      const manifest = manifestSchema.parse(JSON.parse(content));
      const guide = await readFile(path + 'README.md', 'utf8');
      assert.equal(manifest.checkout, 'link');
      assert.equal(manifest.products.length, 1);
      const font = publishedListings(manifest)[0]!;
      assert.equal(font.source, 'foundry');
      assert.equal(font.metric, metric);
      assert.equal(new URL(font.url).origin, manifest.origin);
      assert.ok(guide.includes(font.url));
      assert.ok(guide.includes(font.termsUrl!));
      assert.ok(guide.includes(manifest.origin + discoveryPath));
      let calls = 0;
      // Simulate a future publication. No remote store has to opt in for this test.
      t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
        assert.equal(url, manifest.origin + discoveryPath);
        assert.equal(init.method ?? 'GET', 'GET');
        assert.equal(new Headers(init.headers).has('authorization'), false);
        calls++;
        return Response.json(manifest);
      });
      assert.deepEqual(await inspectFoundry(manifest.origin), manifest);
      const { items } = await planFonts({ fonts: [request], offline: true }, true);
      const item = items[0]!;
      assert.ok('id' in item && 'metric' in item);
      assert.equal(item.id, id);
      assert.equal(item.family, font.family);
      assert.equal(item.url, font.url);
      assert.equal(item.termsUrl, font.termsUrl);
      assert.equal(item.metric, metric);
      assert.ok(item.questions.some((q) => q.field === metric));
      assert.equal(calls, 1);
    },
  );
}
