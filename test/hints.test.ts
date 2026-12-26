import { test } from 'node:test';
import assert from 'node:assert/strict';
import { familyHints, parseHint, hintTask } from '../src/hints.js';

test('page hints preserve stack order and international names and leave out CSS generics', () => {
  assert.deepEqual(familyHints('"Buch, 2", Söhne, "Söhne", "東京", sans-serif, system-ui'), [
    'Buch, 2',
    'Söhne',
    '東京',
  ]);
  assert.deepEqual(familyHints('Arial, BlinkMacSystemFont, -apple-system, sans-serif'), ['Arial']);
  const hint = { family: 'Söhne', weight: 650, style: 'oblique' } as const;
  const encode = (s: unknown) => encodeURIComponent(JSON.stringify(s));
  assert.deepEqual(parseHint(encode(hint)), hint);
  assert.equal(parseHint('invalid'), undefined);
  assert.equal(parseHint(encode({ ...hint, weight: 0 })), undefined);
  assert.equal(parseHint(encode({ ...hint, family: 'https://fonts.example' })), undefined);
  assert.equal(parseHint(encode({ ...hint, family: '../private' })), undefined);
  assert.match(hintTask(hint), /exact total/);
  assert.match(hintTask(hint), /Söhne/);
});
