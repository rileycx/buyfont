import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { isolated } from './fixtures.js';
const cli = (...args: string[]) =>
  promisify(execFile)(process.execPath, ['dist/cli.js', ...args], {
    env: process.env,
    timeout: 15_000,
  });
const result = async (...args: string[]) => JSON.parse((await cli(...args)).stdout);

test('command line uses a saved project without a live seller or credential', async (t) => {
  await isolated(t);
  assert.match((await cli('--help')).stdout, /buyfont mcp/);
  assert.equal((await cli('--version')).stdout.trim(), '0.8.0');
  assert.equal((await result('config')).mcpServers.buyfont.args.at(-1), 'mcp');
  await result(
    'profile',
    'studio',
    '--domain',
    'studio.example',
    '--licensee',
    'Example Studio',
    '--visitors',
    '1500',
    '--employees',
    '10',
    '--role',
    'self',
    '--standard',
  );
  assert.deepEqual(await result('profiles'), ['studio']);
  const plan = await result(
    'buy',
    'dinamo:diatype',
    '--styles',
    'Regular',
    '--profile',
    'studio',
    '--json',
  );
  assert.equal(plan.status, 'ready_to_prepare');
  assert.equal(plan.request.employees, 10);
  assert.equal(plan.request.licensee, 'Example Studio');
  assert.equal(plan.request.enterprise, false);
  const commercial = await result(
    'foundry:commercial:druk:druk_wide',
    '--styles',
    'Super',
    '--profile',
    'studio',
    '--json',
  );
  assert.equal(commercial.status, 'ready_to_prepare');
  assert.equal(commercial.request.monthlyVisitors, 1500);
  await assert.rejects(cli('dinamo:diatype', '--profile', 'missing', '--json'), (err) =>
    JSON.parse((err as { stdout: string }).stdout).error.includes('Profile not found'),
  );
});
test('a CLI import is private and can be found by owner and site', async (t) => {
  const dir = await isolated(t);
  const write = async (name: string, data: string) => {
    const path = join(dir, name);
    await writeFile(path, data);
    return path;
  };
  const style = await write('styles.css', 'body { font-family: "Example Sans"; font-weight: 700 }');
  const inspection = await result('inspect', style, '--json');
  assert.equal(inspection[0].families[0].family, 'Example Sans');
  const row = await result(
    'import',
    'examples/import.json',
    '--receipt',
    await write('paid.txt', 'Receipt'),
    '--license',
    await write('web.txt', 'License'),
  );
  assert.equal(row.kind, 'imported');
  const existing = await result(
    'check',
    'Example Sans',
    '--licensee',
    'Example Studio',
    '--domain',
    'example.org',
  );
  assert.equal(existing.length, 1);
  assert.equal(
    (await result('check', 'Example Sans', '--licensee', 'Other Studio', '--domain', 'example.org'))
      .length,
    0,
  );
  await assert.rejects(cli('export', row.id, '--web-only', '--out', join(dir, 'public')));
  assert.equal(
    (await result('export', row.id, '--out', join(dir, 'private'))).location,
    join(dir, 'private'),
  );
});

test('CLI can file an entire seller download with one --bundle argument', async (t) => {
  const dir = await isolated(t);
  const path = join(dir, 'Studio Family.zip');
  await writeFile(
    path,
    zipSync({ 'EULA.txt': Buffer.from('License'), 'Invoice.txt': Buffer.from('Receipt') }),
  );
  const kit = await result('import', 'examples/import.json', '--bundle', path);
  assert.equal(kit.kind, 'imported');
  assert.deepEqual(kit.files.map((f: { name: string }) => f.name).sort(), [
    'delivery.json',
    'license.txt',
    'receipt.txt',
  ]);
});
test('a quote inquiry prints only an unsent draft, without contacting the product site', async (t) => {
  await isolated(t);
  const draft = await result(
    'inquiry',
    'Example Regular',
    '--seller',
    'https://seller.example/type/sample',
    '--licensee',
    'Example Studio',
    '--domain',
    'example.org',
    '--json',
  );
  assert.equal(draft.sent, false);
  assert.match(draft.body, /Example Studio/);
  assert.match(draft.subject, /Example Regular/);
  await assert.rejects(cli('inquiry', 'dinamo:diatype', '--prepare'), /Use inquiry alone/);
});
test('CLI inventory checks an explicit local project without requesting any font', async (t) => {
  await isolated(t);
  const report = await result(
    'inventory',
    'dist/assets/inter.woff2',
    '--domain',
    'example.org',
    '--licensee',
    'Example',
    '--json',
  );
  assert.equal(report.filesChecked, 1);
  assert.equal(report.includesProjectRecords, true);
  assert.deepEqual(report.families[0].roles, ['file']);
  assert.equal(report.families[0].family, 'Inter');
  assert.match((await cli('inventory', 'dist/assets/inter.woff2')).stdout, /1 file checked · 1 family/);
  await assert.rejects(cli('inventory', '--prepare', 'dist/assets'), /read-only/);
});

