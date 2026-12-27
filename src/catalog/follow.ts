// Local, buyer-selected public catalogs. Neither checkout capability nor
// credential names can be learned from these files.
import { readFile, readdir, lstat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { inspectFoundry, manifestSchema, publishedListings } from '../discovery.js';
import { type Font, ensure } from '../types.js';
import { home, atomicJSON, createPrivateRecord } from '../vault.js';

const folder = () => join(home(), 'catalogs.d');
async function readAll() {
  let entries;
  try {
    entries = await readdir(folder(), { withFileTypes: true });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
  ensure((await lstat(folder())).isDirectory(), 'Use an ordinary directory for local catalogs.');
  const rows = [];
  for (const file of entries) {
    if (!file.name.endsWith('.json')) continue;
    const path = join(folder(), file.name);
    ensure(file.isFile() && (await lstat(path)).size <= 8_000_000, 'Unexpected catalog file.');
    const source = manifestSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    ensure(
      file.name === source.id + '.json' && source.checkout === 'link',
      'Check the catalog ID and public listing mode.',
    );
    rows.push(source);
  }
  return rows;
}

export async function followFoundry(origin: string, refresh = false) {
  const publicData = await inspectFoundry(origin);
  const source = { ...publicData, checkout: 'link' as const };
  const sources = await readAll();
  const accepted = sources.find((s) => s.origin === origin || s.id === source.id);
  const info = {
    origin,
    id: source.id,
    name: source.name,
    products: source.products.length,
    checkout: 'link',
  };
  if (accepted) {
    ensure(
      accepted.id === source.id && accepted.origin === origin,
      'The catalog ID or origin has changed. Review both sources first.',
    );
    if (isDeepStrictEqual(accepted, source)) return { ...info, status: 'unchanged' };
    ensure(
      refresh,
      'Source changed. Inspect with buyfont seller and use follow --refresh to replace this public catalog.',
    );
    await atomicJSON(folder(), source.id, source);
    return { ...info, status: 'refreshed' };
  }
  await createPrivateRecord('catalogs.d', source.id, source, 'This catalog is already followed.');
  return { ...info, status: 'followed' };
}
export async function unfollowFoundry(origin: string) {
  const source = (await readAll()).find((s) => s.origin === origin);
  ensure(source, 'No local public catalog for this origin.');
  await unlink(join(folder(), source.id + '.json'));
  return { origin, status: 'unfollowed' };
}
export async function followedListings(known: Font[]) {
  const existing = new Set(known.map((f) => JSON.stringify([f.url, f.family])));
  return (await readAll())
    .flatMap(publishedListings)
    .filter((f) => !existing.has(JSON.stringify([f.url, f.family])))
    .map((f) => ({ ...f, id: f.id.replace(/^community:/, 'followed:') }));
}
