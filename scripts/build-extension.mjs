import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { zipSync } from 'fflate';

const root = 'dist/extension/';
await mkdir(root, { recursive: true });
const files = {};
for (const name of [
  'manifest.json',
  'popup.css',
  'popup.html',
  'icon16.png',
  'icon32.png',
  'icon48.png',
  'icon128.png',
]) {
  files[name] = await readFile('extension/' + name);
}
for (const name of ['inter.woff2', 'inter.LICENSE.txt', 'preact.LICENSE.txt'])
  files[name] = await readFile('dist/assets/' + name);
files['LICENSE.txt'] = await readFile('LICENSE');
const result = await build({
  entryPoints: ['extension/popup.tsx'],
  jsx: 'automatic',
  jsxImportSource: 'preact',
  format: 'esm',
  target: 'es2022',
  bundle: true,
  minify: true,
  write: false,
});
files['popup.js'] = result.outputFiles[0].contents;
for (const [name, data] of Object.entries(files)) await writeFile(root + name, data);
await writeFile('dist/buyfont-chrome.zip', zipSync(files, { level: 6, mtime: new Date(2000, 0, 1) }));
