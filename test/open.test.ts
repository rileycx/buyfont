import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { isolated } from './fixtures.js';
import { agentPlan } from '../src/agent.js';
import { requestFont } from '../src/engine.js';
import { previewOpen, parseStyle, cssRange } from '../src/providers/open.js';
import { zipKit, exportKit, listKits } from '../src/vault.js';

test('common style names map to exact selection and preserve slant', () => {
  for (const [name, w, slant] of [
    ['Bold', 700, 'normal'],
    ['400i', 400, 'italic'],
    ['Semi Bold Italic', 600, 'italic'],
    ['Extra-light', 200, 'normal'],
    ['Italic', 400, 'italic'],
  ] as const) {
    assert.deepEqual(parseStyle(name), { weight: w, slant, variable: false });
  }
  assert.equal(parseStyle('Regular-ish').weight, undefined);
  assert.equal(cssRange([69, 65, 67, 78, 69, 66]), 'U+41-43, U+45, U+4e');
  assert.throws(() => cssRange([]));
});
test('pinned package handles missing metadata and preserves license and hashes', async (t) => {
  const dir = await isolated(t);
  const f = {
    id: 'local-test',
    family: 'Local Test',
    npmVersion: '1.2.3',
    license: 'OFL-1.1',
    variable: false,
    styles: ['normal'],
    weights: [400],
    subsets: ['math'],
    defSubset: 'math',
    variants: { '400': { normal: { latin: {} } } },
  };
  const doc = await readFile('dist/assets/instrument.LICENSE.txt');
  const asset = await readFile('dist/assets/instrument.woff2');
  const requests: string[] = [];
  const pkg = '@fontsource/local-test@1.2.3';
  const file = '/files/local-test-math-400-normal.woff2';
  const fixture = 'https://cdn.jsdelivr.net/npm/' + pkg;
  let invalid = false;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    requests.push(url);
    if (url === 'https://api.fontsource.org/v1/fonts/local-test') return Response.json(f);
    if (url === 'https://data.jsdelivr.com/v1/package/npm/' + pkg + '/flat')
      return Response.json({ files: [{ name: file }] });
    if (url === fixture + '/LICENSE') return new Response(invalid ? 'Not the requested license' : doc);
    if (url === fixture + file) return new Response(asset);
    throw Error('Unexpected network request');
  });
  const request = { font: 'open:local-test', licensee: 'Private Studio', domain: 'private.example' };
  const planned = await requestFont(request, false);
  assert.equal(planned.status, 'open_license');
  assert.equal(requests.length, 2);
  assert.deepEqual(await previewOpen({ id: request.font, style: '400', subset: 'math' }), asset);
  assert.equal((await listKits()).length, 0);
  assert.equal((await requestFont({ ...request, subsets: ['latin'] })).status, 'needs_info');
  const retry = agentPlan(await requestFont({ ...request, styles: ['Bold'] }));
  assert.equal(retry.status, 'needs_info');
  assert.ok('resume' in retry);
  assert.equal(retry.resume.styles, undefined);
  assert.equal(retry.resume.font, request.font);
  const saved = await requestFont(request);
  assert.equal(saved.status, 'delivered');
  const result = agentPlan(saved);
  assert.ok('websiteFiles' in result);
  assert.deepEqual(result.websiteFiles.toSorted(), ['LICENSE.txt', 'fonts.css', file.slice(7)]);
  assert.ok(!('websiteUrl' in result));
  assert.ok(requests.every((u) => !u.includes('Private') && !u.includes('private.example')));
  const kit = saved.kit!;
  const files = unzipSync(await zipKit(kit.id));
  assert.equal(Buffer.from(files['LICENSE.txt']!).toString(), doc.toString());
  assert.ok(!JSON.stringify(kit).includes('Private Studio'));
  const css = Buffer.from(files['fonts.css']!).toString();
  assert.match(css, /font-family: "Local Test";/);
  assert.match(css, /font-weight: 400;/);
  const web = await exportKit(kit.id, join(dir, 'public'), { webOnly: true });
  assert.deepEqual((await readdir(web)).sort(), ['LICENSE.txt', 'fonts.css', file.slice(7)]);
  await writeFile(join(kit.location, 'fonts.css'), 'changed');
  await assert.rejects(exportKit(kit.id, join(dir, 'second'), { webOnly: true }), /changed/);
  invalid = true;
  await assert.rejects(requestFont(request), /license/);
  assert.equal((await listKits()).length, 1);
});

test('open font correspondence and delivered weight range are required', async (t) => {
  await isolated(t);
  const f = {
    id: 'variable-check',
    family: 'Variable Check',
    npmVersion: '6.0.0',
    license: 'OFL-1.1',
    variable: true,
    styles: ['normal'],
    weights: [400],
    subsets: ['latin'],
    defSubset: 'latin',
    variants: { '400': { normal: { latin: {} } } },
  };
  const license = await readFile('dist/assets/inter.LICENSE.txt');
  const font = await readFile('dist/assets/inter.woff2');
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/fonts/' + f.id)) return Response.json(f);
    if (url.endsWith('/variable/' + f.id))
      return Response.json({ family: f.family, axes: { wght: { min: 200, max: 800 } } });
    if (url.endsWith('/version/' + f.id)) return Response.json({ latestVariable: '6.0.0' });
    if (url.endsWith('/LICENSE')) return new Response(license);
    if (url.endsWith('.woff2')) return new Response(font);
    throw Error('Unexpected request');
  });
  const request = { font: 'open:' + f.id, styles: ['variable'] };
  await assert.rejects(requestFont(request), /published variable weights/);
  assert.equal((await requestFont({ ...request, styles: ['400', 'variable'] })).status, 'needs_info');
  assert.equal((await listKits()).length, 0);
});
