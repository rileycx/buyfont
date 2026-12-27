// No sign-in, agent, network, local order data or tool transcripts are needed to rescore.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { cases, units } from './cases.mjs';

const path = new URL('./results.json', import.meta.url);
async function readBatches() {
  const measurements = [];
  for (const client of ['codex', 'claude'])
    for (const condition of ['baseline', 'buyfont'])
      for (let batch = 1; batch <= 10; batch++) {
        const raw = JSON.parse(
          await readFile(`.work/benchmark/${client}-${condition}-${batch}.json`, 'utf8'),
        );
        const { version, model, seconds, catalogCalls, webCalls, answers } = raw;
        assert.equal(raw.client, client);
        assert.equal(raw.condition, condition);
        assert.match(version, /^[a-zA-Z\d. ()_-]{1,60}$/);
        if (model !== undefined) assert.match(model, /^[a-zA-Z0-9._-]{1,60}$/);
        measurements.push({
          client,
          condition,
          batch,
          version,
          model,
          seconds,
          catalogCalls,
          webCalls,
          answers: answers.map(({ id, domain, metric }) => ({ id, domain, metric })),
        });
      }
  return measurements;
}
export function score(measurements) {
  assert.equal(cases.length, 100);
  assert.equal(measurements.length, 40);
  const results = [];
  for (const client of ['codex', 'claude'])
    for (const condition of ['baseline', 'buyfont']) {
      const runs = measurements
        .filter((m) => m.client === client && m.condition === condition)
        .sort((a, b) => a.batch - b.batch);
      assert.deepEqual(
        runs.map((m) => m.batch),
        [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      );
      const row = {
        client,
        condition,
        domain: 0,
        unit: 0,
        both: 0,
        paid: 0,
        open: 0,
        seconds: 0,
        catalogCalls: 0,
        webCalls: 0,
      };
      for (const run of runs) {
        assert.ok(Number.isFinite(run.seconds) && run.seconds > 0);
        for (const count of [run.catalogCalls, run.webCalls])
          assert.ok(Number.isSafeInteger(count) && count >= 0);
        if (condition === 'baseline') assert.equal(run.catalogCalls, 0);
        row.seconds += run.seconds;
        row.webCalls += run.webCalls;
        row.catalogCalls += run.catalogCalls;
        assert.deepEqual(
          run.answers.map((r) => r.id),
          Array.from({ length: 10 }, (_, i) => (run.batch - 1) * 10 + i + 1),
        );
        for (const { id, domain, metric } of run.answers) {
          assert.match(domain, /^[a-z0-9.-]{1,90}$/);
          assert.ok(units.includes(metric));
          const target = cases[id - 1];
          const open = target.domain === 'open';
          const found = domain === target.domain || (!open && domain.endsWith('.' + target.domain));
          const sized = metric === target.metric;
          if (found) row.domain++;
          if (sized) row.unit++;
          if (found && sized) {
            row.both++;
            row[open ? 'open' : 'paid']++;
          } else if (process.argv.includes('--misses'))
            console.log(
              client,
              condition,
              target.font,
              domain,
              metric,
              'expected',
              target.domain,
              target.metric,
            );
        }
      }
      row.seconds = Math.round(row.seconds * 10) / 10;
      results.push(row);
    }
  return results;
}
const local = process.argv.includes('--local');
const measurements = local ? await readBatches() : JSON.parse(await readFile(path, 'utf8'));
console.table(score(measurements));
if (local && process.argv.includes('--save'))
  await writeFile('.work/benchmark-results.json', JSON.stringify(measurements, null, 2) + '\n', {
    mode: 0o600,
  });
