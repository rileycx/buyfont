import { test } from 'node:test';
import { run } from './fixtures/roundtrip.js';

for (const scenario of ['delivered', 'lost', 'waiting', 'declined', 'changed'] as const)
  test('agent to independent seller to website · ' + scenario, (t) => run(t, scenario));
