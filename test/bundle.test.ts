import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { zipSync, unzipSync } from 'fflate';
import { importProof } from '../src/import.js';
import { collectOrder, inbox } from '../src/checkout/collect.js';
import { askAgentReview, claimReview, reportOrder } from '../src/checkout/ledger.js';
import { decide } from '../src/checkout/seller.js';
import { digest, listKits, readKit, zipKit, type Files } from '../src/vault.js';
import { isolated, sample } from './fixtures.js';

const details = {
  family: 'Example Sans',
  styles: ['Bold'],
  licensee: 'Example Studio',
  domain: 'example.org',
  source: 'https://seller.example/fonts/example-sans',
  orderId: 'EX-81',
};
const font = await readFile('dist/assets/instrument.woff2');
const license = Buffer.from('Original seller terms');
const receipt = Buffer.from('%PDF-1.5\nTest receipt');
const docs = { 'license.txt': license, 'receipt.pdf': receipt };
const zip = (entries: Files) => Buffer.from(zipSync(entries));
const proof = { 'Documents/Webfont EULA.txt': license, 'Invoice-EX81.pdf': receipt };

test('a single ZIP files the exact evidence with an audit trail and Unicode WOFF2 names', async (t) => {
  await isolated(t);
  const archive = zip({
    ...proof,
    'Web/So\u0308hne Buch.woff2': font,
    'Web/ポスター (太字).woff2': font,
    'Desktop/License.txt': Buffer.from('Desktop only'),
    'Desktop/Bold.otf': font,
    '__MACOSX/Web/._MyFont.woff2': Buffer.from('metadata'),
    'example.js': Buffer.from('skip'),
    'README.txt': Buffer.from('skip'),
    'sub.zip': zip({ 'invoice.txt': Buffer.from('skip') }),
  });
  const kit = await importProof(details, { 'Bundle 1.zip': archive });
  assert.equal(kit.kind, 'imported');
  assert.match(kit.license, /unverified/);
  await assert.rejects(zipKit(kit.id, { webOnly: true }), /limited to open kits/);
  const saved = unzipSync(await zipKit(kit.id));
  assert.deepEqual(
    Object.keys(saved).sort(),
    [
      'Söhne Buch.woff2',
      'ポスター (太字).woff2',
      'license.txt',
      'receipt.pdf',
      'manifest.json',
      'delivery.json',
    ].sort(),
  );
  assert.deepEqual(Buffer.from(saved['Söhne Buch.woff2']!), font);
  assert.deepEqual(Buffer.from(saved['license.txt']!), license);
  assert.deepEqual(Buffer.from(saved['receipt.pdf']!), receipt);
  const audit = JSON.parse(Buffer.from(saved['delivery.json']!).toString());
  assert.equal(audit.archiveSha256, digest(archive));
  assert.deepEqual(audit.sources[0], { name: 'license.txt', original: 'Documents/Webfont EULA.txt' });
});

test('ZIP imports need unambiguous originals and allow an explicit document to override candidates', async (t) => {
  await isolated(t);
  const archive = zip({ ...proof, 'Web License.pdf': Buffer.from('unused') });
  await assert.rejects(importProof(details, { 'a.zip': archive }), /more than one possible license/i);
  for (const filename of [
    'Desktop EULA.txt',
    'Trial/License.txt',
    'README.txt',
    'Documents/Receipt-License.txt',
  ]) {
    await assert.rejects(
      importProof(details, { 'seller.zip': zip({ [filename]: license, 'invoice.pdf': receipt }) }),
      /original license/,
    );
  }
  await assert.rejects(
    importProof(details, { 'a.zip': zip({ 'WebLicense.txt': license }) }),
    /original receipt/,
  );
  await assert.rejects(importProof(details, { ...docs, 'receipt.txt': license }), /one receipt/);
  assert.deepEqual(await listKits(), []);
  const kit = await importProof(details, { 'a.zip': archive, 'license.txt': license });
  assert.equal(await readFile(join(kit.location, 'license.txt'), 'utf8'), license.toString());
  assert.deepEqual(await readFile(join(kit.location, 'receipt.pdf')), receipt);
});

test('reject invalid paths, filesystem collisions, broken ZIPs and oversized expansions atomically', async (t) => {
  await isolated(t);
  for (const name of [
    '../Font.woff2',
    'Bad\\Name.woff2',
    'Aux.woff2',
    '.hidden.woff2',
    'a\u202E3.woff2',
    'test\nname.woff2',
  ]) {
    await assert.rejects(importProof(details, { ...docs, [name]: font }));
  }
  const broken = Buffer.from(zipSync(proof, { level: 0 }));
  broken[broken.indexOf(license)] = 0;
  await assert.rejects(importProof(details, { 'one.zip': broken }), /damaged/);
  await assert.rejects(importProof(details, { 'one.zip': Buffer.from('broken') }), /Cannot read/);
  await assert.rejects(
    importProof(details, { 'one.zip': zip(proof), 'two.zip': zip(proof) }),
    /one ZIP/,
  );
  await assert.rejects(
    importProof(details, {
      'one.zip': zip({ ...proof, 'a/Été.woff2': font, 'b/E\u0301té.WOFF2': font }),
    }),
    /Duplicate/,
  );
  await assert.rejects(
    importProof(details, { 'one.zip': zip({ ...proof, 'huge.woff2': Buffer.alloc(16_000_001) }) }),
    /16 MB/,
  );
  await assert.rejects(
    importProof(details, { 'one.zip': zip({ ...proof, 'incomplete.woff2': Buffer.from('damaged') }) }),
    /WOFF2/,
  );
  await assert.rejects(importProof(details, { 'one.zip': zip({ ...proof, '../File.woff2': font }) }));
  await assert.rejects(
    importProof(details, {
      'one.zip': zip({
        ...proof,
        ...Object.fromEntries(Array.from({ length: 511 }, (_, i) => [i + '.txt', license])),
      }),
    }),
    /512/,
  );
  assert.deepEqual(await listKits(), []);
});

test('the order inbox takes an original ZIP and separate receipt without changing the seller files', async (t) => {
  await isolated(t);
  const { id } = await askAgentReview(sample());
  await decide(id, true);
  await claimReview(id, sample());
  const record = await reportOrder(id, { orderId: 'EX-81', total: sample().total });
  const folder = await inbox(record);
  const archive = zip({ 'WebFonts/License.txt': license, 'WebFonts/Été Bold.woff2': font });
  await writeFile(join(folder, 'Été Bold (1).zip'), archive);
  await assert.rejects(collectOrder(id), /original receipt/);
  await writeFile(join(folder, 'receipt.pdf'), receipt);
  assert.equal((await collectOrder(id)).phase, 'filed');
  assert.deepEqual(await readFile(join(folder, 'Été Bold (1).zip')), archive);
  const kit = await readKit(id);
  assert.equal(kit.orderId, 'EX-81');
  assert.deepEqual(await readFile(join(kit.location, 'Été Bold.woff2')), font);
  assert.ok(kit.files.some((f) => f.name === 'order.json'));
  assert.equal((await collectOrder(id)).kitId, id);
});
