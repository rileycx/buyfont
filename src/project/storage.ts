import { lstat, mkdir, readFile, realpath, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ensure, BuyfontError } from '../types.js';
import { digest, home, pretty } from '../vault.js';
import { directory, marker, maxLock, maxProject, validateLock, type FontLock } from './lock.js';

export const lockName = 'fonts.lock';
export type Tree = Map<string, string>;
export const stat = async (path: string) =>
  lstat(path).catch((e) => {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    return undefined;
  });
export async function projectRoot(path: string) {
  const root = resolve(path);
  ensure(
    (await stat(root))?.isDirectory(),
    'Choose an existing project directory, not a symbolic link.',
  );
  const physical = await realpath(root);
  const vault = await realpath(home()).catch(() => home());
  ensure(
    physical !== dirname(physical) &&
      physical !== homedir() &&
      physical !== vault &&
      !physical.startsWith(vault + sep),
    'Use a separate project directory outside the private library.',
  );
  return physical;
}
async function regular(path: string, limit: number) {
  const info = await lstat(path);
  ensure(
    info.isFile() && info.nlink === 1 && info.size <= limit,
    'Expected an ordinary project file within the size limit.',
  );
  return readFile(path);
}
export async function readLock(root: string, optional = false) {
  const file = join(root, lockName);
  if (!(await stat(file))) {
    ensure(optional, 'No fonts.lock. Add a font first.');
    return { lock: validateLock({ version: 1, fonts: [] }), hash: null };
  }
  const bytes = await regular(file, maxLock);
  let raw;
  try {
    raw = JSON.parse(bytes.toString());
  } catch {
    throw new BuyfontError('fonts.lock must be valid JSON.');
  }
  return { lock: validateLock(raw), hash: digest(bytes) };
}
async function output(root: string, create = false) {
  let current = root;
  for (const name of directory.split('/')) {
    current = join(current, name);
    if (create && current !== join(root, directory) && !(await stat(current))) await mkdir(current);
    const info = await stat(current);
    ensure(
      !info || info.isDirectory(),
      'The output path contains a file or symbolic link. Choose an ordinary directory.',
    );
  }
  return current;
}
export async function scan(root: string): Promise<Tree | undefined> {
  const dir = await output(root);
  if (!(await stat(dir))) return;
  return inspect(dir);
}
// Inspect only the flat generated tree. Unknown folders and links are never followed.
async function inspect(dir: string): Promise<Tree> {
  const files: Tree = new Map();
  let size = 0;
  async function walk(folder: string, prefix: string) {
    const entries = await readdir(folder, { withFileTypes: true });
    ensure(!prefix || entries.length, 'Unexpected empty directory in the font output.');
    for (const entry of entries) {
      const path = join(folder, entry.name);
      if (!prefix && entry.isDirectory() && /^[a-z0-9-]+-[0-9a-f]{16}$/.test(entry.name)) {
        await walk(path, entry.name + '/');
        continue;
      }
      ensure(
        entry.isFile() && files.size < 420,
        'An unexpected directory or link is present in the generated font folder.',
      );
      const bytes = await regular(path, maxProject - size);
      size += bytes.length;
      files.set(prefix + entry.name, digest(bytes));
    }
  }
  await walk(dir, '');
  return files;
}
export function differences(expected: Tree, actual?: Tree) {
  const issues: string[] = [];
  for (const [file, hash] of expected) {
    if (!actual?.has(file)) issues.push('Missing ' + file);
    else if (actual.get(file) !== hash) issues.push('Changed ' + file);
  }
  for (const file of actual?.keys() ?? []) if (!expected.has(file)) issues.push('Unexpected ' + file);
  return issues;
}
export function checkWritable(tree: Tree | undefined, expected: Tree) {
  if (!tree?.size) return;
  // A complete previous installation remains replaceable after pulling a new lock.
  // If files went missing, allow repair only when everything left matches the target.
  const known = tree.get('.gitignore');
  ensure(
    known &&
      (known === digest(marker(tree)) ||
        (known === expected.get('.gitignore') && [...tree].every(([n, h]) => expected.get(n) === h))),
    'The output has unrecognized or edited files. Run buyfont audit and move those files aside before reinstalling.',
  );
}
export async function writeProject(
  root: string,
  oldHash: string | null,
  oldTree: Tree | undefined,
  lock: FontLock,
  bytes: Map<string, Buffer>,
  writeLock: boolean,
) {
  const transaction = join(root, '.buyfont-installing');
  try {
    await mkdir(transaction, { mode: 0o700 });
  } catch (e) {
    ensure(
      (e as NodeJS.ErrnoException).code !== 'EEXIST',
      'Another install is active or was interrupted. Inspect .buyfont-installing before continuing.',
    );
    throw e;
  }
  const next = join(transaction, 'next');
  const prior = join(transaction, 'previous');
  const pending = join(transaction, lockName);
  let moved = false,
    installed = false,
    keep = false;
  try {
    await writeFile(join(transaction, '.gitignore'), '*\n', { flag: 'wx' });
    await mkdir(next);
    for (const [name, buffer] of bytes) {
      const target = join(next, name);
      ensure(resolve(target).startsWith(next + sep), 'Invalid generated output path.');
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, buffer, { flag: 'wx' });
    }
    if (writeLock) await writeFile(pending, pretty(lock), { flag: 'wx' });
    const dest = await output(root, true);
    const unchanged = async () =>
      ensure(
        (await readLock(root, true)).hash === oldHash,
        'fonts.lock changed during installation. Run again.',
      );
    await unchanged();
    ensure(
      isDeepStrictEqual(oldTree, await scan(root)),
      'The output changed during installation. Run again.',
    );
    try {
      if (oldTree) {
        await rename(dest, prior);
        moved = true;
        ensure(
          isDeepStrictEqual(oldTree, await inspect(prior)),
          'The output changed during installation.',
        );
      }
      await rename(next, dest);
      installed = true;
      await unchanged();
      if (writeLock) await rename(pending, join(root, lockName));
    } catch (e) {
      try {
        if (installed) await rename(dest, next);
        if (moved) await rename(prior, dest);
      } catch {
        keep = true;
        throw new BuyfontError(
          'Could not restore the previous directory. Recover the files in .buyfont-installing before proceeding.',
        );
      }
      throw e;
    }
  } finally {
    if (!keep) await rm(transaction, { force: true, recursive: true });
  }
}
