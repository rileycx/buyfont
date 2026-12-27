// A project cannot select the buyer or supply a token via a file in the repository.
// The mapping lives in the private library and is specific to this local directory.
import { lstat, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { ensure, projectName } from '../types.js';
import { home, profile, digest, createPrivateRecord } from '../vault.js';
import { projectRoot, stat } from './storage.js';

async function location(path: string) {
  const root = await projectRoot(path);
  const dir = join(home(), 'projects.d');
  const id = digest('buyfont-project-v1/' + root);
  return { id, dir, file: join(dir, id + '.json') };
}

export async function localProfile(path: string) {
  if (!(await stat(join(home(), 'projects.d')))) return;
  const { dir, file } = await location(path);
  const entry = await stat(file);
  if (!entry) return;
  ensure(
    entry.isFile() && entry.size < 8192 && (await lstat(dir)).isDirectory(),
    'Check this private project mapping.',
  );
  return projectName.parse(JSON.parse(await readFile(file, 'utf8')).profile);
}

export async function linkProfile(path: string, name: string) {
  const { id } = await location(path);
  const owner = await profile(name);
  ensure(owner.domain && owner.licensee, 'Save the licensee and domain first.');
  const current = await localProfile(path);
  if (current !== name) {
    await createPrivateRecord(
      'projects.d',
      id,
      { profile: name },
      'This site already has a saved profile. Check it with buyfont project before changing the association.',
    );
  }
  return { profile: name, linked: true };
}

export async function unlinkProfile(path: string) {
  const { file } = await location(path);
  const name = await localProfile(path);
  ensure(name, 'No saved profile for this site.');
  await unlink(file);
  return { profile: name, linked: false };
}
