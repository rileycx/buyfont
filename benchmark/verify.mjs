// Offline regression check for the current registry. The historical scores
// are computed solely from the captured results by score.mjs.
import assert from 'node:assert/strict';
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
    if (expected.metric === 'open') assert.equal(item.status, 'open_catalog', expected.font);
    else {
      assert.equal(item.status, 'commercial', expected.font);
      assert.equal(new URL(item.url).hostname.replace(/^www\./, ''), expected.domain, expected.font);
      assert.equal(metric[item.metric ?? item.companyMetric], expected.metric, expected.font);
    }
  }
}
console.log('Current offline directory matches all 100 reference cases.');
