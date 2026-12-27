import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ElicitRequestSchema, type ElicitResult } from '@modelcontextprotocol/sdk/types.js';
import { isolated, sample } from './fixtures.js';

async function start(
  t: TestContext,
  { answer, library }: { answer?: (choices: string[]) => ElicitResult; library?: string } = {},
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
    answer ? { capabilities: { elicitation: { form: {} } } } : undefined,
  );
  const seen: { message: string; choices: string[] }[] = [];
  if (answer) {
    client.setRequestHandler(ElicitRequestSchema, async ({ params }) => {
      assert.equal(params.mode, 'form');
      assert.ok('requestedSchema' in params);
      assert.deepEqual(params.requestedSchema.required, ['decision']);
      const item = params.requestedSchema.properties.decision;
      assert.ok(item && 'enum' in item && Array.isArray(item.enum));
      assert.equal(item.default, undefined);
      assert.equal(item.enum[0], 'Decline');
      seen.push({ message: params.message, choices: item.enum });
      return answer(item.enum);
    });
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
  return { client, seen, call, result };
}
const choose =
  (index: number) =>
  (options: string[]): ElicitResult => ({
    action: 'accept',
    content: { decision: options[index]! },
  });
test('stdio works with an MCP client and exposes no tool that approves payment', async (t) => {
  const { client, result, call, seen } = await start(t, { answer: choose(1) });
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), [
    'buy_font',
    'claim_approval',
    'collect_order',
    'demo_purchase',
    'existing_license',
    'find_fonts',
    'font_options',
    'inspect_css',
    'plan_fonts',
    'project_fonts',
    'purchase_status',
    'record_order',
    'review_checkout',
    'save_project',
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
  const { reviewId } = pending;
  assert.equal(pending.reviewUrl, undefined);
  assert.equal(pending.review.phase, 'approved');
  assert.equal(seen.length, 1);
  const prompt = seen[0]!;
  for (const part of [
    '87.50',
    '7.50',
    'Example Studio',
    'example.org',
    'Bold',
    '20000',
    'Example Foundry',
    terms.coverage,
    terms.paymentLabel,
    terms.termsUrl,
    terms.duration,
    terms.renewal,
  ])
    assert.ok(prompt.message.includes(part), part);
  assert.match(prompt.choices[1]!, /87.50 for Example Studio/);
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
test('native host confirms a no-charge demo once, with no local review URL', async (t) => {
  const { result, seen } = await start(t, { answer: choose(1) });
  const plan = await result('demo_purchase');
  assert.equal(seen.length, 1);
  assert.match(seen[0]!.message, /Simulation only/);
  assert.match(seen[0]!.message, /64\.80/);
  assert.equal(plan.reviewUrl, undefined);
  assert.equal(plan.status, 'simulated');
  assert.equal(plan.review.kit.kind, 'demo');
  const status = await result('purchase_status', { reviewId: plan.reviewId });
  assert.equal(status.review.phase, 'simulated');
  assert.equal(seen.length, 1);
});

test('missing host support leaves the decision pending, never starts a web review', async (t) => {
  const { call, result } = await start(t);
  const terms = sample();
  const order = await result('review_checkout', { terms });
  const { reviewId } = order;
  assert.equal(order.review.phase, 'pending');
  assert.match(order.instruction, /buyer run buyfont review/);
  assert.equal(order.reviewUrl, undefined);
  assert.equal((await call('review_checkout', { terms, approved: true })).isError, true);
  assert.equal((await call('claim_approval', { reviewId, currentTerms: terms })).isError, true);
  const status = await result('purchase_status', { reviewId });
  assert.equal(status.review.phase, 'pending');
  assert.equal(status.reviewUrl, undefined);
});

test('implicit acceptance, cancelled, declined and unknown host responses cannot authorize', async (t) => {
  for (const answer of [
    choose(0),
    () => ({ action: 'decline' as const }),
    () => ({ action: 'cancel' as const }),
    () => ({ action: 'accept' as const }),
    () => ({ action: 'accept' as const, content: { decision: 'yes' } }),
  ]) {
    const { result, call } = await start(t, { answer });
    const terms = sample();
    const { reviewId, review } = await result('review_checkout', { terms });
    assert.ok(['declined', 'pending'].includes(review.phase));
    assert.equal((await call('claim_approval', { reviewId, currentTerms: terms })).isError, true);
  }
});

test('MCP uses the selected masked label and requires the original approved terms', async (t) => {
  const { result, seen } = await start(t, { answer: choose(2) });
  const { paymentLabel, ...terms } = sample();
  const paymentChoices = [paymentLabel, 'Wallet ending 3456'];
  const { reviewId } = await result('review_checkout', { terms: { ...terms, paymentChoices } });
  assert.equal(seen[0]!.choices.length, 3);
  assert.ok(seen[0]!.choices[2]!.endsWith(paymentChoices[1]!));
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
  const { reviewId } = first;
  assert.equal(second.reviewId, reviewId);
  const host = await start(t, { library, answer: choose(1) });
  const approved = await host.result('review_checkout', { terms });
  assert.equal(approved.reviewId, reviewId);
  assert.equal(approved.status, 'approved');
  await host.client.close();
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

test('a saved project resolves the seller’s questions without returning unrelated facts', async (t) => {
  const { result, call } = await start(t);
  const details = {
    domain: 'example.org',
    licensee: 'Example Studio',
    role: 'client',
    monthlyPageviews: 35000,
    monthlyVisitors: 17000,
    employees: 17,
    enterprise: false,
  };
  const save = { profile: 'studio', details };
  assert.deepEqual(await result('save_project', save), { profile: 'studio', saved: true });
  assert.equal(
    (await call('save_project', { ...save, details: { ...details, licensee: 'Other Client' } }))
      .isError,
    true,
  );
  const first = await result('buy_font', { font: 'foundry:klim:soehne', profile: 'studio' });
  assert.deepEqual(first.missing, ['styles']);
  assert.equal(first.resume.licensee, details.licensee);
  assert.equal(first.resume.monthlyPageviews, 35000);
  const newSite = await result('buy_font', {
    font: 'foundry:klim:soehne',
    profile: 'studio',
    domain: 'another.example',
  });
  assert.equal(newSite.resume.licensee, details.licensee);
  assert.equal(newSite.resume.monthlyPageviews, undefined);
  assert.ok(newSite.missing.includes('monthlyPageviews'));
  const newClient = await result('buy_font', {
    font: 'dinamo:diatype',
    profile: 'studio',
    licensee: 'New Client',
  });
  assert.equal(newClient.resume.licensee, 'New Client');
  for (const key of ['domain', 'employees', 'enterprise', 'role'])
    assert.equal(newClient.resume[key], undefined);
  for (const key of ['employees', 'monthlyVisitors', 'role', 'enterprise']) {
    assert.equal(first.resume[key], undefined);
    assert.equal(first.request[key], undefined);
  }
  const next = await result('buy_font', { ...first.resume, styles: ['Buch'] });
  assert.equal(next.status, 'ready_to_prepare');
  assert.equal(next.actionUrl, 'https://klim.co.nz/buy/soehne/');
  const dinamo = await result('buy_font', {
    font: 'dinamo:diatype',
    styles: ['Regular'],
    profile: 'studio',
  });
  assert.equal(dinamo.status, 'ready_to_prepare');
  assert.equal(dinamo.request.enterprise, false);
  assert.equal(dinamo.request.employees, 17);
  assert.equal(dinamo.request.monthlyPageviews, undefined);
  assert.equal(dinamo.request.monthlyVisitors, undefined);
  const manual = await result('buy_font', {
    font: 'Custom Sans',
    sellerUrl: 'https://seller.example/fonts/sans',
    profile: 'studio',
  });
  assert.equal(manual.status, 'manual_review');
  assert.equal(manual.request.enterprise, undefined);
  assert.equal(manual.request.employees, undefined);
  assert.ok(manual.inquiry);
  assert.equal(
    (await call('save_project', { profile: 'bad', details: { domain: 'example.org' } })).isError,
    true,
  );
  assert.equal(
    (await call('save_project', { profile: 'bad', details: { ...details, card: 'invalid' } })).isError,
    true,
  );
});

test('the model cannot pre-approve a checkout or claim one with a changed amount', async (t) => {
  const { result, call, seen } = await start(t, { answer: choose(1) });
  const terms = sample();
  assert.equal((await call('review_checkout', { terms, decision: 'accept' })).isError, true);
  assert.equal(seen.length, 0);
  const { reviewId } = await result('review_checkout', { terms });
  const changed = { ...terms, total: { ...terms.total, amount: terms.total.amount + 1 } };
  assert.equal((await call('claim_approval', { reviewId, currentTerms: changed })).isError, true);
  assert.equal((await result('purchase_status', { reviewId })).review.phase, 'changed');
  assert.equal((await call('claim_approval', { reviewId, currentTerms: terms })).isError, true);
  assert.equal(seen.length, 1);
});
