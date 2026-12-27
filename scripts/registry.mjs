import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { openIndex } from '../dist/providers/open.js';
import { openSnapshotSchema } from '../dist/catalog/public.js';
import { publicCatalog, indexSchema, publicLookups, lookupIndexSchema } from '../dist/registry.js';
const check = process.argv.includes('--check');
const refresh = process.argv.includes('--refresh-open');
assert(!check || !refresh);
const base = 'registry/v1/';
await mkdir(base, { recursive: true });
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const stringify = (data, field) => {
  const { [field]: rows, ...head } = data;
  return (
    JSON.stringify(head).slice(0, -1) +
    ',\n"' +
    field +
    '":[\n' +
    rows.map((row) => JSON.stringify(row)).join(',\n') +
    '\n]}\n'
  );
};
async function emit(file, text) {
  if (check)
    assert((await readFile(base + file, 'utf8')) === text, 'Run npm run registry to rebuild ' + file);
  else await writeFile(base + file, text);
  return { path: file, sha256: digest(text) };
}
const source = 'https://api.fontsource.org/v1/fonts';
const open = openSnapshotSchema.parse(
  refresh
    ? {
        version: 1,
        source,
        retrievedAt: new Date().toISOString(),
        families: (await openIndex())
          .map((f) => ({ id: f.id.slice(5), family: f.family, license: f.license }))
          .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      }
    : JSON.parse(await readFile(base + 'open.json', 'utf8')),
);
assert(new Set(open.families.map((f) => f.id)).size === open.families.length, 'Duplicate open ID');
const catalog = publicCatalog();
const sellers = new Set(catalog.listings.map((f) => f.seller)).size;
const index = {
  version: 1,
  catalog: {
    ...(await emit('catalog.json', stringify(catalog, 'listings'))),
    listings: catalog.listings.length,
    sellers,
  },
  open: {
    ...(await emit('open.json', stringify(open, 'families'))),
    families: open.families.length,
    source,
    retrievedAt: open.retrievedAt,
  },
};
await emit('index.json', JSON.stringify(indexSchema.parse(index), null, 2) + '\n');
// Keep the v1 index stable for strict clients. The smaller name files have their own index.
const pages = publicLookups(catalog, open);
const files = [];
if (!check) await mkdir(base + 'lookup/', { recursive: true });
for (const page of pages) {
  const path = page.prefix + '.json';
  const { sha256 } = await emit('lookup/' + path, stringify(page, 'entries'));
  files.push({ path, sha256, entries: page.entries.length });
}
const lookup = lookupIndexSchema.parse({
  version: 1,
  entries: files.reduce((total, f) => total + f.entries, 0),
  files,
});
await emit('lookup/index.json', stringify(lookup, 'files'));
const expected = new Set([...files.map((f) => f.path), 'index.json']);
for (const name of await readdir(base + 'lookup/'))
  if (name.endsWith('.json'))
    assert(expected.has(name), 'Remove obsolete generated file ' + base + 'lookup/' + name);
console.log(lookup.entries + ' name records across ' + files.length + ' public lookup files.');
console.log(
  catalog.listings.length +
    ' listings, ' +
    sellers +
    ' sellers, ' +
    open.families.length +
    ' open catalog entries. Counts can overlap.',
);
