import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  ElicitRequestSchema,
  ElicitationCompleteNotificationSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { isolated, sample } from './fixtures.js';

async function start(
  t: TestContext,
  { mode, library }: { mode?: 'accept' | 'decline'; library?: string } = {},
) {
  const home = library ?? (await isolated(t));
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/cli.js', 'mcp'],
    env: { BUYFONT_HOME: home },
    stderr: 'ignore',
  });
  const client = new Client(
    { name: 'buyfont-tests', version: '1' },
    mode ? { capabilities: { elicitation: { url: {} } } } : undefined,
  );
  const seen: { id: string; url: string; message: string }[] = [];
  const completed = Promise.withResolvers<string>();
  if (mode) {
    client.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
      assert.ok(params.mode === 'url');
      seen.push({ id: params.elicitationId, url: params.url, message: params.message });
      return { action: mode };
    });
    client.setNotificationHandler(ElicitationCompleteNotificationSchema, ({ params }) =>
      completed.resolve(params.elicitationId),
    );
  }
  await client.connect(transport);
  t.after(() => client.close());
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args });
  async function result(name: string, args?: Record<string, unknown>) {
    const reply = await call(name, args);
    assert.ok(!reply.isError, JSON.stringify(reply.content));
    return reply.structuredContent as Record<string, any>;
  }
  return { client, seen, completed, call, result };
}
async function buyerAction(url: string, approved: boolean, paymentChoice?: string) {
  const { origin, hash } = new URL(url);
  const resp = await fetch(origin + '/api/decision', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Buyfont': '1' },
    body: JSON.stringify({ id: hash.split('/')[1], approved, paymentChoice }),
  });
  assert.equal(resp.status, 200);
}
test('stdio works with an MCP client and exposes no tool that approves payment', async (t) => {
  const { client, result, call } = await start(t);
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), [
    'buy_font',
    'claim_approval',
    'collect_order',
    'demo_purchase',
    'existing_license',
    'find_fonts',
    'font_options',
    'inspect_css',
    'purchase_status',
    'record_order',
    'review_checkout',
  ]);
  const css = await result('inspect_css', { css: 'body { font-family: "Example Serif", serif }' });
  assert.equal(css.families[0].family, 'Example Serif');
  assert.deepEqual(css.families[0].roles, ['primary']);
  assert.equal(css.includesProjectRecords, false);
  const pair = await result('inspect_css', {
    css: 'h1 {font-family: Example, sans-serif, Arial}',
    licensee: 'Sample Studio',
    domain: 'example.org',
  });
  assert.equal(pair.includesProjectRecords, true);
  assert.deepEqual(pair.families.find((f: { family: string }) => f.family === 'Arial').roles, [
    'fallback',
  ]);
  assert.equal((await call('inspect_css', { css: 'body{}', path: '.' })).isError, true);
  const missing = await result('buy_font', { font: 'dinamo:diatype' });
  assert.equal(missing.status, 'needs_info');
  assert.ok(missing.questions.some((q: { field: string }) => q.field === 'employees'));
  assert.equal((await call('buy_font', { font: 'demo:serif', paymentToken: 'invalid' })).isError, true);
  const terms = sample();
  const pending = await result('review_checkout', { terms });
  const { reviewId, reviewUrl } = pending;
  assert.match(reviewUrl, /^http:\/\/127\.0\.0\.1:\d+\/#review\//);
  assert.equal((await call('claim_approval', { reviewId, currentTerms: terms })).isError, true);
  const waiting = result('purchase_status', { reviewId, waitSeconds: 3 });
  await buyerAction(reviewUrl, true);
  assert.equal((await waiting).review.phase, 'approved');
  const claim = await result('claim_approval', { reviewId, currentTerms: terms });
  assert.equal(claim.status, 'claimed');
  assert.equal((await call('claim_approval', { reviewId, currentTerms: terms })).isError, true);
  const record = await result('record_order', {
    reviewId,
    order: { orderId: 'test-91', total: terms.total },
  });
  assert.equal(record.phase, 'reported');
  await writeFile(join(record.inbox, 'receipt.txt'), 'Receipt for test order');
  await writeFile(join(record.inbox, 'license.txt'), 'Test document');
  const proof = await result('collect_order', { reviewId });
  assert.equal(proof.phase, 'filed');
  assert.ok(!JSON.stringify(proof).includes('Receipt for test order'));
  assert.equal(
    (
      await result('existing_license', {
        family: terms.scope.family,
        licensee: terms.scope.licensee,
        domain: terms.scope.domain,
      })
    ).records.length,
    1,
  );
});
test(
  'URL elicitation sends the link out of band and opening it never buys',
  { timeout: 12000 },
  async (t) => {
    const { result, seen, completed } = await start(t, { mode: 'accept' });
    const plan = await result('demo_purchase');
    assert.equal(seen.length, 1);
    assert.equal(plan.reviewUrl, undefined);
    const request = seen[0]!;
    assert.match(request.message, /Example Studio/);
    assert.match(request.message, /64\.80/);
    const { reviewId } = plan;
    assert.equal((await result('purchase_status', { reviewId })).review.phase, 'pending');
    await buyerAction(request.url, true);
    assert.equal(await completed.promise, request.id);
    const state = await result('purchase_status', { reviewId });
    assert.equal(state.review.phase, 'simulated');
    assert.equal(state.review.kit.kind, 'demo');
  },
);
test('declining URL elicitation stops the agent without approval', async (t) => {
  const { result } = await start(t, { mode: 'decline' });
  const plan = await result('demo_purchase');
  assert.equal(plan.reviewUrl, undefined);
  assert.match(plan.instruction, /Stop here/);
  const status = await result('purchase_status', { reviewId: plan.reviewId });
  assert.equal(status.review.phase, 'pending');
});

