import { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { copyFile, mkdir, readFile, readdir, writeFile, unlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ElicitRequestSchema, ListRootsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { testFoundry, listing } from '../../examples/foundry.mjs';
import { isolated } from '../fixtures.js';

type Scenario = 'sandbox' | 'delivered' | 'lost' | 'waiting' | 'declined' | 'changed' | 'site-edited';
const owner = 'Example Studio LLC';
const domain = 'licensed.example.org';
const profile = 'studio';
const args = ['--import', './test/fixtures/loopback.mjs', 'dist/cli.js'];
export async function run(
  t: TestContext,
  scenario: Scenario,
  fixture?: Awaited<ReturnType<typeof testFoundry>>,
) {
  const shop = fixture ?? (await testFoundry());
  const home = await isolated(t);
  const site = join(home, 'site');
  await mkdir(site);
  const events: string[] = [];
  const server = createServer(async (req, res) => {
    const path = req.url!;
    events.push(req.method + ' ' + path);
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const data = Buffer.concat(chunks).toString();
    const headers = new Headers();
    if (req.headers['content-type']) headers.set('Content-Type', req.headers['content-type']);
    if (req.headers.authorization) headers.set('Authorization', req.headers.authorization);
    if (req.headers['idempotency-key'])
      headers.set('Idempotency-Key', String(req.headers['idempotency-key']));
    if (path.startsWith('/.well-known/')) assert.ok(!req.headers.authorization);
    if (path.endsWith('/quotes')) {
      const scope = JSON.parse(data).scope;
      assert.deepEqual(scope, {
        family: 'Instrument Serif',
        styles: ['Regular'],
        use: 'web',
        domain,
        licensee: owner,
        monthlyPageviews: 12000,
      });
    }
    let result = await shop.handle(
      new Request(listing.origin + path, {
        method: req.method,
        headers,
        body: data || undefined,
      }),
    );
    if (path.endsWith('/orders')) {
      if (scenario === 'sandbox') assert.ok([200, 202].includes(result.status));
      else assert.equal(result.status, 200);
      if (scenario === 'lost') return res.destroy();
      if (scenario === 'waiting') result = Response.json({ status: 'processing' }, { status: 202 });
    }
    if (scenario === 'changed' && path.includes('/quotes/')) {
      const quote = await result.json();
      quote.terms.total.amount++;
      result = Response.json(quote);
    }
    res.writeHead(result.status, { 'content-type': 'application/json' });
    res.end(await result.text());
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const env = { BUYFONT_HOME: join(home, 'library'), BUYFONT_FIXTURE_PORT: String(address.port) };
  const configured = await promisify(execFile)(
    process.execPath,
    [...args, 'connect', listing.origin, '--token-env', listing.tokenEnv],
    { env },
  );
  assert.equal(JSON.parse(configured.stdout).products, 1);
  assert.deepEqual(events, ['GET /.well-known/buyfont.json']);
  let prompts = 0;
  const client = new Client(
    { name: 'buyer-fixture', version: '1' },
    { capabilities: { roots: {}, elicitation: { form: {} } } },
  );
  let project = site;
  client.setRequestHandler(ListRootsRequestSchema, async () => ({
    roots: [{ uri: pathToFileURL(project).href }],
  }));
  client.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
    assert.ok('requestedSchema' in params);
    const decision = params.requestedSchema.properties.decision;
    assert.ok(decision && 'enum' in decision && Array.isArray(decision.enum));
    assert.equal(decision.default, undefined);
    assert.equal(decision.enum[0], 'Decline');
    assert.equal(decision.enum.length, 2);
    assert.match(decision.enum[1]!, /64\.80 for Example Studio LLC/);
    for (const text of [
      'Fictional order',
      scenario === 'sandbox' ? 'Test · Visa ending 4242' : 'Test account',
      'Self-host original web files',
      domain,
      owner,
      '50000',
      '4.80',
      'Instrument Serif',
      'Example Type',
    ])
      assert.ok(params.message.includes(text), text);
    if (scenario === 'site-edited')
      await writeFile(join(site, 'fonts.lock'), 'User edits while reviewing');
    prompts++;
    return { action: 'accept', content: { decision: decision.enum[scenario === 'declined' ? 0 : 1]! } };
  });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [...args, 'mcp'],
      env: { ...env, [listing.tokenEnv]: shop.token },
      stderr: 'ignore',
    }),
  );
  t.after(() => client.close());
  async function tool(name: string, input: Record<string, unknown>) {
    const response = await client.callTool({ name, arguments: input });
    assert.ok(!response.isError, JSON.stringify(response.content));
    assert.ok(!JSON.stringify(response).includes(shop.token));
    return response.structuredContent as Record<string, any>;
  }
  const together = scenario === 'delivered' || scenario === 'sandbox' || scenario === 'site-edited';
  await tool('save_project', {
    linkToProject: together,
    profile,
    details: { domain, licensee: owner, employees: 7, monthlyPageviews: 12000 },
  });
  const request = {
    font: 'direct:fixture:specimen',
    styles: ['Regular'],
    ...(together ? { install: true } : { profile }),
    prepareCart: true,
  };
  if (scenario === 'delivered') {
    const partial = await tool('buy_font', { font: request.font, install: true });
    assert.equal(partial.status, 'needs_info');
    assert.equal(partial.resume.install, true);
    assert.equal(partial.resume.prepareCart, false);
    assert.deepEqual(partial.missing, ['styles']);
    await writeFile(join(site, 'fonts.lock'), 'invalid lock');
    const bad = await client.callTool({ name: 'buy_font', arguments: request });
    assert.ok(bad.isError);
    assert.equal(prompts, 0);
    assert.deepEqual(events, ['GET /.well-known/buyfont.json']);
    await unlink(join(site, 'fonts.lock'));
  }
  let order = await tool('buy_font', request);
  assert.equal(prompts, 1);
  const installed = order.project;
  if (scenario === 'site-edited') {
    assert.equal(order.status, 'issued');
    assert.equal(installed?.status, 'attention');
    assert.match(order.instruction, /Do not place another order/);
    assert.equal(await readFile(join(site, 'fonts.lock'), 'utf8'), 'User edits while reviewing');
    await unlink(join(site, 'fonts.lock'));
    const retry = await tool('project_fonts', { action: 'add', kitId: order.review.kitId });
    assert.equal(retry.status, 'installed');
  } else if (together && order.status === 'issued') {
    assert.equal(installed?.status, 'installed');
    assert.equal(installed?.stylesheet, '/fonts/buyfont/fonts.css');
    assert.ok(installed?.html.includes('stylesheet'));
  }
  if (scenario === 'declined' || scenario === 'changed') {
    assert.equal(order.status, scenario);
    assert.equal(shop.count(), 0);
    assert.ok(!events.some((e) => e.endsWith('/orders')));
    assert.deepEqual(await readdir(site), []);
    return;
  }
  if (scenario === 'sandbox') {
    assert.ok(['processing', 'issued'].includes(order.status));
    for (let i = 0; i < 8 && order.review.phase !== 'issued'; i++) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      order = await tool('purchase_status', { reviewId: order.review.id, waitSeconds: 5 });
    }
    assert.equal(order.review.phase, 'issued');
  } else
    assert.equal(
      order.status,
      scenario === 'lost' ? 'unknown' : scenario === 'waiting' ? 'processing' : 'issued',
    );
  const { reviewId } = order;
  if (order.review.phase !== 'issued') {
    const blocked = await client.callTool({ name: 'buy_font', arguments: request });
    assert.ok(
      blocked.isError || (blocked.structuredContent as Record<string, any>).status !== 'issued',
    );
    order = await tool('purchase_status', { reviewId });
    assert.equal(order.review.phase, 'issued');
    assert.ok(events.at(-1)!.startsWith('GET /buyfont/v1/orders/by-quote/'));
  }
  assert.equal(order.review.kit.kind, 'direct');
  assert.equal(
    (await tool('existing_license', { ...(together ? {} : { profile }), family: 'Instrument Serif' }))
      .records.length,
    1,
  );
  const kitId = order.review.kit.id;
  const earlier = await tool('buy_font', request);
  assert.equal(earlier.status, 'existing_license');
  assert.equal(earlier.existingKitId, kitId);
  const over = await tool('buy_font', { ...request, monthlyPageviews: 50001 });
  assert.equal(over.status, 'existing_license');
  assert.equal(over.existingKitId, undefined);
  assert.equal(events.filter((e) => e === 'POST /buyfont/v1/quotes').length, 1);
  const install = await tool('project_fonts', { action: 'add', kitId, profile });
  assert.equal(install.status, together ? 'unchanged' : 'installed');
  const lock = await readFile(join(site, 'fonts.lock'), 'utf8');
  const publicDir = join(site, 'public', 'fonts', 'buyfont');
  const visible = await readdir(publicDir, { recursive: true });
  assert.deepEqual(
    visible
      .map((v) => v.split(/[\\/]/).at(-1)!)
      .filter((v) => v.includes('.'))
      .sort(),
    ['.gitignore', 'face-1.woff2', 'fonts.css'],
  );
  const css = await readFile(join(publicDir, 'fonts.css'), 'utf8');
  assert.ok(css.includes('Instrument Serif'));
  for (const confidential of [
    owner,
    domain,
    shop.token,
    kitId,
    reviewId,
    '"amount"',
    'SIM-',
    'regular.woff2',
    'receipt.txt',
    'license.txt',
    'OFL-SAMPLE',
  ])
    assert.ok(!(lock + css).includes(confidential), confidential);
  assert.equal((await tool('project_fonts', { action: 'audit', profile })).ok, true);
  project = join(home, 'new-site');
  await mkdir(project);
  await copyFile(join(site, 'fonts.lock'), join(project, 'fonts.lock'));
  assert.equal((await tool('project_fonts', { action: 'install', profile, offline: true })).ok, true);
  assert.equal(await readFile(join(project, 'public', 'fonts', 'buyfont', 'fonts.css'), 'utf8'), css);
  assert.equal(events.filter((e) => e === 'POST /buyfont/v1/orders').length, 1);
  assert.equal(shop.count(), 1);
  assert.equal(prompts, 1);
}
