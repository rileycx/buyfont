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
test('file selection preserves all weights, blocks partial matches and never chooses a fallback', async () => {
  const { filePath, parseFileHint, selectHint } = await import('../src/hints.js');
  const finding = {
    family: 'Example Family',
    styles: ['normal', '700 italic'],
    roles: ['primary'],
    warnings: [],
  };
  const path = filePath(finding);
  const hint = parseFileHint(path.slice(6))!;
  assert.equal(path.split('/')[0], 'files');
  assert.equal(hint.family, finding.family);
  const options = {
    styles: ['400', '700 italic', 'variable'],
    weightRange: [100, 900] as [number, number],
  };
  assert.deepEqual(selectHint(hint, options), ['400', '700 italic']);
  assert.deepEqual(selectHint({ ...hint, fallback: true }, options), []);
  assert.deepEqual(selectHint({ ...hint, conflicting: true }, options), []);
  assert.deepEqual(selectHint({ ...hint, styles: ['400', '700'] }, options), []);
  assert.deepEqual(selectHint({ ...hint, styles: ['100–900 variable'] }, options), ['variable']);
  assert.deepEqual(selectHint({ ...hint, styles: ['100 800'] }, options), []);
  assert.deepEqual(selectHint({ ...hint, styles: ['100 900', '400'] }, options), []);
  assert.equal(
    parseFileHint(encodeURIComponent(JSON.stringify({ ...hint, styles: ['bob\nabc'] }))),
    undefined,
  );
});
