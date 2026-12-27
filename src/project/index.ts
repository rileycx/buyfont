import { z } from 'zod';
import { join } from 'node:path';
import { localProfile } from './profile.js';
import { isDeepStrictEqual } from 'node:util';
import { requestFont, resolveFont } from '../engine.js';
import { agentPlan } from '../agent.js';
import { parseStyle } from '../providers/open.js';
import {
  type Details,
  type Request,
  type Kit,
  ensure,
  friendly,
  normalize,
  same,
  purchaseSchema,
  details,
  projectName,
} from '../types.js';
import { profile, digest, readKit, projectKits } from '../vault.js';
import { checkUsage, commercialKit, getFiles, pinKit } from './source.js';
import {
  cssURL,
  cssName,
  marker,
  stylesheet,
  expectedFiles,
  folder,
  entryKey,
  validateLock,
  maxProject,
  type FontLock,
  type LockedFont,
} from './lock.js';
import {
  checkWritable,
  differences,
  lockName,
  projectRoot,
  readLock,
  scan,
  stat,
  writeProject,
} from './storage.js';
export { lockSchema, type FontLock, type LockedFont } from './lock.js';

export interface ProjectOptions {
  profile?: string;
  facts?: Details;
  offline?: boolean;
}
async function context(root: string, options: ProjectOptions) {
  const profileName = options.profile ?? (await localProfile(root));
  const saved = profileName ? await profile(profileName) : {};
  const supplied = details.parse(options.facts ?? {});
  // Never apply a different customer's traffic limits to a new owner or site.
  const changed =
    (supplied.licensee && supplied.licensee !== saved.licensee) ||
    (supplied.domain && supplied.domain !== saved.domain);
  const facts = changed ? supplied : { ...saved, ...supplied };
  return { facts, kits: await projectKits(facts) };
}
type Context = Awaited<ReturnType<typeof context>>;
async function summary(root: string, lock: FontLock) {
  // Recommend a relative path for a bare static site. Frameworks commonly
  // serve public/ as the URL root. The app may still configure a base path.
  const simple =
    (await stat(join(root, 'index.html')))?.isFile() && !(await stat(join(root, 'package.json')));
  const stylesheetFile = 'public' + cssURL;
  const href = simple ? './' + stylesheetFile : cssURL;
  return {
    lockfile: lockName,
    stylesheetFile,
    stylesheet: href,
    assumedWebRoot: simple ? '.' : 'public',
    html: '<link rel="stylesheet" href="' + href + '">',
    fonts: lock.fonts.map((f) => ({ family: f.family, styles: f.styles, source: f.source })),
    instruction:
      'Load ' +
      href +
      ' once in the site. Check the web root and base URL and verify browser loading. Use the listed font families. Commit fonts.lock. Keep the private library and generated files out of source control.',
  };
}
async function checkLicense(entry: LockedFont, { facts, kits }: Context) {
  if (entry.source === 'fontsource') return [];
  const kit = await commercialKit(entry, kits, facts);
  return [
    ...checkUsage(entry.webGrant, facts),
    ...(kit.kind === 'imported'
      ? ['Buyer-supplied records. Check the original seller documents.']
      : []),
  ];
}
export async function auditProject(path: string, options: ProjectOptions = {}) {
  const root = await projectRoot(path);
  const { lock } = await readLock(root);
  const current = await context(root, options);
  const warnings: string[] = [],
    issues: string[] = [];
  for (const entry of lock.fonts) {
    try {
      for (const warning of await checkLicense(entry, current))
        warnings.push(entry.family + ' · ' + warning);
    } catch (e) {
      issues.push(entry.family + ' · ' + friendly(e));
    }
  }
  try {
    issues.push(...differences(expectedFiles(lock), await scan(root)));
  } catch (e) {
    issues.push(friendly(e));
  }
  return {
    ...(await summary(root, lock)),
    ok: issues.length === 0,
    status: issues.length ? 'attention' : 'ok',
    issues,
    warnings,
    instruction: issues.length
      ? 'Resolve every issue before deployment. Never purchase automatically to repair a lock.'
      : 'Files match the lock. Check the seller agreement and current usage before deploying.',
  };
}

