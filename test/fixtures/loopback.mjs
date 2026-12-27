// Test-only transport. Only our fictional shop is reachable. Not distributed.
import assert from 'node:assert/strict';
const port = process.env.BUYFONT_FIXTURE_PORT;
assert.match(port, /^[1-9][0-9]{1,4}$/);
const request = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  assert.equal(url.origin, 'https://foundry.example');
  assert.equal(init.redirect, 'error');
  return request('http://127.0.0.1:' + port + url.pathname + url.search, init);
};
