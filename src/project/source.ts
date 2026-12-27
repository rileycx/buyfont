import { parse } from 'postcss';
import { lstat, readFile, link, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { isDeepStrictEqual } from 'node:util';
import { verifyOpenLicense } from '../providers/open.js';
import { digest, verifiedFile, checkWoff2, type Files, home, privateDir, uid } from '../vault.js';
import { fetchBytes } from '../net.js';
import { label, ensure, type Kit, type Details } from '../types.js';
import { faceSchema } from '../checkout/delivery.js';
import { grantMetrics, quoteSchema, orderSchema, verifiedTerms } from '../checkout/terms.js';
import {
  entryKey,
  validateLock,
  type OpenEntry,
  type LockedFont,
  type CommercialEntry,
} from './lock.js';

const sourceSchema = z.object({
  package: z.string(),
  version: z.string(),
  subsets: z.array(z.string()),
});
const recordSchema = z.object({
  simulation: z.literal(false).optional(),
  quote: quoteSchema,
  order: orderSchema,
  faces: z.array(faceSchema).min(1).max(40),
});
const reference = (kit: Kit) => digest(Buffer.from('buyfont-kit-v1/' + kit.id));

async function lockOpen(kit: Kit): Promise<OpenEntry> {
  const origin = sourceSchema.parse(JSON.parse((await verifiedFile(kit, 'source.json')).toString()));
  const [provider, id] = origin.package.split('/');
  const variable = provider === '@fontsource-variable';
  ensure(
    id &&
      (variable || provider === '@fontsource') &&
      origin.package === provider + '/' + id &&
      kit.source === 'https://fontsource.org/fonts/' + id,
    'Unexpected open kit source.',
  );
  const license = await verifiedFile(kit, 'LICENSE.txt');
  verifyOpenLicense(kit.license, license);
  // Recover only descriptors from the validated, Buyfont-generated sheet. The
  // lock never includes source CSS, external URLs or arbitrary CSS declarations.
  const sheet = parse((await verifiedFile(kit, 'fonts.css')).toString());
  const files: OpenEntry['files'] = [];
  for (const rule of sheet.nodes) {
    ensure(
      rule.type === 'atrule' && rule.name === 'font-face' && rule.nodes,
      'Unexpected open kit stylesheet.',
    );
    const fields = new Map<string, string>();
    for (const node of rule.nodes) {
      ensure(node.type === 'decl' && !fields.has(node.prop), 'Unexpected open kit declaration.');
      fields.set(node.prop, node.value);
    }
    const file = fields.get('src')?.match(/^url\("\.\/([a-z0-9-]+\.woff2)"\) format\("woff2"\)$/)?.[1];
    const slant = fields.get('font-style');
    const weight = (fields.get('font-weight') ?? '').split(' ').map(Number);
    ensure(
      file &&
        fields.get('font-family') === JSON.stringify(kit.family) &&
        (slant === 'normal' || slant === 'italic') &&
        weight.length === (variable ? 2 : 1),
      'Unexpected open font descriptors.',
    );
    const selection =
      (variable ? 'variable' : String(weight[0])) + (slant === 'italic' ? ' italic' : '');
    const raw = await verifiedFile(kit, file);
    checkWoff2(raw);
    const unicodeRange = fields.get('unicode-range');
    files.push({
      file,
      selection,
      slant,
      weight: variable ? [weight[0]!, weight[1]!] : weight[0]!,
      sha256: digest(raw),
      ...(unicodeRange ? { unicodeRange } : {}),
    });
  }
  return {
    source: 'fontsource',
    family: kit.family,
    styles: kit.styles,
    files,
    id,
    version: origin.version,
    variable,
    subsets: origin.subsets,
    license: kit.license,
    licenseSha256: digest(license),
  };
}

const ownerKey = (s: string) => s.toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
export function checkUsage(grant: CommercialEntry['webGrant'], facts: Details, now = Date.now()) {
  if (grant.validFrom) ensure(Date.parse(grant.validFrom) <= now, 'The licensed term has not started.');
  const warnings: string[] = [];
  for (const [when, kind] of [
    [grant.expiresAt, 'expiry'],
    [grant.renewalAt, 'renewal'],
  ] as const) {
    if (!when) continue;
    const remaining = Date.parse(when) - now;
    ensure(
      remaining > 0,
      'The ' + kind + ' date has passed. Confirm current seller rights before deployment.',
    );
    if (remaining <= 30 * 86400000) warnings.push('Upcoming ' + kind + ' on ' + when + '.');
  }
  for (const field of grantMetrics) {
    const limit = grant.limits[field];
    if (limit == null) continue;
    const current = facts[field];
    ensure(current !== undefined, 'Provide the current ' + field + ' figure for this project.');
    ensure(
      current <= limit,
      'The project exceeds the licensed ' + field + ' limit. Ask the seller for an upgrade.',
    );
  }
  return warnings;
}

async function lockCommercial(kit: Kit, facts: Details): Promise<CommercialEntry> {
  ensure(
    kit.kind === 'direct' || kit.kind === 'imported',
    'A simulation cannot authorize a project installation.',
  );
  ensure(
    facts.domain &&
      facts.licensee &&
      kit.domain === facts.domain &&
      kit.licensee &&
      ownerKey(kit.licensee) === ownerKey(facts.licensee),
    'Check the licensed domain and legal owner against the current project.',
  );
  ensure(
    kit.files.some((f) => f.name === 'order.json'),
    'This record has no approved order with structured self-hosting rights. Keep the documents private.',
  );
  const record = JSON.parse((await verifiedFile(kit, 'order.json')).toString());
  ensure(
    record?.quote?.terms?.webGrant,
    'No confirmed self-hosting grant. Consult the original license and seller.',
  );
  ensure(record?.faces?.length, 'No seller-confirmed web file mapping. Keep this delivery private.');
  const { quote, order, faces } = recordSchema.parse(record);
  const terms = verifiedTerms(quote.terms);
  const { scope, webGrant } = terms;
  ensure(
    webGrant &&
      scope.domain === kit.domain &&
      scope.licensee === kit.licensee &&
      scope.family === kit.family &&
      isDeepStrictEqual(scope.styles, kit.styles) &&
      order.orderId === kit.orderId &&
      order.licenseId === kit.licenseId &&
      isDeepStrictEqual(terms.total, order.total),
    'The saved order does not match the licensed project.',
  );
  checkUsage(webGrant, facts);
  for (const name of ['receipt', 'license']) {
    const doc = kit.files.find((f) => [name + '.pdf', name + '.txt'].includes(f.name));
    ensure(doc, 'The original license or receipt is missing.');
    await verifiedFile(kit, doc.name);
  }
  const files: CommercialEntry['files'] = [];
  for (const face of faces) {
    const data = await verifiedFile(kit, face.file);
    checkWoff2(data);
    // Delivery filenames can contain an order number or a buyer's name.
    // Keep the originals in the private kit and use neutral names for the site.
    files.push({ ...face, file: 'face-' + (files.length + 1) + '.woff2', sha256: digest(data) });
  }
  const proofSha256 = digest(
    Buffer.from(JSON.stringify(kit.files.map(({ name, sha256 }) => [name, sha256]))),
  );
  return {
    source: 'commercial',
    family: label.parse(kit.family),
    styles: kit.styles,
    reference: reference(kit),
    proofSha256,
    files,
    webGrant,
  };
}
export async function pinKit(kit: Kit, facts: Details = {}): Promise<LockedFont> {
  const entry = kit.kind === 'open' ? await lockOpen(kit) : await lockCommercial(kit, facts);
  return validateLock({ version: 1, fonts: [entry] }).fonts[0]!;
}

export async function commercialKit(entry: CommercialEntry, kits: Kit[], facts: Details) {
  const kit = kits.find((k) => reference(k) === entry.reference);
  ensure(
    kit,
    'The matching private kit is missing. Restore the buyer’s original library. Do not repurchase.',
  );
  const local = await pinKit(kit, facts);
  ensure(
    entryKey(local) === entryKey(entry),
    'The lock and the original purchase or license differ. Check both before installation.',
  );
  return kit;
}

export async function getFiles(entry: LockedFont, kits: Kit[], facts: Details, offline: boolean) {
  const files: Files = {};
  let bytes = 0;
  const accept = (name: string, data: Buffer, hash: string) => {
    ensure((bytes += data.length) <= 60_000_000, 'Locked kit is too large.');
    ensure(digest(data) === hash, 'The file differs from the locked hash. Check its source.');
    if (name.endsWith('.woff2')) checkWoff2(data);
    files[name] = data;
  };
  if (entry.source === 'commercial') {
    const kit = await commercialKit(entry, kits, facts);
    for (const a of entry.files) {
      const original = kit.files.find((f) => f.sha256 === a.sha256 && /\.woff2$/i.test(f.name));
      ensure(original, 'The original commercial web file is missing.');
      accept(a.file, await verifiedFile(kit, original.name), a.sha256);
    }
    return files;
  }
  // Restore from matching local bytes, or a hard-coded, versioned package on
  // jsDelivr. Nothing from the lock can supply a host, path or executable.
  const base =
    'https://cdn.jsdelivr.net/npm/' +
    (entry.variable ? '@fontsource-variable/' : '@fontsource/') +
    entry.id +
    '@' +
    entry.version;
  const local = kits.filter(
    (k) => k.kind === 'open' && k.source === 'https://fontsource.org/fonts/' + entry.id,
  );
  const cache = join(home(), 'open-cache');
  const retrieved = new Map<string, Buffer>();
  async function load(name: string, hash: string) {
    const hit = local.find((k) => k.files.some((f) => f.name === name && f.sha256 === hash));
    if (hit) return verifiedFile(hit, name);
    const cached = join(cache, hash);
    const hitCache = await lstat(cached).catch((e) => {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      return undefined;
    });
    if (hitCache) {
      ensure(
        (await lstat(cache)).isDirectory() && hitCache.isFile() && hitCache.size <= 16_000_000,
        'Check the open font cache.',
      );
      return readFile(cached);
    }
    ensure(!offline, 'The exact open assets are absent from the local library. Retry install online.');
    const bytes = await fetchBytes(
      base + (name === 'LICENSE.txt' ? '/LICENSE' : '/files/' + name),
      {},
      name === 'LICENSE.txt' ? 300_000 : 16_000_000,
    );
    retrieved.set(hash, bytes);
    return bytes;
  }
  const license = await load('LICENSE.txt', entry.licenseSha256);
  verifyOpenLicense(entry.license, license);
  accept('LICENSE.txt', license, entry.licenseSha256);
  for (const a of entry.files) accept(a.file, await load(a.file, a.sha256), a.sha256);
  // Only verified public packages enter this content-addressed private cache.
  // A lost cache or a read-only home must not prevent a verified install.
  for (const [hash, bytes] of retrieved) {
    const save = async () => {
      await privateDir(cache);
      const temp = join(cache, uid() + '.tmp');
      await writeFile(temp, bytes, { mode: 0o600, flag: 'wx' });
      try {
        await link(temp, join(cache, hash));
      } finally {
        await unlink(temp);
      }
    };
    await save().catch(() => {});
  }
  return files;
}