async function apply(root: string, options: ProjectOptions, current: Context, addition?: LockedFont) {
  const old = await readLock(root, !!addition);
  const entries = structuredClone(old.lock.fonts);
  if (addition) {
    const merged =
      addition.source === 'fontsource'
        ? entries.find(
            (f) =>
              f.source === 'fontsource' &&
              f.id === addition.id &&
              f.variable === addition.variable &&
              sameSet(f.subsets, addition.subsets),
          )
        : undefined;
    if (merged && merged.source === 'fontsource' && addition.source === 'fontsource') {
      ensure(
        merged.version === addition.version &&
          merged.family === addition.family &&
          merged.licenseSha256 === addition.licenseSha256 &&
          merged.license === addition.license,
        'This version differs from the pinned package. Keep one release per family.',
      );
      for (const face of addition.files) {
        const old = merged.files.find((f) => f.file === face.file);
        ensure(
          !old || isDeepStrictEqual(old, face),
          'A pinned file changed. Check the requested release.',
        );
        if (!old) merged.files.push(face);
      }
      merged.styles = [...new Set([...merged.styles, ...addition.styles])].sort();
      merged.files.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
    } else if (!entries.some((f) => entryKey(f) === entryKey(addition))) entries.push(addition);
  }
  const update = !!addition && (!old.hash || !isDeepStrictEqual(entries, old.lock.fonts));
  if (update)
    entries.sort((a, b) => {
      const x = normalize(a.family) + entryKey(a),
        y = normalize(b.family) + entryKey(b);
      return x < y ? -1 : x > y ? 1 : 0;
    });
  const lock = validateLock({ version: 1, fonts: entries });
  const expected = expectedFiles(lock);
  const tree = await scan(root);
  checkWritable(tree, expected);
  const warnings: string[] = [];
  // Check every private grant before attempting any network retrieval or write.
  for (const f of lock.fonts)
    for (const warning of await checkLicense(f, current)) warnings.push(f.family + ' · ' + warning);
  if (!update && isDeepStrictEqual(tree, expected))
    return { ...(await summary(root, lock)), ok: true, status: 'unchanged', warnings };
  const buffers = new Map<string, Buffer>([
    ['.gitignore', marker(expected)],
    [cssName, stylesheet(lock)],
  ]);
  let total = 0;
  for (const entry of lock.fonts) {
    const folderName = folder(entry);
    const files = await getFiles(entry, current.kits, current.facts, !!options.offline);
    for (const [file, bytes] of Object.entries(files)) {
      ensure((total += bytes.length) <= maxProject, 'The generated project exceeds the size limit.');
      buffers.set(folderName + '/' + file, bytes);
    }
  }
  ensure(
    buffers.size === expected.size &&
      [...buffers].every(([name, bytes]) => expected.get(name) === digest(bytes)),
    'Generated assets differ from the lock.',
  );
  for (const f of lock.fonts) if (f.source === 'commercial') checkUsage(f.webGrant, current.facts);
  await writeProject(root, old.hash, tree, lock, buffers, update);
  return { ...(await summary(root, lock)), ok: true, status: 'installed', warnings };
}

// Check the project before requesting a paid quote. Recheck all inputs during
// the install as a buyer decision can take time and other agents may edit the site.
export async function checkTarget(path: string) {
  const root = await projectRoot(path);
  const { lock } = await readLock(root, true);
  checkWritable(await scan(root), expectedFiles(lock));
  return root;
}

export async function installProject(path: string, options: ProjectOptions = {}) {
  const root = await projectRoot(path);
  return apply(root, options, await context(root, options));
}
export async function addKit(path: string, id: string, options: ProjectOptions = {}) {
  const root = await projectRoot(path);
  const current = await context(root, options);
  const kit = await readKit(id);
  return apply(root, options, current, await pinKit(kit, current.facts));
}
const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every((v) => b.includes(v));
function openStyle(style: string) {
  const { slant, weight, variable } = parseStyle(style);
  return (variable ? 'variable' : String(weight)) + (slant === 'italic' ? ' italic' : '');
}

