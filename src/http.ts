import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { z } from 'zod';
import { agentTask, fontOptions, demoRequest, findFonts, requestFont } from './engine.js';
import { collectOrder } from './checkout/collect.js';
import { confirmUnpaid, recentReviews, readReview } from './checkout/ledger.js';
import { paymentLabel } from './checkout/terms.js';
import { view, decide, reconcile } from './checkout/seller.js';
import { ensure, friendly, purchaseSchema, projectName, label, domain, details } from './types.js';
import {
  priorOrders,
  websiteKit,
  websiteFace,
  isId,
  listKits,
  profile,
  profiles,
  forgetProfile,
  zipKit,
} from './vault.js';
import { previewOpen } from './providers/open.js';
import { inventory } from './inventory.js';
import { inspectFile } from './identify.js';
import { importProof, importDetails } from './import.js';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
const mime: Record<string, string> = {
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  html: 'text/html; charset=utf-8',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8',
};
async function jsonBody(req: IncomingMessage, limit: number) {
  const parts = [];
  let n = 0;
  for await (const chunk of req) {
    n += chunk.length;
    ensure(n <= limit, 'Request is too large.');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts).toString()) as unknown;
}
function headers(res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
}
const idSchema = z.string().uuid();
const idOnly = z.strictObject({ id: idSchema });
const decideSchema = idOnly.extend({ approved: z.boolean(), paymentChoice: paymentLabel.optional() });
const attachments = z
  .array(z.strictObject({ name: z.string().max(200), data: z.base64() }))
  .min(1)
  .max(32);
