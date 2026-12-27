import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, rm, readdir, symlink, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { isolated, sample } from './fixtures.js';
import { addFont, addKit, installProject, auditProject } from '../src/project/index.js';
import { checkUsage } from '../src/project/source.js';
import { profile, saveKit } from '../src/vault.js';
import { askAgentReview, claimReview, reportOrder } from '../src/checkout/ledger.js';
import { decide } from '../src/checkout/seller.js';
import { collectOrder } from '../src/checkout/collect.js';
import { verifiedTerms } from '../src/checkout/terms.js';

const cli = promisify(execFile);
const asset = await readFile('dist/assets/instrument.woff2');
const license = await readFile('dist/assets/instrument.LICENSE.txt');
const projectFacts = { domain: 'example.org', licensee: 'Example Studio', monthlyPageviews: 25000 };
const rights = {
  selfHost: true as const,
  renewalAt: null,
  expiresAt: null,
  limits: { monthlyPageviews: 25000 },
};
const hostFaces = [{ file: 'bold.woff2', selection: 'Bold', weight: 700, slant: 'normal' }];
async function site(t: TestContext) {
  const path = await mkdtemp(join(tmpdir(), 'buyfont-site-'));
  t.after(() => rm(path, { recursive: true, force: true }));
  return { path, lock: join(path, 'fonts.lock'), out: join(path, 'public/fonts/buyfont') };
}
async function open(weight = 400) {
  const file = 'instrument-serif-latin-' + weight + '-normal.woff2';
  return saveKit(
    {
      family: 'Instrument Serif',
      license: 'OFL-1.1',
      styles: [String(weight)],
      kind: 'open',
      source: 'https://fontsource.org/fonts/instrument-serif',
    },
    {
      [file]: asset,
      'LICENSE.txt': license,
      'fonts.css': Buffer.from(
        `@font-face {font-family: "Instrument Serif";font-weight: ${weight};font-style: normal;src: url("./${file}") format("woff2");}`,
      ),
      'source.json': Buffer.from(
        JSON.stringify({
          package: '@fontsource/instrument-serif',
          version: '6.0.0',
          subsets: ['latin'],
        }),
      ),
    },
  );
}
async function reported(withRights = true) {
  const terms = { ...sample(), ...(withRights ? { webGrant: rights } : {}) };
  const { id } = await askAgentReview(terms);
  await decide(id, true);
  await claimReview(id, terms);
  await reportOrder(id, { orderId: 'ABC-999', licenseId: 'PRIVATE-100', total: terms.total });
  return id;
}
const attachments = {
  'delivery.zip': Buffer.from(
    zipSync({
      'fonts/bold.woff2': asset,
      'license.txt': Buffer.from('private license text'),
      'receipt.txt': Buffer.from('private receipt text'),
    }),
  ),
};
test('open lock restores exact versioned assets in a new clone and merges additions', async (t) => {
  await isolated(t);
  const a = await site(t),
    b = await site(t);
  const one = await open();
  assert.equal((await addKit(a.path, one.id)).status, 'installed');
  const two = await open(700);
  assert.equal((await addKit(a.path, two.id)).status, 'installed');
  assert.equal((await addKit(a.path, one.id)).status, 'unchanged');
  const before = await readFile(a.lock, 'utf8');
  assert(!before.includes(one.id) && !before.includes('location') && !before.includes('source.json'));
  assert.deepEqual(JSON.parse(before).fonts[0].styles, ['400', '700']);
  const outNames = await readdir(a.out, { recursive: true });
  assert(!outNames.some((f) => f.endsWith('json')));
  await copyFile(a.lock, b.lock);
  process.env.BUYFONT_HOME = join(process.env.BUYFONT_HOME!, 'fresh');
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    calls.push(url);
    return new Response(url.endsWith('/LICENSE') ? license : asset);
  });
  await assert.rejects(installProject(b.path, { offline: true }), /absent/);
  assert.equal(calls.length, 0);
  const restored = await installProject(b.path);
  assert.equal(restored.status, 'installed');
  assert.equal(calls.length, 3);
  assert(
    calls.every((u) =>
      u.startsWith('https://cdn.jsdelivr.net/npm/@fontsource/instrument-serif@6.0.0/'),
    ),
  );
  assert.equal((await installProject(b.path, { offline: true })).status, 'unchanged');
  assert.equal((await auditProject(b.path)).ok, true);
  assert.equal(await readFile(b.lock, 'utf8'), before);
  const c = await site(t);
  await copyFile(b.lock, c.lock);
  assert.equal((await installProject(c.path, { offline: true })).status, 'installed');
  assert.equal(calls.length, 3);
  assert.deepEqual(await readFile(join(a.out, 'fonts.css')), await readFile(join(b.out, 'fonts.css')));
});
test('broken or edited project files are reported without deleting user changes', async (t) => {
  await isolated(t);
  const a = await site(t);
  const { id } = await open();
  await addKit(a.path, id);
  const before = await readFile(a.lock, 'utf8');
  const path = join(a.out, 'fonts.css');
  await rm(path);
  assert.equal((await auditProject(a.path)).ok, false);
  await installProject(a.path, { offline: true });
  await writeFile(path, 'edited');
  const check = await auditProject(a.path);
  assert(check.issues.includes('Changed fonts.css'));
  await assert.rejects(installProject(a.path), /edited/);
  assert.equal(await readFile(path, 'utf8'), 'edited');
  assert.equal(await readFile(a.lock, 'utf8'), before);
  await assert.rejects(
    cli(process.execPath, ['dist/cli.js', 'audit', '--project', a.path, '--json']),
    (e) => JSON.parse((e as { stdout: string }).stdout).ok === false,
  );
});
test('unrelated output, symbolic links, fabricated assets and changed downloads cannot replace a site', async (t) => {
  await isolated(t);
  const a = await site(t),
    b = await site(t),
    c = await site(t);
  const { id } = await open();
  await symlink(b.path, join(a.path, 'public'), 'dir');
  await assert.rejects(addKit(a.path, id), /link/);
  await mkdir(b.out, { recursive: true });
  await writeFile(join(b.out, 'notes'), 'mine');
  await assert.rejects(addKit(b.path, id), /unrecognized/);
  await addKit(c.path, id);
  const lock = JSON.parse(await readFile(c.lock, 'utf8'));
  await rm(c.out, { recursive: true });
  lock.fonts[0].files[0].file = '../private.woff2';
  await writeFile(c.lock, JSON.stringify(lock));
  await assert.rejects(installProject(c.path));
  lock.fonts[0].files[0].file = 'instrument-serif-latin-400-normal.woff2';
  await writeFile(c.lock, JSON.stringify(lock));
  process.env.BUYFONT_HOME = join(process.env.BUYFONT_HOME!, 'fresh');
  t.mock.method(
    globalThis,
    'fetch',
    async (url: string) =>
      new Response(url.endsWith('/LICENSE') ? license : Buffer.concat([asset, Buffer.from('changed')])),
  );
  await assert.rejects(installProject(c.path), /locked hash/);
  await assert.rejects(readdir(c.out), { code: 'ENOENT' });
  assert.equal(await readFile(join(b.out, 'notes'), 'utf8'), 'mine');
});
test('commercial install requires matching private proof, website, owner, grant and verified tier', async (t) => {
  await isolated(t);
  const a = await site(t);
  const id = await reported();
  await assert.rejects(
    collectOrder(id, attachments, [{ ...hostFaces[0], file: 'wrong.woff2' }]),
    /mapping/,
  );
  await collectOrder(id, attachments, hostFaces);
  await profile('studio', projectFacts);
  const install = await addKit(a.path, id, { profile: 'studio' });
  assert(install.ok && install.warnings.length);
  const restored = await addFont(a.path, {
    font: 'Example Sans',
    sellerUrl: sample().productUrl,
    styles: ['Bold'],
    profile: 'studio',
  });
  assert.equal(restored.status, 'unchanged');
  const meta = await readFile(a.lock, 'utf8');
  assert.doesNotMatch(
    meta,
    /ABC-999|PRIVATE-100|example.org|Example Studio|orderId|licensee|wallet|receipt|order\.json/,
  );
  assert(!meta.includes(id));
  assert(!meta.includes('bold.woff2'));
  assert.match(meta, /face-1\.woff2/);
  const files = await readdir(a.out, { recursive: true });
  assert(!files.some((name) => /\.(txt|pdf|json|zip)/.test(name)));
  assert.equal((await auditProject(a.path, { profile: 'studio' })).ok, true);
  for (const update of [
    { domain: 'other.example' },
    { licensee: 'Another Customer' },
    { monthlyPageviews: 25001 },
    { monthlyPageviews: undefined },
  ]) {
    const facts = { ...projectFacts, ...update };
    assert.equal((await auditProject(a.path, { facts })).ok, false);
    await assert.rejects(installProject(a.path, { facts }));
  }
  await assert.rejects(installProject(a.path), /missing/);
  const tampered = JSON.parse(meta);
  tampered.fonts[0].webGrant.limits.monthlyPageviews = 1000000;
  await writeFile(a.lock, JSON.stringify(tampered));
  await assert.rejects(installProject(a.path, { profile: 'studio' }), /differ/);
});
test('paperwork alone cannot authorize a web install', async (t) => {
  await isolated(t);
  const a = await site(t);
  const id = await reported(false);
  await assert.rejects(collectOrder(id, attachments, hostFaces), /self-hosting/);
  await collectOrder(id, attachments);
  await assert.rejects(addKit(a.path, id, { facts: projectFacts }), /hosting/);
  await assert.rejects(readFile(a.lock), { code: 'ENOENT' });
});
test('hosting limits bind to the approved order and an expired term blocks deployment', async (t) => {
  await isolated(t);
  assert.throws(() => verifiedTerms({ ...sample(), webGrant: { ...rights, limits: {} } }), /limit/);
  assert.throws(
    () => verifiedTerms({ ...sample(), webGrant: { ...rights, limits: { monthlyPageviews: 100 } } }),
    /limit/,
  );
  const now = Date.now();
  const earlier = new Date(now - 1000).toISOString(),
    later = new Date(now + 86400000).toISOString();
  assert.throws(() => checkUsage({ ...rights, expiresAt: earlier }, projectFacts, now), /expiry/);
  assert.throws(() => checkUsage({ ...rights, renewalAt: earlier }, projectFacts, now), /renewal/);
  assert.throws(() => checkUsage({ ...rights, validFrom: later }, projectFacts, now), /not started/);
  assert.match(checkUsage({ ...rights, renewalAt: later }, projectFacts, now).join(), /Upcoming/);
  const terms = { ...sample(), webGrant: rights };
  const { id } = await askAgentReview(terms);
  await decide(id, true);
  await assert.rejects(
    claimReview(id, { ...terms, webGrant: { ...rights, expiresAt: later } }),
    /changed/,
  );
});

