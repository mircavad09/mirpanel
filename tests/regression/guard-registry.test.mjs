import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

test('every documented regression test is registered exactly once', () => {
  const rules = readFileSync(new URL('../../AGENTS.md', import.meta.url), 'utf8');
  const runner = readFileSync(new URL('./run-postgres.mjs', import.meta.url), 'utf8');
  const documented = [...new Set(
    [...rules.matchAll(/\b[\w-]+\.test\.mjs\b/g)].map(([name]) => name),
  )];
  const registered = [...runner.matchAll(/'tests\/regression\/([\w-]+\.test\.mjs)'/g)]
    .map(([, name]) => name);

  assert.ok(documented.length > 0);
  for (const name of documented) {
    assert.equal(registered.filter((entry) => entry === name).length, 1, name);
  }
});
