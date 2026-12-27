// Plain data and schemas for people who want to mirror the registry without running Buyfont.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync, zipSync } from 'fflate';
import { indexSchema, registrySchema } from '../dist/registry.js';
import { openSnapshotSchema } from '../dist/catalog/public.js';
import { manifestSchema } from '../dist/discovery.js';

const names = [
  'LICENSE',
  'registry/README.md',
  'registry/v1/index.json',
  'registry/v1/catalog.json',
  'registry/v1/open.json',
  'registry/community.json',
  'schemas/registry-index.json',
  'schemas/buyfont.json',
  'schemas/catalog.json',
  'schemas/open-catalog.json',
  'examples/buyfont.json',
];
const entries = {};
for (const path of names) entries[path] = await readFile(path);
const bytes = zipSync(entries, { mtime: new Date(2000, 0, 1), level: 9 });
const copy = unzipSync(bytes);
const json = (path) => JSON.parse(Buffer.from(copy[path]).toString('utf8'));
const index = indexSchema.parse(json('registry/v1/index.json'));
for (const ref of [index.catalog, index.open]) {
  const data = copy['registry/v1/' + ref.path];
  assert.equal(createHash('sha256').update(data).digest('hex'), ref.sha256);
}
const catalog = registrySchema.parse(json('registry/v1/catalog.json'));
const open = openSnapshotSchema.parse(json('registry/v1/open.json'));
assert.equal(catalog.listings.length, index.catalog.listings);
assert.equal(new Set(catalog.listings.map((l) => l.seller)).size, index.catalog.sellers);
assert.equal(open.families.length, index.open.families);
assert.equal(open.retrievedAt, index.open.retrievedAt);
assert.equal(open.source, index.open.source);
for (const row of json('registry/community.json')) manifestSchema.parse(row);
manifestSchema.parse(json('examples/buyfont.json'));
await mkdir('artifacts', { recursive: true });
await writeFile('artifacts/buyfont-registry-v1.zip', bytes);
console.log(
  'Verified buyfont-registry-v1.zip · ' + names.length + ' files · ' + bytes.length + ' bytes',
);
