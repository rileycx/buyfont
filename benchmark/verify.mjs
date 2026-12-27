// Offline regression check for the current registry. The historical scores
// are computed solely from the captured results by score.mjs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lookupPrefix, lookupSchema } from '../dist/registry.js';
import { planFonts } from '../dist/plan.js';
import { cases } from './cases.mjs';

const metric = {
  employees: 'employees',
  companyEmployees: 'employees',
  monthlyPageviews: 'pageviews',
  monthlyVisitors: 'visitors',
  monthlyViews: 'views',
};
assert.equal(cases.length, 100);
assert.equal(new Set(cases.map((f) => f.font)).size, 100);
assert.equal(cases.filter((f) => f.metric === 'open').length, 15);
for (let start = 0; start < cases.length; start += 25) {
  const rows = cases.slice(start, start + 25);
  const result = await planFonts({ fonts: rows.map((r) => r.font), offline: true }, true);
  for (const [i, expected] of rows.entries()) {
    const item = result.items[i];
    assert.equal(item.input, expected.font);
    // Given the resolved family, an HTTP client using just the static file
    // needs to see the same seller and counting rule as the local agent.
    const page = lookupSchema.parse(
      JSON.parse(await readFile('registry/v1/lookup/' + lookupPrefix(item.family) + '.json', 'utf8')),
    );
    const entry = page.entries.find(
      (x) => x.name === item.family && x.match === 'family' && x.id === item.id,
    );
    assert.ok(entry, expected.font);
    assert.equal(entry.url, item.url, expected.font);
    assert.equal(entry.seller, item.seller, expected.font);
    const unit =
      entry.capability === 'open_catalog' ? 'open' : metric[entry.metric ?? entry.companyMetric];
    assert.equal(unit, expected.metric, expected.font);
    if (expected.metric === 'open') assert.equal(item.status, 'open_catalog', expected.font);
    else {
      assert.equal(item.status, 'commercial', expected.font);
      assert.equal(new URL(item.url).hostname.replace(/^www\./, ''), expected.domain, expected.font);
      assert.equal(metric[item.metric ?? item.companyMetric], expected.metric, expected.font);
    }
  }
}
console.log('Current offline directory and static lookup pages match all 100 reference cases.');
