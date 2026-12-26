import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, symlink, unlink, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  askAgentReview,
  claimReview,
  confirmUnpaid,
  readReview,
  reportOrder,
  recentReviews,
  transition,
} from '../src/checkout/ledger.js';
import { collectOrder, inbox } from '../src/checkout/collect.js';
import { decide } from '../src/checkout/seller.js';
import { exportKit, readKit, zipKit } from '../src/vault.js';
import { isolated, sample } from './fixtures.js';
const order = { orderId: 'EX-81', licenseId: 'WEB-25', total: sample().total };
test('a newer quote replaces unused decisions across open tabs', async (t) => {
  await isolated(t);
  const before = await askAgentReview(sample());
  await decide(before.id, true);
  const next = await askAgentReview({ ...sample(), tax: 500 });
  assert.equal((await readReview(before.id)).phase, 'changed');
  await assert.rejects(claimReview(before.id, sample()));
  assert.equal(next.phase, 'pending');
});
test('a possible charge stays locked across a timeout and a reprice', async (t) => {
  await isolated(t);
  const pending = await askAgentReview(sample());
  await decide(pending.id, true);
  await claimReview(pending.id, sample());
  await assert.rejects(confirmUnpaid(pending.id, 'NO CHARGE'));
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 1_000_000);
  await assert.rejects(askAgentReview({ ...sample(), tax: 520 }), /unresolved/);
  await assert.rejects(confirmUnpaid(pending.id, ''));
  assert.equal((await confirmUnpaid(pending.id, 'NO CHARGE')).phase, 'unpaid');
  const again = await askAgentReview(sample());
  assert.equal(again.phase, 'pending');
});
test('agent can file original proof without sending file contents through the model', async (t) => {
  const dir = await isolated(t);
  const { id } = await askAgentReview(sample());
  await assert.rejects(collectOrder(id));
  await transition(id, ['pending'], 'approved');
  await claimReview(id, sample());
  const recorded = await reportOrder(id, order);
  const folder = await inbox(recorded);
  await writeFile(join(folder, 'receipt.txt'), 'Order EX-81');
  await assert.rejects(collectOrder(id));
  await symlink(join(folder, 'receipt.txt'), join(folder, 'license.txt'));
  await assert.rejects(collectOrder(id));
  await unlink(join(folder, 'license.txt'));
  await writeFile(join(folder, 'license.txt'), 'Example Studio web license');
  assert.equal((await collectOrder(id)).phase, 'filed');
  assert.equal((await collectOrder(id)).kitId, id);
  const overview = await recentReviews();
  assert.equal(overview[0]?.phase, 'filed');
  const kit = await readKit(id);
  assert.equal(kit.orderId, order.orderId);
  assert.equal(kit.domain, 'example.org');
  assert.equal(kit.kind, 'imported');
  const dst = join(dir, 'private');
  await exportKit(id, dst);
  assert.equal(await readFile(join(dst, 'license.txt'), 'utf8'), 'Example Studio web license');
  await assert.rejects(exportKit(id, dst));
  await mkdir(join(dir, 'nonempty'));
  await assert.rejects(exportKit(id, join(dir, 'nonempty')));
  await writeFile(join(kit.location, 'receipt.txt'), 'modified');
  await assert.rejects(zipKit(id), /changed/);
});

test('a buyer may withdraw unused approval but a claimed payment remains locked', async (t) => {
  await isolated(t);
  const first = await askAgentReview(sample());
  await decide(first.id, true);
  assert.equal((await decide(first.id, false)).phase, 'declined');
  await assert.rejects(claimReview(first.id, sample()));
  const again = await askAgentReview(sample());
  await decide(again.id, true);
  await claimReview(again.id, sample());
  await assert.rejects(decide(again.id, false));
  assert.equal((await readReview(again.id)).phase, 'claimed');
});
