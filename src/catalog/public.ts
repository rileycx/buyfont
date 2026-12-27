import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { manifestSchema, publishedListings } from '../discovery.js';
import { ensure, label } from '../types.js';
import { openEntry } from '../providers/open.js';

function data(path: string) {
  return JSON.parse(
    readFileSync(new URL('../../registry/' + path, import.meta.url), 'utf8'),
  ) as unknown;
}
export function communityListings() {
  const stores = z.array(manifestSchema).parse(data('community.json'));
  ensure(new Set(stores.map((s) => s.id)).size === stores.length, 'Duplicate community seller IDs.');
  return stores.flatMap(publishedListings);
}

const family = z.strictObject({ id: z.string().regex(/^[a-z0-9-]+$/), family: label, license: label });
export const openSnapshotSchema = z.strictObject({
  version: z.literal(1),
  source: z.literal('https://api.fontsource.org/v1/fonts'),
  retrievedAt: z.iso.datetime(),
  families: z.array(family).min(1),
});
let cached: ReturnType<typeof openEntry>[] | undefined;
export function offlineFamilies() {
  return (cached ??= openSnapshotSchema.parse(data('v1/open.json')).families.map(openEntry));
}
