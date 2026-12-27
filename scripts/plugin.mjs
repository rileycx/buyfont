import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { strict as assert } from 'node:assert';
import { zipSync } from 'fflate';

const check = process.argv.includes('--check');
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const { name, version, license, description, keywords, homepage } = pkg;
const root = 'plugins/buyfont';
const repository = 'https://github.com/rileycx/buyfont';
const url = repository + '/releases/download/v' + version + '/buyfont-' + version + '.tgz';
const publisher = { name: 'Buyfont contributors', url: repository };
const shared = {
  name,
  version,
  description,
  author: publisher,
  homepage,
  repository,
  license,
  keywords,
};
const server = { type: 'stdio', command: 'npx', args: ['--yes', '--prefer-offline', url, 'mcp'] };
const hosts = [
  'github.com',
  'release-assets.githubusercontent.com',
  'registry.npmjs.org',
  'api.fontsource.org',
  'data.jsdelivr.com',
  'cdn.jsdelivr.net',
  'mcp.shop.com',
  'djr.com',
  'www.swisstypefaces.com',
  'swisstypefaces.com',
  'pangrampangram.com',
  'node1.itoris.com',
  'lineto.com',
  'ohnotype.co',
  'www.generaltypestudio.com',
  'abcdinamo.com',
  'klim.co.nz',
  'www.grillitype.com',
  'commercialtype.com',
  'mass-driver.com',
  'store.mass-driver.com',
  'www.dopestype.com',
  'domicilefoundry.com',
  'store.domicilefoundry.com',
  'www.latinotype.com',
  'store.latinotype.com',
  'www.identity-letters.com',
  'store.identity-letters.com',
  'www.typedunord.com',
  'www.typejockeys.com',
  'fontdue.typejockeys.com',
  'jtdtype.com',
  'store.jtdtype.com',
  'fortfoundry.com',
  'store.fortfoundry.com',
].sort();
const portable = 'https://agent-plugins.org/schemas/1.0.0/';
const data = {
  'plugin.json': {
    $schema: portable + 'plugin.schema.json',
    ...shared,
    extensions: {
      'com.openai': {
        interface: {
          displayName: 'Buyfont',
          shortDescription: 'Find a web license and collect the font files',
          longDescription:
            'Identify fonts from CSS, check earlier purchases and get the web files. Prepare supported foundry carts. Review the exact owner and total before a paid order. Runs locally with Node.js 22.18 or later.',
          developerName: publisher.name,
          category: 'Productivity',
          capabilities: ['Read', 'Write'],
          websiteURL: homepage,
          privacyPolicyURL: repository + '/blob/main/SECURITY.md',
          defaultPrompt: [
            'Get Inter Bold as a web kit.',
            'Check which fonts in this stylesheet need a license.',
            'Buy ABC Diatype Regular for the studio site. Show me the final total and the license owner before you pay.',
          ],
          brandColor: '#FF8050',
          composerIcon: './assets/icon.png',
          logo: './assets/icon.png',
        },
      },
    },
  },
  'mcp.json': { $schema: portable + 'mcp.schema.json', mcpServers: { buyfont: server } },
  '.claude-plugin/plugin.json': { ...shared, network: { hosts }, mcpServers: { buyfont: server } },
};
const list = 'buyfont-tools';
const catalogs = {
  '.agents/plugins/marketplace.json': {
    name: list,
    interface: { displayName: 'Buyfont' },
    plugins: [
      {
        name,
        source: { source: 'local', path: './' + root },
        policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' },
        category: 'Productivity',
      },
    ],
  },
  '.claude-plugin/marketplace.json': {
    name: list,
    owner: publisher,
    description: 'Local web font search, licensing and delivery tools for agents.',
    plugins: [{ name, source: './' + root, description, version }],
  },
};
const config = await resolveConfig('package.json');
async function emit(path, bytes) {
  if (check) {
    const file = await readFile(path);
    assert.ok(file.equals(bytes), 'Stale ' + path + '. Run npm run plugin.');
  } else {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
}
const json = async (obj) =>
  Buffer.from(await format(JSON.stringify(obj), { ...config, parser: 'json' }));
const archive = Object.create(null);
for (const [path, obj] of Object.entries(catalogs)) await emit(path, await json(obj));
for (const [path, obj] of Object.entries(data)) archive[path] = await json(obj);
for (const path of [
  'LICENSE',
  'skills/buy-font/SKILL.md',
  'skills/buy-font/references/cli.md',
  'skills/buy-font/agents/openai.yaml',
])
  archive[path] = await readFile(path);
archive['assets/icon.png'] = await readFile('extension/icon512.png');
for (const [file, bytes] of Object.entries(archive)) await emit(root + '/' + file, bytes);
archive['README.md'] = await readFile(root + '/README.md');
if (!check) {
  await mkdir('artifacts', { recursive: true });
  await writeFile(
    'artifacts/buyfont-plugin.zip',
    zipSync(archive, { level: 6, mtime: new Date(2000, 0, 1) }),
  );
}
console.log(
  'Buyfont ' +
    version +
    ' · ' +
    (check ? 'verified' : 'created') +
    ' plugin package and marketplace entries.',
);
