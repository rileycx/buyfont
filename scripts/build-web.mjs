import { build } from 'esbuild';
import { copyFile, mkdir, readFile, writeFile, chmod } from 'node:fs/promises';
const assets = 'dist/assets/';
await mkdir(assets, { recursive: true });
const fonts = [
  ['inter', '@fontsource-variable/inter', 'latin-wght-normal'],
  ['instrument', '@fontsource/instrument-serif', 'latin-400-normal'],
  ['instrument-italic', '@fontsource/instrument-serif', 'latin-400-italic'],
  ['fraunces', '@fontsource-variable/fraunces', 'latin-wght-normal'],
  ['space', '@fontsource-variable/space-grotesk', 'latin-wght-normal'],
  ['newsreader', '@fontsource-variable/newsreader', 'latin-wght-normal'],
];
for (const [name, pkg, variant] of fonts) {
  const dir = 'node_modules/' + pkg;
  await copyFile(`${dir}/files/${pkg.split('/').pop()}-${variant}.woff2`, assets + name + '.woff2');
  await copyFile(`${dir}/LICENSE`, assets + name + '.LICENSE.txt');
}
const icons = [
  'magnifying-glass',
  'arrow-right',
  'arrow-left',
  'arrow-up-right',
  'arrow-down-tray',
  'arrow-path',
  'check',
  'check-circle',
  'chevron-down',
  'chevron-right',
  'clipboard-document',
  'code-bracket',
  'lock-closed',
  'exclamation-circle',
  'folder-open',
  'shopping-bag',
  'document-text',
  'bars-3',
  'x-mark',
  'plus',
  'globe-alt',
  'command-line',
  'document-arrow-up',
  'arrow-turn-down-left',
  'clock',
  'chevron-left',
];
for (const name of icons)
  await copyFile(`node_modules/heroicons/16/solid/${name}.svg`, assets + name + '.svg');
await copyFile('node_modules/heroicons/LICENSE', assets + 'heroicons.LICENSE.txt');
await copyFile('node_modules/preact/LICENSE', assets + 'preact.LICENSE.txt');
await copyFile('web/index.html', 'dist/index.html');
const css = await readFile('web/app.css', 'utf8');
await writeFile(
  'dist/app.css',
  css + '\n' + icons.map((i) => `.icon-${i}{mask-image:url('/assets/${i}.svg')}`).join('\n'),
);
await build({
  entryPoints: ['web/main.tsx'],
  outfile: 'dist/app.js',
  jsx: 'automatic',
  jsxImportSource: 'preact',
  format: 'esm',
  target: 'es2022',
  minify: true,
  bundle: true,
});
await chmod('dist/cli.js', 0o755);
await copyFile('web/paper.svg', assets + 'paper.svg');