test('only this local project can use the linked owner and no buyer data goes into version control', async (t) => {
  const home = await isolated(t);
  const a = await site(t),
    b = await site(t);
  const { linkProfile, unlinkProfile, localProfile } = await import('../src/project/profile.js');
  await profile('studio', projectFacts);
  await profile('other', { ...projectFacts, domain: 'other.example' });
  assert.equal(await localProfile(a.path), undefined);
  assert.equal((await linkProfile(a.path, 'studio')).linked, true);
  assert.equal(await localProfile(a.path), 'studio');
  await assert.rejects(linkProfile(a.path, 'other'), /already/);
  assert.deepEqual(await readdir(a.path), []);
  const saved = await readdir(join(home, 'projects.d'));
  assert.equal(saved.length, 1);
  assert.ok(!(await readFile(join(home, 'projects.d', saved[0]!), 'utf8')).includes(a.path));
  assert.equal(await localProfile(b.path), undefined);
  const id = await reported();
  await collectOrder(id, attachments, hostFaces);
  assert.equal((await addKit(a.path, id)).ok, true);
  await copyFile(a.lock, b.lock);
  await assert.rejects(installProject(b.path), /missing/);
  assert.equal((await unlinkProfile(a.path)).linked, false);
  assert.equal((await auditProject(a.path)).ok, false);
  assert.equal((await auditProject(a.path, { profile: 'studio' })).ok, true);
});
