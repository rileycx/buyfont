// Build from a fresh production-only dependency tree. No user configuration or browser profile.
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, cp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { strict as assert } from 'node:assert';
import { zipSync, unzipSync } from 'fflate';
import { distribution } from './check-pack.mjs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const out = resolve('artifacts');
const stage = await mkdtemp(join(tmpdir(), 'buyfont-build-'));
const root = join(stage, 'source');
const home = join(stage, 'library');
const manifest = {
  manifest_version: '0.3',
  name: 'buyfont',
  display_name: 'Buyfont',
  version: pkg.version,
  description: 'Find the right web license, prepare a seller cart and collect the font files.',
  long_description:
    'Start with a font name, CSS or a public product URL. Download licensed open files or prepare supported foundry carts. A trusted host asks the buyer to confirm the exact total and licensee. Direct submission requires a separately connected seller. Browser cart preparation needs a compatible Chromium installation. See the setup guide for details.',
  author: { name: 'Buyfont contributors', url: pkg.homepage },
  homepage: pkg.homepage,
  documentation: pkg.homepage.replace('#readme', '/blob/main/docs/agents.md'),
  support: pkg.bugs.url,
  privacy_policies: [pkg.homepage.replace('#readme', '/blob/main/SECURITY.md')],
  icon: 'icon.png',
  license: pkg.license,
  keywords: pkg.keywords,
  server: {
    type: 'node',
    entry_point: 'dist/cli.js',
    mcp_config: { command: 'node', args: ['${__dirname}/dist/cli.js', 'mcp'] },
  },
  compatibility: { platforms: ['darwin', 'linux', 'win32'], runtimes: { node: pkg.engines.node } },
};
async function server(dir, fn) {
  const client = new Client({ name: 'buyfont-bundle-test', version: pkg.version });
  const args = manifest.server.mcp_config.args.map((s) => s.replace('${__dirname}', () => dir));
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args,
        env: { BUYFONT_HOME: home },
        cwd: stage,
        stderr: 'ignore',
      }),
    );
    const { tools } = await client.listTools();
    return await fn(
      client,
      tools.map(({ name, description }) => ({ name, description })),
    );
  } finally {
    await client.close();
  }
}

const entries = Object.create(null);
async function collect(subdir = '') {
  const children = await readdir(join(root, subdir), { withFileTypes: true });
  for (const item of children.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (item.name.startsWith('.')) continue;
    const path = (subdir ? subdir + '/' : '') + item.name;
    if (item.isDirectory()) await collect(path);
    if (item.isFile()) entries[path] = await readFile(join(root, path));
  }
}
try {
  await mkdir(root);
  for (const name of [...distribution, 'package-lock.json']) {
    const target = join(root, name);
    await mkdir(dirname(target), { recursive: true });
    await cp(name, target);
  }
  await cp('extension/icon512.png', join(root, 'icon.png'));
  assert(process.env.npm_execpath, 'Use npm run bundle:mcpb');
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'],
    { cwd: root, stdio: 'inherit' },
  );
  await rm(join(root, 'package-lock.json'));
  manifest.tools = await server(root, (_, tools) => tools);
  assert(manifest.tools.some((t) => t.name === 'buy_font'));
  await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  await collect();
  const payload = zipSync(entries, { mtime: new Date(2000, 0, 1), level: 6 });
  // Exercise the distributed bytes without relying on the project working directory.
  const dest = join(stage, 'unpacked');
  for (const [file, data] of Object.entries(unzipSync(payload))) {
    const target = join(dest, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
  }
  await server(dest, async (client, tools) => {
    assert.deepEqual(tools, manifest.tools);
    assert(tools.some((t) => t.name === 'project_fonts'));
    const plan = await client.callTool({
      name: 'plan_fonts',
      arguments: { fonts: ['Inter Bold', 'Klavika'], offline: true },
    });
    assert.deepEqual(
      plan.structuredContent.items.map((f) => f.status),
      ['open_catalog', 'verify_seller'],
    );
    const query = await client.callTool({ name: 'buy_font', arguments: { font: 'foundry:jtd:oculi' } });
    assert.equal(query.structuredContent?.status, 'needs_info');
    const demo = await client.callTool({ name: 'demo_purchase', arguments: {} });
    assert.equal(demo.structuredContent?.status, 'awaiting_approval');
    assert.equal(demo.structuredContent.reviewUrl, undefined);
    assert.equal(demo.structuredContent.review.phase, 'pending');
    assert(tools.some((t) => t.name === 'save_project'));
    assert(!entries['dist/app.js'] && !entries['dist/index.html']);
  });
  await mkdir(out, { recursive: true });
  const name = 'buyfont-' + pkg.version + '.mcpb';
  await writeFile(join(out, name), payload);
  console.log(
    `Verified ${name} · ${manifest.tools.length} tools · ${Object.keys(entries).length} files · ${payload.length} bytes`,
  );
} finally {
  await rm(stage, { recursive: true, force: true });
}