test('MCP shows masked choices, buyer selects once, only selected terms can be claimed', async (t) => {
  const { result, call } = await start(t);
  const { paymentLabel, ...terms } = sample();
  const paymentChoices = [paymentLabel, 'Wallet ending 3456'];
  const pending = await result('review_checkout', { terms: { ...terms, paymentChoices } });
  const { reviewId, reviewUrl } = pending;
  assert.deepEqual(pending.review.paymentChoices, paymentChoices);
  assert.equal((await call('claim_approval', { reviewId, currentTerms: sample() })).isError, true);
  await buyerAction(reviewUrl, true, paymentChoices[1]);
  const approved = await result('purchase_status', { reviewId });
  assert.equal(approved.review.phase, 'approved');
  assert.equal(approved.review.paymentChoices, undefined);
  assert.equal(approved.review.quote.terms.paymentLabel, paymentChoices[1]);
  const claim = await result('claim_approval', {
    reviewId,
    currentTerms: { ...terms, paymentLabel: paymentChoices[1] },
  });
  assert.equal(claim.status, 'claimed');
  assert.equal(claim.terms.paymentLabel, paymentChoices[1]);
});

test('independent MCP servers share one approval and keep the claim across restarts', async (t) => {
  const library = await isolated(t);
  const connect = () => start(t, { library });
  const agents = await Promise.all([connect(), connect()]);
  const terms = sample();
  const [first, second] = await Promise.all(
    agents.map((agent) => agent.result('review_checkout', { terms })),
  );
  assert.ok(first && second);
  const { reviewId, reviewUrl } = first;
  assert.equal(second.reviewId, reviewId);
  assert.notEqual(new URL(second.reviewUrl).origin, new URL(reviewUrl).origin);
  await buyerAction(reviewUrl, true);
  const args = { reviewId, currentTerms: terms };
  const replies = await Promise.all(agents.map((agent) => agent.call('claim_approval', args)));
  const accepted = replies.filter((r) => !r.isError);
  assert.equal(accepted.length, 1);
  assert.partialDeepStrictEqual(accepted[0]?.structuredContent, { status: 'claimed', reviewId });
  assert.match(JSON.stringify(replies.find((r) => r.isError)?.content), /No unused buyer approval/);

  // A new process knows a payment may already be in flight, even without an order ID.
  await Promise.all(agents.map((agent) => agent.client.close()));
  const resumed = await connect();
  assert.equal((await resumed.result('purchase_status', { reviewId })).review.phase, 'claimed');
  assert.equal((await resumed.call('claim_approval', args)).isError, true);
  const repriced = await resumed.call('review_checkout', { terms: { ...terms, tax: 751 } });
  assert.equal(repriced.isError, true);
  assert.match(JSON.stringify(repriced.content), /unresolved/);
});
