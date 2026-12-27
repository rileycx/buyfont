import { createHash, randomUUID } from 'node:crypto';
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
  lstat,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { zipSync } from 'fflate';
import {
  details,
  ensure,
  type Kit,
  type Details,
  today,
  projectName,
  label,
  same,
  domain,
} from './types.js';

export const home = () => resolve(process.env.BUYFONT_HOME || join(homedir(), '.buyfont'));
export const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
export const pretty = (obj: unknown) => JSON.stringify(obj, null, 2) + '\n';
export const uid = () => randomUUID();
export const isId = (s: string) => /^[0-9a-f-]{36}$/.test(s);
// Preserve the seller’s Unicode spelling. Restrict all stored names to a single portable component.
export function portableName(s: string) {
  return (
    Buffer.byteLength(s) <= 200 &&
    !/^[.\s]|[.\s]$|[<>:"/\\|?*\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(s) &&
    !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(s) &&
    /[\p{L}\p{N}]/u.test(s)
  );
}
export const safeName = (s: string) =>
  portableName(s) &&
  (/^[a-z0-9][a-z0-9_.-]*\.(?:txt|css|pdf|json|html)$/i.test(s) || /^.+\.woff2$/i.test(s));
export async function privateDir(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  ensure((await lstat(dir)).isDirectory(), 'Choose a local directory for Buyfont.');
  return dir;
}
export async function atomicJSON(dir: string, name: string, data: unknown) {
  ensure(/^[a-zA-Z0-9_-]+$/.test(name), 'Invalid record name.');
  const path = join(await privateDir(dir), name + '.json');
  const tmp = path + '.' + uid() + '.tmp';
  await writeFile(tmp, pretty(data), { flag: 'wx', mode: 0o600 });
  await rename(tmp, path);
}
export async function profile(name: string, values?: Details): Promise<Details> {
  projectName.parse(name);
  const dir = join(home(), 'profiles');
  if (values) await atomicJSON(dir, name, details.parse(values));
  const stored = await readFile(join(dir, name + '.json'), 'utf8').catch(() => undefined);
  ensure(stored, 'Profile not found. Create it with buyfont profile NAME and your project details.');
  return details.parse(JSON.parse(stored));
}
// Agent-created projects never replace another buyer's saved settings. Publish
// the complete record in one step, including when two agents race for a name.
export async function createProfile(name: string, values: Details) {
  projectName.parse(name);
  const data = details.required({ licensee: true, domain: true }).parse(values);
  await createPrivateRecord(
    'profiles',
    name,
    data,
    'That project name is already in use. The existing project was left unchanged.',
  );
  return { profile: name, saved: true };
}
export async function createPrivateRecord(
  section: 'profiles' | 'sellers.d' | 'catalogs.d' | 'projects.d',
  name: string,
  data: unknown,
  conflict: string,
) {
  ensure(
    (section === 'projects.d' ? /^[a-f0-9]{64}$/ : /^[a-zA-Z0-9_-]{1,61}$/).test(name),
    'Invalid record name.',
  );
  const dir = await privateDir(join(home(), section));
  const temp = join(dir, uid() + '.tmp');
  await writeFile(temp, pretty(data), { flag: 'wx', mode: 0o600 });
  try {
    await link(temp, join(dir, name + '.json'));
  } catch (e) {
    ensure((e as NodeJS.ErrnoException).code !== 'EEXIST', conflict);
    throw e;
  } finally {
    await rm(temp, { force: true });
  }
}
export async function profiles() {
  const dir = join(home(), 'profiles');
  const names = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const all = await Promise.all(
    names
      .filter((f) => f.isFile() && /^[a-zA-Z0-9_-]{1,40}\.json$/.test(f.name))
      .map(async (f) => {
        const name = f.name.slice(0, -5);
        const data = await profile(name).catch(() => undefined);
        return data ? { name, details: data } : undefined;
      }),
  );
  return all.filter((p) => !!p).sort((a, b) => a.name.localeCompare(b.name));
}
export async function forgetProfile(name: string) {
  projectName.parse(name);
  await rm(join(home(), 'profiles', name + '.json'));
}
export function checkWoff2(bytes: Buffer) {
  ensure(
    bytes.length > 48 &&
      bytes.length <= 16_000_000 &&
      bytes.subarray(0, 4).toString() === 'wOF2' &&
      bytes.readUInt32BE(8) === bytes.length &&
      bytes.readUInt16BE(12) > 0 &&
      bytes.readUInt16BE(14) === 0,
    'The seller did not provide a recognizable WOFF2 file. Nothing was installed.',
  );
}
export type Files = Record<string, Buffer>;
export type KitInfo = Omit<Kit, 'id' | 'createdAt' | 'location' | 'files'>;
// Save a whole kit or nothing. Keep original seller files private by default.
export async function saveKit(info: KitInfo, files: Files, id: string = uid()): Promise<Kit> {
  ensure(isId(id), 'Invalid kit ID.');
  const root = await privateDir(join(home(), 'kits'));
  const dir = join(root, id);
  const temp = await mkdtemp(join(root, '.partial-'));
  try {
    const manifest: Omit<Kit, 'location'> = { ...info, id, createdAt: today(), files: [] };
    let size = 0;
    for (const [name, bytes] of Object.entries(files)) {
      ensure(
        safeName(name) &&
          name !== 'manifest.json' &&
          bytes.length > 0 &&
          (size += bytes.length) <= 60_000_000,
        'Invalid kit filename or file size.',
      );
      if (/\.woff2$/i.test(name)) checkWoff2(bytes);
      await writeFile(join(temp, name), bytes, { flag: 'wx', mode: 0o600 });
      manifest.files.push({ name, sha256: digest(bytes) });
    }
    await writeFile(join(temp, 'manifest.json'), pretty(manifest), { flag: 'wx', mode: 0o600 });
    await rename(temp, dir);
    return { ...manifest, location: dir };
  } catch (e) {
    await rm(temp, { recursive: true, force: true });
    throw e;
  }
}
export async function readKit(id: string): Promise<Kit> {
  ensure(isId(id), 'Invalid kit ID.');
  const dir = join(home(), 'kits', id);
  ensure(
    (await lstat(dir)).isDirectory() && (await lstat(join(dir, 'manifest.json'))).isFile(),
    'Unexpected kit directory or manifest.',
  );
  const data = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as Kit;
  ensure(
    data.id === id &&
      Array.isArray(data.files) &&
      data.files.every((f) => safeName(f.name) && f.name !== 'manifest.json'),
    'Invalid kit manifest.',
  );
  return { ...data, location: dir };
}
export async function listKits(): Promise<Kit[]> {
  const ids = (await readdir(join(home(), 'kits')).catch(() => [] as string[])).filter(isId);
  const kits = await Promise.all(ids.map((id) => readKit(id).catch(() => null)));
  return kits
    .filter((k): k is Kit => k !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export async function existingLicense(raw: {
  family: string;
  licensee?: string;
  domain?: string;
  profile?: string;
}) {
  const input = { ...(raw.profile ? await profile(raw.profile) : {}), ...raw };
  const family = label.parse(input.family);
  return (await projectKits(input)).filter((k) => same(k.family, family));
}

export async function projectKits(input: { licensee?: string; domain?: string }) {
  const project = input.domain ? domain.parse(input.domain) : undefined;
  const key = (v: string) => v.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
  return (await listKits()).filter(
    (k) =>
      k.kind !== 'demo' &&
      (k.kind === 'open' ||
        (input.licensee &&
          project &&
          k.licensee &&
          key(k.licensee) === key(input.licensee) &&
          k.domain === project)),
  );
}
export async function priorOrders(input: { family: string; domain: string; licensee: string }) {
  return (await existingLicense(input))
    .filter((k) => k.kind !== 'open')
    .map(({ kind, styles, orderId, createdAt }) => ({ kind, styles, orderId, createdAt }));
}
export async function verifiedFile(kit: Kit, name: string) {
  const f = kit.files.find((f) => f.name === name);
  ensure(f, 'File missing from kit.');
  const file = join(kit.location, f.name);
  ensure((await lstat(file)).isFile(), 'Unexpected file in kit.');
  const b = await readFile(file);
  ensure(digest(b) === f.sha256, 'A file changed after being saved. Inspect it before use.');
  return b;
}
async function verifiedKit(id: string) {
  const kit = await readKit(id);
  const map: Files = {};
  for (const f of kit.files) map[f.name] = await verifiedFile(kit, f.name);
  return { kit, map };
}
async function openKit(id: string) {
  const kit = await readKit(id);
  ensure(kit.kind === 'open', 'Only available for an open kit.');
  return kit;
}
// Shared pages never return the buyer’s library, storage path or a full private archive.
export async function websiteKit(id: string) {
  const kit = await openKit(id);
  const { family, license, styles, source } = kit;
  const provenance = JSON.parse((await verifiedFile(kit, 'source.json')).toString()) as {
    subsets: string[];
  };
  const subsets = provenance.subsets;
  const count = kit.files.filter((f) => f.name.endsWith('.woff2')).length;
  ensure(
    Array.isArray(subsets) && subsets.length && count === styles.length * subsets.length,
    'Unexpected web kit contents.',
  );
  const css = (await verifiedFile(kit, 'fonts.css')).toString();
  const range = css.match(/font-weight: (\d+) (\d+);/);
  const weightRange: [number, number] | undefined = range
    ? [Number(range[1]), Number(range[2])]
    : undefined;
  return { id, family, license, styles, source, subsets, weightRange, count };
}
export async function websiteFace(id: string, index: number) {
  const kit = await openKit(id);
  const f = kit.files.filter((f) => f.name.endsWith('.woff2'))[index];
  ensure(f, 'Choose a style in this kit.');
  return verifiedFile(kit, f.name);
}
export interface ExportOptions {
  webOnly?: boolean;
}
async function exportFiles(id: string, { webOnly }: ExportOptions = {}) {
  const { kit, map } = await verifiedKit(id);
  if (webOnly) {
    ensure(
      kit.kind === 'open',
      'Web-only export is limited to open kits. Check the seller’s hosting terms before copying commercial files.',
    );
    ensure(
      map['LICENSE.txt'] &&
        map['fonts.css'] &&
        Object.keys(map).some((name) => name.endsWith('.woff2')),
      'Web kit incomplete.',
    );
    return Object.fromEntries(
      Object.entries(map).filter(
        ([name]) => name === 'LICENSE.txt' || name === 'fonts.css' || name.endsWith('.woff2'),
      ),
    );
  }
  const { location: _, ...manifest } = kit;
  return { ...map, 'manifest.json': Buffer.from(pretty(manifest)) };
}
export async function zipKit(id: string, options?: ExportOptions) {
  return Buffer.from(zipSync(await exportFiles(id, options), { level: 0 }));
}
export async function exportKit(id: string, target: string, options?: ExportOptions) {
  const map = await exportFiles(id, options);
  const dir = resolve(target);
  await mkdir(dir, { mode: 0o700 });
  // Write only the bytes we verified. Never copy arbitrary additions or merge into an existing folder.
  for (const [name, bytes] of Object.entries(map)) {
    await writeFile(join(dir, name), bytes, { mode: 0o600, flag: 'wx' });
  }
  return dir;
}
export async function readAttachment(file: string) {
  const st = await lstat(file);
  ensure(st.isFile() && st.size > 0 && st.size < 16_000_000, 'Choose a non-empty file under 16 MB.');
  return readFile(file);
}