export async function addFont(path: string, input: Request, options: ProjectOptions = {}) {
  const root = await projectRoot(path);
  const request = purchaseSchema.parse({
    ...input,
    profile: options.profile ?? input.profile ?? (await localProfile(root)),
    prepareCart: false,
  });
  ensure(request.use === 'web', 'Project installation supports website embedding only.');
  const resolved = await resolveFont(request, false, options.offline);
  if ('status' in resolved) return agentPlan(resolved);
  ensure(resolved.source !== 'demo', 'Simulations cannot be added to a project.');
  const facts = details.parse(
    Object.fromEntries(
      Object.keys(details.shape)
        .filter((k) => request[k as keyof typeof request] !== undefined)
        .map((k) => [k, request[k as keyof typeof request]]),
    ),
  );
  const settings = { ...options, profile: request.profile, facts: { ...options.facts, ...facts } };
  const current = await context(root, settings);
  const locked = (await readLock(root, true)).lock;
  if (resolved.source === 'open') {
    const styles = (request.styles ?? ['400']).map(openStyle);
    const matches = (f: LockedFont) =>
      f.source === 'fontsource' &&
      f.id === resolved.id.slice(5) &&
      styles.every((v) => f.styles.includes(v)) &&
      sameSet(f.subsets, request.subsets ?? ['latin']);
    if (locked.fonts.some(matches)) return apply(root, settings, current);
    if (options.offline) {
      for (const kit of current.kits)
        if (kit.kind === 'open' && kit.source === resolved.url && sameSet(styles, kit.styles)) {
          const entry = await pinKit(kit);
          if (matches(entry)) return apply(root, settings, current, entry);
        }
      ensure(
        false,
        'No exact open kit in the local library. Add it online or select a saved kit by ID.',
      );
    }
    const plan = await requestFont({ ...request, font: resolved.id, sellerUrl: undefined });
    if (plan.kit?.kind !== 'open') return agentPlan(plan);
    current.kits.unshift(plan.kit);
    return apply(root, settings, current, await pinKit(plan.kit));
  }
  const styles = request.styles;
  // Reuse only an exact origin, family, owner, domain and set of styles. A fuzzy
  // match, receipt by itself or a broader package is a reason to check first.
  const exact = (k: Kit) =>
    k.kind !== 'open' &&
    k.source === resolved.url &&
    same(k.family, resolved.family) &&
    styles &&
    sameSet(styles.map(normalize), k.styles.map(normalize));
  const candidates = current.kits.filter(exact);
  if (candidates.length === 1) {
    const entry = await pinKit(candidates[0]!, current.facts);
    return apply(root, settings, current, entry);
  }
  if (candidates.length > 1)
    return {
      status: 'choose_kit',
      kitIds: candidates.map((k) => k.id),
      instruction: 'Check the original term and files. Add the correct kit by ID.',
    };
  if (options.offline)
    return {
      status: 'needs_kit',
      font: resolved,
      instruction:
        'No exact authorized kit found. Check existing rights and use buy_font online if needed.',
    };
  const plan = await requestFont(
    { ...request, font: resolved.source === 'web' ? request.font : resolved.id },
    false,
  );
  return agentPlan(plan);
}

// File paths come from a trusted client root or local launch configuration only.
export const projectToolSchema = z.strictObject({
  action: z.enum(['add', 'install', 'audit']),
  kitId: z
    .string()
    .uuid()
    .optional()
    .describe(
      'For add, the delivered kit ID. Commercial kits require a matching profile and confirmed web rights.',
    ),
  profile: projectName.optional(),
  offline: z.boolean().optional(),
});
export async function projectAction(path: string, input: z.input<typeof projectToolSchema>) {
  const { action, kitId, ...options } = projectToolSchema.parse(input);
  if (action === 'add') {
    ensure(kitId, 'Choose a delivered kit ID for add.');
    return addKit(path, kitId, options);
  }
  ensure(!kitId, 'kitId is only used with add.');
  return action === 'audit' ? auditProject(path, options) : installProject(path, options);
}
