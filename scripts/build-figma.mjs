import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { zipSync } from 'fflate';
import { strict as assert } from 'node:assert';

const root = 'dist/figma/';
await mkdir(root, { recursive: true });
async function bundle(entry, target) {
  const result = await build({
    entryPoints: ['figma/' + entry + '.ts'],
    format: 'iife',
    target,
    bundle: true,
    minify: false,
    write: false,
    legalComments: 'none',
  });
  return result.outputFiles[0].text;
}
const ui = await bundle('ui', 'es2019');
const template = await readFile('figma/ui.html', 'utf8');
assert.ok(template.includes('/* buyfont-ui */'));
const html = template.replace('/* buyfont-ui */', () => ui.replace(/<\/script/gi, '<\\/script'));
const files = {
  'code.js': Buffer.from(await bundle('main', 'es2017')),
  'ui.html': Buffer.from(html),
  'README.txt': await readFile('figma/README.txt'),
  'LICENSE.txt': await readFile('LICENSE'),
};
for (const [name, data] of Object.entries(files)) await writeFile(root + name, data);
await writeFile('dist/buyfont-figma.zip', zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) }));
