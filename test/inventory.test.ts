import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { isolated } from './fixtures.js';
import { inventory, inventoryPaths } from '../src/inventory.js';
import { inventoryTask, inventoryText } from '../src/inventory-text.js';
import { styleFromTables } from '../src/identify.js';
import { importProof } from '../src/import.js';
import { saveKit } from '../src/vault.js';

const project = { licensee: 'Sample Buyer', domain: 'buyer.example' };
const sheet = {
  name: 'confidential-client.css',
  bytes: Buffer.from(`
 @import url('https://fonts.googleapis.com/css2?family=Fira+Sans:wght@400;700&family=Inter');
 @font-face { font-family: Inter; font-weight: 100 900; src:url('https://private.example/assets/unused.woff2') }
 h2 {font:italic 500 32px/1.2 "Fira Sans", Arial, sans-serif}
 em {font-family: var(--missing, "Another Fallback"), "Next Fallback"}
 div {font-family: system-ui, LastFont; color: red}
`),
};
const face = async () => ({ name: 'header.woff2', bytes: await readFile('dist/assets/inter.woff2') });
test('only direct CSS families, imports and files are suggested for review', async (t) => {
  await isolated(t);
  const report = await inventory([sheet, await face()]);
  assert.equal(report.filesChecked, 2);
  assert.deepEqual(
    report.families.filter((f) => f.roles.includes('fallback')).map((f) => f.family),
    ['Another Fallback', 'Arial', 'LastFont', 'Next Fallback'],
  );
  assert.deepEqual(report.families[0]?.roles, ['import', 'primary']);
  assert.deepEqual(report.families[0]?.styles, ['500 italic']);
  assert.deepEqual(report.families[1]?.roles, ['import', 'face', 'file']);
  const prompt = inventoryTask(report);
  assert.match(prompt, /Fira Sans/);
  assert.doesNotMatch(
    prompt,
    /LastFont|Arial|Fallback|private.example|confidential-client|header.woff2/,
  );
});
test('same bytes across clients never expose another buyer’s order', async (t) => {
  await isolated(t);
  const font = await face();
  const saved = await importProof(
    {
      family: 'Inter',
      styles: ['Variable'],
      ...project,
      source: 'https://seller.example/type',
      orderId: 'EXAMPLE-ORDER',
    },
    {
      'license.txt': Buffer.from('Sample only'),
      'receipt.txt': Buffer.from('Simulated receipt only'),
      'original.woff2': font.bytes,
    },
  );
  for (const facts of [
    {},
    { ...project, domain: 'elsewhere.example' },
    { ...project, licensee: 'Other Buyer' },
  ]) {
    const report = await inventory([sheet, font], facts);
    assert.deepEqual(report.families.find((f) => f.family === 'Inter')?.records, []);
    assert.doesNotMatch(JSON.stringify(report), new RegExp(saved.id));
  }
  const name = await inventory([sheet], project);
  assert.deepEqual(name.families[1]?.records[0]?.identicalFiles, []);
  const mixed = await inventory([sheet, font], project);
  assert.equal(mixed.families[1]?.records[0]?.kind, 'imported');
  assert.deepEqual(mixed.families[1]?.records[0]?.identicalFiles, ['header.woff2']);
  assert.doesNotMatch(
    inventoryTask(mixed),
    new RegExp(saved.id + '|Sample Buyer|buyer.example|EXAMPLE-ORDER|confidential-client|header.woff2'),
  );
  await writeFile(join(saved.location, 'original.woff2'), 'changed');
  const after = await inventory([font], project);
  assert.deepEqual(after.families[0]?.records[0]?.identicalFiles, []);
});
test('variable axes and weight tables take precedence over generic names', () => {
  assert.deepEqual(styleFromTables('Regular', 400, '', { min: 100, max: 900 }), {
    style: '100–900 variable',
  });
  const issue = styleFromTables('Regular', 700, '');
  assert.equal(issue.style, '700');
  assert.match(issue.warning!, /Regular.*700/);
  assert.equal(styleFromTables('Bold Italic', 700, 'italic').style, '700 italic');
  assert.equal(styleFromTables('Buch', 400, '').style, 'Buch (400)');
});
test('a project scan skips dependencies, hidden files, symlinks and the private library', async (t) => {
  const library = await isolated(t);
  const root = await mkdtemp(join(tmpdir(), 'buyfont-inventory-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const font = await face();
  await saveKit(
    {
      family: 'Inter',
      license: 'Sample',
      source: 'https://example.org',
      styles: ['variable'],
      kind: 'open',
    },
    { 'original.woff2': font.bytes },
  );
  for (const dir of ['.hidden', 'node_modules', 'assets']) await mkdir(join(root, dir));
  await writeFile(join(root, 'assets', 'x.woff2'), font.bytes);
  await writeFile(join(root, 'assets', 'bad.woff2'), Buffer.from('missing file'));
  await writeFile(join(root, 'style.css'), sheet.bytes);
  for (const dir of ['.hidden', 'node_modules'])
    await writeFile(join(root, dir, 'test.css'), Buffer.from('a{font-family:Hidden}'));
  await symlink(join(root, '.hidden', 'test.css'), join(root, 'hidden-link.css'));
  const report = await inventoryPaths([root, library, join(root, 'assets')]);
  assert.equal(report.filesChecked, 2);
  assert.equal(report.skipped.length, 2);
  assert.equal(report.limitReached, false);
  assert.doesNotMatch(JSON.stringify(report), /Hidden/);
  assert.match(inventoryText(report), /identical to .*x.woff2/);
  assert.ok(!inventoryText(report).includes(root));
});
test('partial scans clearly report malformed files and the file limit', async (t) => {
  await isolated(t);
  const small = { name: 'simple.css', bytes: Buffer.from('body{font-family:Inter}') };
  const report = await inventory([
    { name: 'x.css', bytes: Buffer.from('body {') },
    ...Array(254).fill(small),
  ]);
  assert.equal(report.skipped.length, 1);
  assert.equal(report.limitReached, true);
  assert.match(inventoryTask(report), /Some files could not be checked/);
});

test('report partial results on a stylesheet cap and retain roles for already known families', async (t) => {
  await isolated(t);
  const sheet = (count: number) => ({
    name: 'many.css',
    bytes: Buffer.from(
      Array.from({ length: count }, (_, i) => '.item' + i + '{font-family:Name' + i + '}').join('\n') +
        '@font-face{font-family:Name0;font-weight:400}',
    ),
  });
  const complete = await inventory([sheet(100)]);
  assert.equal(complete.limitReached, false);
  const large = await inventory([sheet(101)]);
  assert.equal(large.families.length, 100);
  assert.equal(large.limitReached, true);
  assert.deepEqual(large.families[0]!.roles, ['primary', 'face']);
  assert.match(inventoryText(large), /Scan limit reached/);
  const styles = await inventory([
    {
      name: 'weights.css',
      bytes: Buffer.from(
        Array.from(
          { length: 31 },
          (_, i) => '.item' + i + '{font-family:Mixed;font-weight:' + (100 + i) + '}',
        ).join(''),
      ),
    },
  ]);
  assert.equal(styles.limitReached, true);
  assert.equal(styles.families[0]!.styles.length, 30);
});
