import { buffer } from 'node:stream/consumers';
import { crc32 } from 'node:zlib';
import { fromBufferPromise, type Entry } from 'yauzl';
import { BuyfontError, ensure } from './types.js';
import { digest, portableName, pretty, type Files } from './vault.js';

const roles = ['license', 'receipt'] as const;
type Role = (typeof roles)[number];
const key = (s: string) => s.normalize('NFC').toLowerCase();
const explicit = /^(license|receipt)\.(pdf|txt)$/i;
const woff = /\.woff2$/i;
const archive = /\.zip$/i;
export const isAttachment = (name: string) =>
  portableName(name) && (explicit.test(name) || woff.test(name) || archive.test(name));

// An archive is evidence submitted by the buyer. Its filenames never establish web rights.
// Prefer an explicit attachment and request help for unclear documents or competing matches.
function documentRole(path: string, leaf: string): Role | undefined {
  if (!/\.(?:txt|pdf)$/i.test(leaf)) return;
  const words = (s: string) =>
    s
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^\p{L}]+/u);
  const parts = words(leaf);
  const receipt = parts.some((w) => /^(receipt|invoice)$/.test(w));
  const license = parts.some((w) => /^(eula|licen[cs]e|web(?:font)?licen[cs]e)$/.test(w));
  if (receipt === license) return;
  if (words(path).some((w) => /^(draft|trial|sample|preview|demo|example|proforma|template)$/.test(w)))
    return;
  if (receipt) return 'receipt';
  if (!words(path).some((w) => /^(desktop|app|ebook|server|broadcast|social)$/.test(w)))
    return 'license';
}

async function unpack(bytes: Buffer, files: Files, supplied: Set<Role>) {
  const zip = await fromBufferPromise(bytes, { strictFileNames: true, validateEntrySizes: true });
  ensure(zip.entryCount <= 512, 'Choose a ZIP with at most 512 entries.');
  const selected = new Map<string, Entry>();
  const names = new Set(Object.keys(files).map(key));
  const found = new Set<Role>();
  let size = Object.values(files).reduce((n, value) => n + value.length, 0);
  for await (const entry of zip.eachEntry()) {
    const path = entry.fileName;
    ensure(path.length <= 1024 && !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(path), 'Unexpected ZIP filename.');
    const parts = path.split('/');
    if (path.endsWith('/') || parts.some((s) => s === '__MACOSX' || (s !== '.' && s.startsWith('.'))))
      continue;
    const leaf = parts.at(-1)!.normalize('NFC');
    const role = documentRole(path, leaf);
    if ((!role && !woff.test(leaf)) || (role && supplied.has(role))) continue;
    if (role) {
      ensure(
        !found.has(role),
        `More than one possible ${role} in this ZIP. Attach the original ${role} separately.`,
      );
      found.add(role);
    }
    const name = role ? role + leaf.slice(-4).toLowerCase() : leaf;
    const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
    ensure(
      !entry.isEncrypted() && (!mode || mode === 0x8000),
      'Use a ZIP containing regular, unencrypted files.',
    );
    ensure(portableName(name), 'Choose a webfont with a valid filename up to 200 bytes.');
    ensure(
      !names.has(key(name)),
      'Duplicate webfont names. Attach the intended WOFF2 files separately.',
    );
    ensure(
      entry.uncompressedSize > 0 &&
        entry.uncompressedSize < 16_000_000 &&
        (size += entry.uncompressedSize) <= 58_000_000,
      'Choose files under 16 MB each and 58 MB total after unpacking.',
    );
    names.add(key(name));
    selected.set(name, entry);
  }
  // Only read selected entries. No archive path is ever used as a filesystem path.
  const sources = [];
  for (const [name, entry] of selected) {
    const data = await buffer(await zip.openReadStreamPromise(entry));
    ensure(
      data.length === entry.uncompressedSize && crc32(data) === entry.crc32,
      'A file in the ZIP is damaged. Download the original again.',
    );
    files[name] = data;
    sources.push({ name, original: entry.fileName });
  }
  ensure(
    sources.length || supplied.size < 2,
    'No WOFF2 files found. Omit the ZIP to save just the documents.',
  );
  files['delivery.json'] = Buffer.from(pretty({ archiveSha256: digest(bytes), sources }));
}

export async function prepareDelivery(input: Files) {
  const files: Files = {};
  const supplied = new Set<Role>();
  const names = new Set<string>();
  let bundle: Buffer | undefined;
  let total = 0;
  ensure(Object.keys(input).length <= 32, 'Choose at most 32 attachments.');
  for (const [original, bytes] of Object.entries(input)) {
    const name = original.normalize('NFC');
    ensure(isAttachment(name), 'Attach one ZIP, the receipt, the license and optional WOFF2 files.');
    ensure(
      bytes.length && bytes.length < 16_000_000 && (total += bytes.length) <= 58_000_000,
      'Choose nonempty files under 16 MB each and 58 MB total.',
    );
    ensure(!names.has(key(name)), 'Choose unique file names.');
    names.add(key(name));
    if (archive.test(name)) {
      ensure(!bundle, 'Choose just one ZIP per order.');
      bundle = bytes;
    } else if (woff.test(name)) files[name] = bytes;
    else {
      const role = key(name).split('.')[0] as Role;
      ensure(!supplied.has(role), `Choose one ${role} per order.`);
      supplied.add(role);
      files[key(name)] = bytes;
    }
  }
  if (bundle) {
    try {
      await unpack(bundle, files, supplied);
    } catch (error) {
      if (error instanceof BuyfontError) throw error;
      throw new BuyfontError(
        'Cannot read this ZIP. Choose an intact, unencrypted seller ZIP or attach individual files.',
      );
    }
  }
  for (const role of roles) {
    ensure(
      files[role + '.txt'] || files[role + '.pdf'],
      `Attach the original ${role} as PDF or plain text.${bundle ? ' No clear match in this ZIP.' : ''}`,
    );
  }
  return files;
}