const uploadSchema = z.strictObject({ info: importDetails, attachments });
function parseFiles(input: z.output<typeof attachments>) {
  ensure(
    new Set(input.map((f) => f.name.toLowerCase())).size === input.length,
    'Filenames must be unique.',
  );
  return Object.fromEntries(input.map((a) => [a.name, Buffer.from(a.data, 'base64')]));
}
export function mcpConfig() {
  const cli = resolve(root, 'cli.js');
  return { mcpServers: { buyfont: { command: process.execPath, args: [cli, 'mcp'] } } };
}
export interface Options {
  port?: number;
  reviewOnly?: boolean;
  onDecision?: (id: string) => void;
}
export async function serve(options: Options = {}) {
  let origin = '';
  const reviews = new Set<string>();
  const websites = new Set<string>();
  const allowed = (id: string) =>
    ensure(!options.reviewOnly || reviews.has(id), 'This review is not available here.');
  async function route(path: string, data: unknown, res: ServerResponse): Promise<unknown> {
    if (path === '/api/review') {
      const { id } = idOnly.parse(data);
      allowed(id);
      return view(await readReview(id));
    }
    if (path === '/api/decision') {
      const { id, approved, paymentChoice } = decideSchema.parse(data);
      allowed(id);
      const review = await view(await decide(id, approved, undefined, paymentChoice));
      res.once('finish', () => options.onDecision?.(id));
      return review;
    }
    if (path === '/api/collect') {
      const u = idOnly.extend({ attachments }).parse(data);
      allowed(u.id);
      return view(await collectOrder(u.id, parseFiles(u.attachments)));
    }
    if (path === '/api/unpaid') {
      const { id, confirmation } = idOnly.extend({ confirmation: z.string() }).parse(data);
      allowed(id);
      return view(await confirmUnpaid(id, confirmation));
    }
    if (path === '/api/status') {
      const { id } = idOnly.parse(data);
      allowed(id);
      return view(await reconcile(id));
    }
    if (path === '/api/website' || path === '/api/face') {
      const { id, index } = idOnly
        .extend({ index: z.number().int().min(0).max(39).optional() })
        .parse(data);
      ensure(!options.reviewOnly || websites.has(id), 'This kit is not available here.');
      if (path === '/api/website') return websiteKit(id);
      ensure(index !== undefined, 'Choose a file from this kit.');
      const bytes = await websiteFace(id, index);
      res.setHeader('Content-Type', 'font/woff2');
      res.end(bytes);
      return;
    }
    if (path === '/api/download') {
      const { id, webOnly } = idOnly.extend({ webOnly: z.boolean().optional() }).parse(data);
      if (!webOnly || !websites.has(id)) allowed(id);
      const zip = await zipKit(id, { webOnly });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="buyfont-${id.slice(0, 8)}.zip"`);
      res.end(zip);
      return;
    }
    ensure(!options.reviewOnly, 'Review only. Run buyfont serve for the full app.');
    switch (path) {
      case '/api/preview': {
        const bytes = await previewOpen(data);
        res.setHeader('Content-Type', 'font/woff2');
        res.end(bytes);
        return;
      }
      case '/api/options':
        return fontOptions(z.strictObject({ font: purchaseSchema.shape.font }).parse(data).font);
      case '/api/search':
        return findFonts(z.strictObject({ query: z.string().min(1).max(2048) }).parse(data).query);
      case '/api/plan':
      case '/api/buy': {
        const r = purchaseSchema.parse(data);
        const plan = await requestFont(r, path === '/api/buy');
        return {
          ...plan,
          task:
            plan.font && !['open', 'direct', 'demo'].includes(plan.font.source)
              ? agentTask(plan)
              : undefined,
        };
      }
      case '/api/demo':
        return requestFont(demoRequest());
      case '/api/previous':
        return priorOrders(z.strictObject({ family: label, licensee: label, domain }).parse(data));
      case '/api/kits':
        return { kits: await listKits(), reviews: await recentReviews() };
      case '/api/profiles':
        return profiles();
      case '/api/profile': {
        const input = z.strictObject({ name: projectName, details: details.optional() }).parse(data);
        return profile(input.name, input.details);
      }
      case '/api/forget': {
        const { name } = z.strictObject({ name: projectName }).parse(data);
        await forgetProfile(name);
        return { removed: name };
      }
      case '/api/config':
        return mcpConfig();
      case '/api/inventory': {
        const input = z
          .strictObject({ files: attachments, licensee: label.optional(), domain: domain.optional() })
          .parse(data);
        const files = input.files.map((f) => ({ name: f.name, bytes: Buffer.from(f.data, 'base64') }));
        ensure(
          files.reduce((n, f) => n + f.bytes.length, 0) <= 28_000_000,
          'Use at most 28 MB of files at a time.',
        );
        return inventory(files, { licensee: input.licensee, domain: input.domain });
      }
      case '/api/identify': {
        const input = z.strictObject({ name: z.string().max(250), data: z.base64() }).parse(data);
        const status = { limitReached: false };
        return {
          families: await inspectFile(input.name, Buffer.from(input.data, 'base64'), status),
          ...status,
        };
      }
      case '/api/import': {
        const u = uploadSchema.parse(data);
        return importProof(u.info, parseFiles(u.attachments));
      }
      default:
        throw new Error('Unknown operation');
    }
  }
  const server = createServer(async (req, res) => {
    headers(res);
    try {
      const path = req.url ?? '';
      if ('http://' + req.headers.host !== origin) {
        res.writeHead(403);
        res.end();
        return;
      }
      if (req.method === 'GET') {
        if (!options.reviewOnly && ['/buyfont-chrome.zip', '/buyfont-figma.zip'].includes(path)) {
          const filename = path.slice(1);
          const data = await readFile(join(root, filename));
          res.setHeader('Content-Type', 'application/zip');
          res.setHeader('Content-Disposition', 'attachment; filename="' + filename + '"');
          res.end(data);
          return;
        }
        const page = path === '/' || path === '/index.html';
        const asset = page ? 'index.html' : path.slice(1);
        if (!page && !/^(?:app\.(?:js|css)|assets\/[a-zA-Z0-9.-]+\.(?:svg|woff2|txt))$/.test(asset)) {
          res.writeHead(404);
          res.end();
          return;
        }
        const file = await readFile(join(root, asset));
        res.setHeader('Content-Type', mime[asset.split('.').at(-1)!] || 'application/octet-stream');
        res.end(
          page && options.reviewOnly
            ? file.toString().replace('<head>', '<head><meta name="review-only" content="1">')
            : file,
        );
        return;
      }
      if (
        req.method !== 'POST' ||
        req.headers.origin !== origin ||
        req.headers['x-buyfont'] !== '1' ||
        req.headers['content-type'] !== 'application/json'
      ) {
        res.writeHead(403);
        res.end();
        return;
      }
      const value = await jsonBody(
        req,
        ['/api/import', '/api/collect', '/api/inventory'].includes(path)
          ? 40_000_000
          : path === '/api/identify'
            ? 22_000_000
            : 64_000,
      );
      const out = await route(path, value, res);
      if (!res.writableEnded) {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(out));
      }
    } catch (e) {
      if (!res.headersSent) res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: friendly(e) }));
    }
  });
  server.requestTimeout = 60_000;
  server.listen(options.port ?? 0, '127.0.0.1');
  await once(server, 'listening');
  const addr = server.address();
  ensure(addr && typeof addr === 'object', 'Could not start the local server.');
  origin = 'http://127.0.0.1:' + addr.port;
  return {
    origin,
    async websiteLink(id: string) {
      await websiteKit(id);
      websites.add(id);
      return origin + '/#web/' + id;
    },
    reviewLink(id: string) {
      ensure(isId(id), 'Invalid review ID.');
      reviews.add(id);
      return origin + '/#review/' + id;
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
