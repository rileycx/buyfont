import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { version } from '../src/version.js';
import { cartProvider, selectionProvider } from '../src/capabilities.js';
import { directory } from '../src/catalog/index.js';

const json = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
test('both local marketplaces install the same skill and versioned stdio command', async () => {
  const root = 'plugins/buyfont/';
  const [pkg, codex, claude, manifest, mcp, client] = await Promise.all(
    [
      'package.json',
      '.agents/plugins/marketplace.json',
      '.claude-plugin/marketplace.json',
      root + 'plugin.json',
      root + 'mcp.json',
      root + '.claude-plugin/plugin.json',
    ].map(json),
  );
  assert.equal(version, pkg.version);
  assert.equal(codex.name, claude.name);
  assert.equal(codex.plugins[0].source.path, claude.plugins[0].source);
  assert.equal(codex.plugins[0].policy.installation, 'AVAILABLE');
  assert.equal(client.version, version);
  assert.equal(manifest.version, version);
  assert.deepEqual(client.mcpServers, mcp.mcpServers);
  assert.deepEqual(mcp.mcpServers, {
    buyfont: {
      type: 'stdio',
      command: 'npx',
      args: [
        '--yes',
        '--prefer-offline',
        'https://github.com/rileycx/buyfont/releases/download/v' +
          version +
          '/buyfont-' +
          version +
          '.tgz',
        'mcp',
      ],
    },
  });
  for (const font of directory)
    if (cartProvider(font) || selectionProvider(font))
      assert.ok(client.network.hosts.includes(new URL(font.url).hostname));
  const files = (await readdir(root, { recursive: true })).map((s) => s.replaceAll('\\', '/'));
  assert.ok(files.includes('skills/buy-font/SKILL.md'));
  assert.ok(!files.some((s) => s.includes('hooks') || /\.(sh|js|cjs|mjs|exe)$/.test(s)));
});