test('Swiss Typefaces CLI asks for explicit licensee facts and preserves zero and no', async (t) => {
  await isolated(t);
  const args = [
    'foundry:swiss:suisse:intl',
    '--licensee',
    'Example',
    '--domain',
    'example.org',
    '--styles',
    'Regular',
    '--swiss-plan',
    'company',
    '--company-employees',
    '0',
    '--json',
  ];
  const p = await result(...args);
  assert.equal(p.status, 'needs_info');
  assert.deepEqual(
    p.questions.map((q: { field: string }) => q.field),
    ['sharingExtension'],
  );
  const chosen = await result(...args, '--no-sharing');
  assert.equal(chosen.status, 'ready_to_prepare');
  assert.equal(chosen.request.companyEmployees, 0);
  assert.equal(chosen.request.sharingExtension, false);
  await assert.rejects(cli(...args, '--sharing', '--no-sharing'));
});

test('headless CLI never starts a review server or takes payment consent from a pipe', async (t) => {
  await isolated(t);
  const { review } = await result('review', 'examples/terms.json', '--json');
  assert.equal(review.phase, 'pending');
  await assert.rejects(cli('review', review.id), /interactive terminal/);
  assert.equal((await result('status', review.id)).phase, 'pending');
  const demo = await result('demo', '--json');
  assert.equal(demo.status, 'awaiting_approval');
  assert.equal(demo.reviewUrl, undefined);
  assert.ok(demo.instruction.includes('buyfont review ' + demo.reviewId));
  const plan = await result('dinamo:diatype', '--styles', 'Regular', '--json');
  assert.deepEqual(plan.missing, ['licensee', 'domain', 'employees', 'enterprise', 'role']);
  assert.deepEqual(plan.resume.styles, ['Regular']);
  assert.equal(plan.resume.prepareCart, false);
});

test('CLI profile links stay out of the site and apply only to that site', async (t) => {
  await isolated(t);
  const site = await mkdtemp(join(tmpdir(), 'buyfont-local-'));
  t.after(() => rm(site, { recursive: true, force: true }));
  const root = ['--project', site];
  await result(
    'profile',
    'studio',
    '--licensee',
    'Example Studio',
    '--domain',
    'example.org',
    '--pageviews',
    '21000',
  );
  assert.deepEqual(await result('project', ...root), { profile: null, linked: false });
  await result('project', 'studio', ...root);
  assert.deepEqual(await result('project', ...root), { profile: 'studio', linked: true });
  assert.deepEqual(await readdir(site), []);
  const p = await result('plan', 'Söhne Buch', '--offline', ...root);
  for (const name of ['licensee', 'domain', 'monthlyPageviews']) assert(!p.missing.includes(name));
  const explicit = await result(
    'buy',
    'foundry:commercial:druk:druk_wide',
    '--licensee',
    'Other Studio',
    '--json',
    ...root,
  );
  assert.equal(explicit.request.domain, undefined);
  assert.deepEqual(await result('project', '--unlink', ...root), { profile: 'studio', linked: false });
  assert((await result('plan', 'Söhne Buch', '--offline', ...root)).missing.includes('licensee'));
});

test('a foundry can validate a static listing locally without a checkout, network or account', async (t) => {
  const dir = await isolated(t);
  const sample = await result('manifest');
  const path = join(dir, 'buyfont.json');
  await writeFile(path, JSON.stringify(sample));
  const { valid, products, checkout, publishAt } = await result('manifest', path);
  assert.equal(valid, true);
  assert.equal(products, 1);
  assert.equal(checkout, 'link');
  assert.equal(publishAt, 'https://example.org/.well-known/buyfont.json');
  sample.products[0].url = 'https://another.example/web';
  await writeFile(path, JSON.stringify(sample));
  await assert.rejects(cli('manifest', path, '--json'), (err) =>
    JSON.parse((err as { stdout: string }).stdout).error.includes('same origin'),
  );
  assert.deepEqual(await readdir(dir), ['buyfont.json']);
});
