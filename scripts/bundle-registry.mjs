// Plain data and schemas for people who want to mirror the registry without running Buyfont.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync, zipSync } from 'fflate';
import {
  indexSchema,
  registrySchema,
  lookupIndexSchema,
  lookupSchema,
  lookupPrefix,
} from '../dist/registry.js';
import { collectionsSchema } from '../dist/catalog/marketplace.js';
import { openSnapshotSchema } from '../dist/catalog/public.js';
import { manifestSchema } from '../dist/discovery.js';

const lookupDir = 'registry/v1/lookup/';
const manifest = lookupIndexSchema.parse(JSON.parse(await readFile(lookupDir + 'index.json', 'utf8')));
const names = [
  lookupDir + 'index.json',
  ...manifest.files.map((f) => lookupDir + f.path),
  'schemas/lookup-index.json',
  'schemas/lookup.json',
  'LICENSE',
  'llms.txt',
  'registry/README.md',
  'registry/v1/index.json',
  'registry/v1/catalog.json',
  'registry/v1/open.json',
  'registry/community.json',
  'registry/myfonts.json',
  'schemas/myfonts.json',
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
const lookups = lookupIndexSchema.parse(json(lookupDir + 'index.json'));
let count = 0;
for (const file of lookups.files) {
  const path = lookupDir + file.path;
  assert.equal(createHash('sha256').update(copy[path]).digest('hex'), file.sha256);
  const page = lookupSchema.parse(json(path));
  assert.equal(page.prefix + '.json', file.path);
  assert.equal(page.entries.length, file.entries);
  assert(page.entries.every((e) => lookupPrefix(e.name) === page.prefix));
  count += file.entries;
}
assert.equal(count, lookups.entries);
const index = indexSchema.parse(json('registry/v1/index.json'));
for (const ref of [index.catalog, index.open]) {
  const data = copy['registry/v1/' + ref.path];
  assert.equal(createHash('sha256').update(data).digest('hex'), ref.sha256);
}
const catalog = registrySchema.parse(json('registry/v1/catalog.json'));
const open = openSnapshotSchema.parse(json('registry/v1/open.json'));
const { collections } = collectionsSchema.parse(json('registry/myfonts.json'));
assert.equal(catalog.listings.filter((x) => x.id.startsWith('myfonts:')).length, collections.length);
for (const edition of collections) {
  const listing = catalog.listings.find((x) => x.id === 'myfonts:' + edition.handle);
  assert.equal(listing?.family, edition.family);
  assert.equal(listing?.url, 'https://www.myfonts.com/collections/' + edition.handle);
  assert.equal(listing?.capability, 'link');
}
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
