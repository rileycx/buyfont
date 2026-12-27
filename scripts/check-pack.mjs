import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// Check the exact publication allowlist. The desktop bundle uses these same bytes.
assert(process.env.npm_execpath, 'Use npm run check or npm run bundle:mcpb.');
const [pack] = JSON.parse(
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, 'pack', '--dry-run', '--ignore-scripts', '--json'],
    { encoding: 'utf8' },
  ),
);
export const distribution = pack.files.map((f) => f.path);
for (const path of [
  'dist/mcp.js',
  'dist/cli.js',
  'dist/agent.js',
  'dist/project/index.js',
  'dist/project/profile.js',
  'docs/projects.md',
  'dist/discovery.js',
  'dist/merchant.js',
  'dist/book.js',
  'dist/stripe.js',
  'registry/community.json',
  'registry/myfonts.json',
  'schemas/myfonts.json',
  'registry/v1/open.json',
  'examples/buyfont.json',
  'schemas/fonts-lock.json',
  'schemas/buyfont.json',
  'dist/checkout/consent.js',
  'dist/assets/instrument.woff2',
  'dist/assets/instrument.LICENSE.txt',
  'skills/buy-font/SKILL.md',
]) {
  assert(distribution.includes(path), 'Missing ' + path);
}
for (const path of distribution) {
  assert(
    !/\.(?:css|html|zip|mp4|png)$|^dist\/(?:http\.|app\.js|extension\/|figma\/)/.test(path),
    'Unexpected UI file ' + path,
  );
  if (path.startsWith('dist/assets/'))
    assert(/^dist\/assets\/instrument\.(?:woff2|LICENSE\.txt)$/.test(path));
}
console.log('Agent package checked · ' + distribution.length + ' files · ' + pack.size + ' bytes');
