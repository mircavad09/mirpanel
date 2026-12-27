import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

test('protected behavior table is contiguous and rule numbers are unique', () => {
  const rules = readFileSync(new URL('../../AGENTS.md', import.meta.url), 'utf8').split(/\r?\n/);
  const numbered = rules.flatMap((line, index) => {
    const match = /^\| (\d+) \|/.exec(line);
    return match ? [{number: match[1], index}] : [];
  });
  assert.ok(numbered.length > 0);
  for (const line of rules.slice(numbered[0].index, numbered.at(-1).index + 1)) {
    assert.match(line, /^\| \d+ \|/);
  }
  assert.equal(new Set(numbered.map(row => row.number)).size, numbered.length);
});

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
