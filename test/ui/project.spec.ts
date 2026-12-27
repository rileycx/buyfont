import { test, expect } from '@playwright/test';
import { copyFile, mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveKit } from '../../src/vault.js';
import { addKit, installProject, auditProject } from '../../src/project/index.js';

// Test the actual generated stylesheet and original font files in browser engines.
// Everything comes from development dependencies, with no public site or font request.
test('a clean project restored from fonts.lock loads static and variable italic webfonts', async ({
  page,
}) => {
  const directory = await mkdtemp(join(tmpdir(), 'buyfont-css-test-'));
  const previous = process.env.BUYFONT_HOME;
  try {
    process.env.BUYFONT_HOME = join(directory, 'private');
    const site = join(directory, 'site');
    const fresh = join(directory, 'clone');
    await mkdir(site);
    await mkdir(fresh);
    for (const [id, family, slant, weight] of [
      ['instrument-serif', 'Instrument Serif', 'normal', '400'],
      ['fraunces', 'Fraunces', 'italic', '100 900'],
    ] as const) {
      const variable = weight.includes(' ');
      const pkg = (variable ? '@fontsource-variable/' : '@fontsource/') + id;
      const root = join('node_modules', pkg);
      const file = id + '-latin-' + (variable ? 'wght' : weight) + '-' + slant + '.woff2';
      const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
      const kit = await saveKit(
        {
          kind: 'open',
          family,
          license: 'OFL-1.1',
          source: 'https://fontsource.org/fonts/' + id,
          styles: [variable ? 'variable italic' : weight],
        },
        {
          [file]: await readFile(join(root, 'files', file)),
          'LICENSE.txt': await readFile(join(root, 'LICENSE')),
          'source.json': Buffer.from(JSON.stringify({ package: pkg, version, subsets: ['latin'] })),
          'fonts.css': Buffer.from(
            `@font-face {font-family:"${family}";font-weight:${weight};font-style:${slant};src:url("./${file}") format("woff2");}`,
          ),
        },
      );
      await addKit(site, kit.id);
    }
    await copyFile(join(site, 'fonts.lock'), join(fresh, 'fonts.lock'));
    for (const bare of [false, true]) {
      if (bare) await writeFile(join(fresh, 'index.html'), '<!doctype html>');
      const installed = await installProject(fresh, { offline: true });
      expect(installed.assumedWebRoot).toBe(bare ? '.' : 'public');
      expect(installed.stylesheetFile).toBe('public/fonts/buyfont/fonts.css');
      expect(installed.stylesheet).toBe(
        bare ? './public/fonts/buyfont/fonts.css' : '/fonts/buyfont/fonts.css',
      );
      expect((await auditProject(fresh)).ok).toBe(true);
      const seen: string[] = [];
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== 'https://site.example') return route.abort();
        if (url.pathname === '/')
          return route.fulfill({
            contentType: 'text/html',
            body: '<!doctype html><meta charset="utf-8">' + installed.html,
          });
        if (
          !/^\/(?:public\/)?fonts\/buyfont\/(?:fonts\.css|[a-z0-9-]+\/[a-z0-9-]+\.woff2)$/.test(
            url.pathname,
          )
        )
          return route.abort();
        const css = url.pathname.endsWith('css');
        if (!css) seen.push(url.pathname.split('/').at(-1)!);
        return route.fulfill({
          contentType: css ? 'text/css' : 'font/woff2',
          body: await readFile(join(fresh, bare ? '.' : 'public', url.pathname)),
        });
      });
      await page.goto('https://site.example/');
      for (const face of ['400 24px "Instrument Serif"', 'italic 610 24px "Fraunces"']) {
        const status = await page.evaluate(
          async (desc) => (await document.fonts.load(desc, 'Letters')).map((f) => f.status),
          face,
        );
        expect(status).toEqual(['loaded']);
      }
      expect(seen).toEqual([
        'instrument-serif-latin-400-normal.woff2',
        'fraunces-latin-wght-italic.woff2',
      ]);
      await page.unrouteAll({ behavior: 'wait' });
    }
  } finally {
    if (previous === undefined) delete process.env.BUYFONT_HOME;
    else process.env.BUYFONT_HOME = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
