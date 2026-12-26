// Browser tests use the real server and local specimens. The mock prevents all seller traffic.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../../dist/index.js';
const home = await mkdtemp(join(tmpdir(), 'buyfont-browser-'));
process.env.BUYFONT_HOME = home;
const fonts = [
  {
    id: 'instrument-serif',
    family: 'Instrument Serif',
    license: 'OFL-1.1',
    styles: ['normal', 'italic'],
    weights: [400],
    variable: false,
  },
  {
    id: 'inter',
    family: 'Inter',
    license: 'OFL-1.1',
    styles: ['normal'],
    weights: [400, 700],
    variable: true,
  },
];
globalThis.fetch = async (value) => {
  const url = new URL(value);
  const path = url.pathname;
  if (url.origin === 'https://api.fontsource.org') {
    if (path === '/v1/fonts') return Response.json(fonts);
    if (path === '/v1/variable/inter')
      return Response.json({ family: 'Inter', axes: { wght: { min: '100', max: '900' } } });
    if (path === '/v1/version/inter') return Response.json({ latestVariable: '6.0.0' });
    const f = fonts.find((row) => path === '/v1/fonts/' + row.id);
    if (f) {
      const variants = Object.fromEntries(
        f.weights.map((w) => [w, Object.fromEntries(f.styles.map((s) => [s, { latin: {} }]))]),
      );
      return Response.json({
        ...f,
        variants,
        npmVersion: '6.0.0',
        defSubset: 'latin',
        subsets: ['latin'],
      });
    }
  }
  if (url.origin === 'https://cdn.jsdelivr.net') {
    let filename;
    if (path.endsWith('LICENSE'))
      filename = path.includes('instrument-serif') ? 'instrument.LICENSE.txt' : 'inter.LICENSE.txt';
    if (path.endsWith('instrument-serif-latin-400-normal.woff2')) filename = 'instrument.woff2';
    if (path.endsWith('instrument-serif-latin-400-italic.woff2')) filename = 'instrument-italic.woff2';
    if (path.endsWith('inter-latin-wght-normal.woff2') || path.endsWith('inter-latin-400-normal.woff2'))
      filename = 'inter.woff2';
    if (filename) return new Response(await readFile('dist/assets/' + filename));
  }
  return new Response('Fixture unavailable', { status: 503 });
};

const server = await serve({ port: Number(process.argv[2]) });
async function clean() {
  server.close();
  await rm(home, { recursive: true, force: true });
}
process.once('SIGINT', clean);
process.once('SIGTERM', clean);
