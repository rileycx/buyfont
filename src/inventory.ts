import { lstat, readdir, readFile } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import { inspectFile, type Usage } from './identify.js';
import { ensure, friendly, normalize, same, type Details, type Kit } from './types.js';
import { digest, home, projectKits, verifiedFile } from './vault.js';

type RecordHint = Pick<Kit, 'id' | 'family' | 'styles' | 'kind'> & { identicalFiles: string[] };
export interface Finding {
  family: string;
  styles: string[];
  roles: Usage[];
  sources: string[];
  records: RecordHint[];
  warnings: string[];
}
export interface Inventory {
  filesChecked: number;
  includesProjectRecords: boolean;
  families: Finding[];
  skipped: { name: string; reason: string }[];
  limitReached: boolean;
}
export interface InputFile {
  name: string;
  bytes: Buffer;
}
type Project = Pick<Details, 'licensee' | 'domain'>;
const MAX_FILES = 250;
const MAX_BYTES = 64_000_000;
const MAX_FAMILIES = 400;
const files = /\.(?:css|woff2?|ttf|otf)$/i;
const clean = (name: string) => name.replace(/[\p{Cc}\p{Cf}]/gu, '�').slice(-500);

// Match only records visible to this licensee and site. A matching family is
// a lead. File equality is stronger evidence, but still says nothing about usage rights.
export async function inventory(
  input: Iterable<InputFile> | AsyncIterable<InputFile>,
  project: Project = {},
): Promise<Inventory> {
  const kits = await projectKits(project);
  const indexed = new Map<string, { kit: Kit; file: string }[]>();
  for (const kit of kits)
    for (const f of kit.files) {
      if (!/\.woff2$/i.test(f.name)) continue;
      const candidates = indexed.get(f.sha256) ?? [];
      candidates.push({ kit, file: f.name });
      indexed.set(f.sha256, candidates);
    }
  const report: Inventory = {
    filesChecked: 0,
    includesProjectRecords: !!(project.licensee && project.domain),
    families: [],
    skipped: [],
    limitReached: false,
  };
  const grouped = new Map<string, Finding>();
  let size = 0;
  const addRecord = (found: Finding, kit: Kit, exact?: string) => {
    let entry = found.records.find((r) => r.id === kit.id);
    if (!entry) {
      entry = {
        family: kit.family,
        styles: kit.styles,
        id: kit.id,
        kind: kit.kind,
        identicalFiles: [],
      };
      found.records.push(entry);
    }
    if (exact && !entry.identicalFiles.includes(exact)) entry.identicalFiles.push(exact);
  };
  for await (const { name: raw, bytes } of input) {
    const name = clean(raw);
    size += bytes.length;
    if (size > MAX_BYTES || report.filesChecked + report.skipped.length >= MAX_FILES) {
      report.limitReached = true;
      break;
    }
    try {
      const refs = await inspectFile(name, bytes, report);
      report.filesChecked++;
      const candidates = /\.woff2$/i.test(name) ? indexed.get(digest(bytes)) : undefined;
      for (const ref of refs) {
        const key = normalize(ref.family);
        let found = grouped.get(key);
        if (!found) {
          if (grouped.size >= MAX_FAMILIES) {
            report.limitReached = true;
            break;
          }
          found = { family: ref.family, styles: [], roles: [], sources: [], records: [], warnings: [] };
          for (const kit of kits) if (same(kit.family, ref.family)) addRecord(found, kit);
          grouped.set(key, found);
        }
        if (ref.warning && !found.warnings.includes(ref.warning)) found.warnings.push(ref.warning);
        if (!found.sources.includes(name)) found.sources.push(name);
        for (const role of ref.roles) if (!found.roles.includes(role)) found.roles.push(role);
        for (const style of ref.styles) if (!found.styles.includes(style)) found.styles.push(style);
        for (const { kit, file } of candidates ?? []) {
          const saved = await verifiedFile(kit, file).catch(() => undefined);
          if (saved?.equals(bytes)) addRecord(found, kit, name);
        }
      }
    } catch (e) {
      report.skipped.push({ name, reason: friendly(e) });
    }
  }
  report.families = Array.from(grouped.values()).sort(
    (a, b) =>
      Number(fallbackOnly(a)) - Number(fallbackOnly(b)) || a.family.localeCompare(b.family, 'en'),
  );
  return report;
}
export function fallbackOnly(f: Pick<Finding, 'roles'>) {
  return f.roles.length === 1 && f.roles[0] === 'fallback';
}

// Filesystem access is CLI/API only. Neither the HTTP server nor MCP accepts paths.
export async function inventoryPaths(roots: string[], project: Project = {}): Promise<Inventory> {
  ensure(
    roots.length > 0 && roots.length <= 32,
    'Supply one to 32 local files or project directories.',
  );
  const seen = new Set<string>();
  const skipped: Inventory['skipped'] = [];
  let entries = 0,
    candidates = 0,
    total = 0,
    limited = false;
  const vault = home();
  async function* walk(path: string, name: string, depth: number): AsyncGenerator<InputFile> {
    if (limited || seen.has(path)) return;
    if (++entries > 10_000) {
      limited = true;
      return;
    }
    seen.add(path);
    const skip = (reason: string) => {
      if (skipped.length < MAX_FILES) skipped.push({ name: clean(name), reason });
      else limited = true;
    };
    if (path === vault || path.startsWith(vault + sep)) {
      skip('Private library excluded.');
      return;
    }
    try {
      const stats = await lstat(path);
      if (stats.isSymbolicLink()) {
        if (!depth) skip('Choose the original folder or file.');
        return;
      }
      if (stats.isDirectory()) {
        if (depth >= 12) {
          skip('Directory is nested too deeply.');
          return;
        }
        const children = await readdir(path, { withFileTypes: true });
        for (const child of children.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
          if (limited) return;
          if (child.name.startsWith('.') || child.name === 'node_modules' || child.isSymbolicLink())
            continue;
          if (child.isDirectory() || (child.isFile() && files.test(child.name)))
            yield* walk(join(path, child.name), join(name, child.name), depth + 1);
        }
      } else if (stats.isFile() && files.test(path)) {
        if (++candidates > MAX_FILES) {
          limited = true;
          return;
        }
        if (stats.size >= (/\.css$/i.test(path) ? 2_000_000 : 16_000_000)) {
          skip('File too large.');
          return;
        }
        total += stats.size;
        if (total > MAX_BYTES) {
          limited = true;
          return;
        }
        yield { name, bytes: await readFile(path) };
      } else if (!depth) skip('Use a directory, stylesheet or supported font file.');
    } catch {
      skip('Unable to read this file or folder.');
    }
  }
  async function* collect() {
    for (const root of roots) {
      ensure(root.trim(), 'Specify a project path.');
      const path = resolve(root);
      yield* walk(path, basename(path), 0);
    }
  }
  const result = await inventory(collect(), project);
  result.skipped.push(...skipped);
  result.limitReached ||= limited;
  return result;
}
