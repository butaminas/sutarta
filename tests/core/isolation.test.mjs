// A developer who uses the plugin gets the same result as CI: a test run never sees an installed
// sutarta, on PATH or through what a session exports. The unit tests get that from tests/helpers.mjs,
// the shell harness from tests/lib/clean-env.sh; both are run here next to a planted one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO, tmpdir } from '../helpers.mjs';

const WAYS = {
  'tests/helpers.mjs': [process.execPath, '--input-type=module', '-e', `await import(${JSON.stringify(path.join(REPO, 'tests/helpers.mjs'))}); console.log(JSON.stringify(process.env));`],
  'tests/lib/clean-env.sh': ['sh', '-c', `. '${path.join(REPO, 'tests/lib/clean-env.sh')}'; exec "$0" -p 'JSON.stringify(process.env)'`, process.execPath],
};
const run = ([cmd, ...args], env) => spawnSync(cmd, args, { encoding: 'utf8', env });
// The environment a run is left with, but for the home folder it makes, the clock it starts and what sh itself sets.
const left = (way, env) => {
  const r = run(way, env);
  assert.equal(r.status, 0, r.stderr);
  const { HOME, TEST_USER_HOME, TEST_CLOCK_AHEAD, PWD, OLDPWD, SHLVL, _, ...rest } = JSON.parse(r.stdout);
  return rest;
};
const program = (dir) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'sutarta'), '#!/bin/sh\necho another one\n', { mode: 0o755 }); return dir; };
// An installed plugin, and what its session start and Claude Code's hooks export.
function installed() {
  const root = tmpdir();
  fs.mkdirSync(path.join(root, 'core'));
  fs.writeFileSync(path.join(root, 'core/entry.cjs'), '');
  return {
    dir: program(path.join(root, 'scripts')),
    exports: {
      SUTARTA_DATA: '/x/data', SUTARTA_PROJECT_ROOT: '/x/app', SUTARTA_SESSION: 'x', SUTARTA_TRANSCRIPT: '/x/t.jsonl', SUTARTA_SHARED: 'file:///x/room.git', SUTARTA_HOST: 'claude-code', SUTARTA_PLUGIN_ID: 'sutarta@x', SUTARTA_TOKEN: 'x',
      CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_SESSION_ATTENDED: '1', CLAUDE_PLUGIN_DATA: '/x/data', CLAUDE_PLUGIN_ROOT: root, CLAUDE_PLUGIN_OPTION_JUDGE: 'off', CLAUDE_ENV_FILE: '/x/env', CLAUDE_PROJECT_DIR: '/x/app', CLAUDE_CODE_EXECPATH: '/x/claude',
    },
  };
}
const ci = { ...process.env };

for (const [name, way] of Object.entries(WAYS)) {
  test(`${name}: with sutarta installed, a run has the environment it has in CI`, () => {
    const { dir, exports } = installed();
    const clean = left(way, ci);
    assert.deepEqual(left(way, { ...ci, ...exports, PATH: `${dir}:${ci.PATH}` }), clean, 'first on PATH');
    assert.deepEqual(left(way, { ...ci, ...exports, PATH: `${ci.PATH}:${dir}` }), clean, 'last on PATH');
  });

  test(`${name}: a sutarta it can't leave out stops the run, and is named`, () => {
    const bin = program(tmpdir());
    const r = run(way, { ...ci, PATH: `${ci.PATH}:${bin}` });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /another sutarta is on PATH/);
    assert.ok(r.stderr.includes(path.join(bin, 'sutarta')), r.stderr);
  });
}

test('every test file and every script that starts a session goes through one of the two', () => {
  const tests = path.join(REPO, 'tests');
  const read = (f) => fs.readFileSync(path.join(tests, f), 'utf8');
  const files = fs.readdirSync(tests, { recursive: true }).map(String);
  const own = files.filter((f) => /^(?:core|contract|adapters)\/.*\.test\.mjs$/.test(f));
  assert.ok(own.length > 60, String(own.length));
  // flow.mjs, drivers.mjs and differential.mjs import helpers.mjs themselves.
  for (const f of ['adapters/claude-code/flow.mjs', 'contract/drivers.mjs', 'lib/differential.mjs']) assert.match(read(f), /from '[./]*helpers\.mjs'/, f);
  assert.deepEqual(own.filter((f) => !/(?:from|import) '[./\w-]*\/(?:helpers|flow|drivers|differential)\.mjs'/.test(read(f))), [], "add: import '../helpers.mjs';");
  for (const f of ['lib/harness.sh', 'update.sh', 'manual/lib.sh', 'shots/record.sh']) assert.match(read(f), /^(?:source|\.) .*clean-env\.sh"$/m, f);
  for (const f of ['sutarta.sh', 'try.sh', 'try-codex.sh', 'try-pi.sh', 'team.sh']) assert.match(read(`manual/${f}`), /^\. .*\/lib\.sh"$/m, f);
  assert.deepEqual(files.filter((f) => /^scenarios\/[^/]*\.sh$/.test(f) && !/^source .*lib\/harness\.sh"$/m.test(read(f))), []);
});
