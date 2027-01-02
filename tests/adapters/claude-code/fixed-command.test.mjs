// The command a session has on its PATH outlives an update of the plugin: it starts the newest version there is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO, tmpdir, gitRepo } from '../../helpers.mjs';
import { calls } from '../../../core/approval.js';

const installed = (versions, v) => { for (const d of ['core', 'adapters', 'scripts', 'package.json']) fs.cpSync(path.join(REPO, d), path.join(versions, v, d), { recursive: true }); return path.join(versions, v); };
// Another version: all that matters here is which one is started, and with what.
const other = (versions, v) => { fs.mkdirSync(path.join(versions, v, 'scripts'), { recursive: true }); fs.writeFileSync(path.join(versions, v, 'scripts/sutarta'), `echo "${v}:" "$@"; cat; exit 7\n`); };
function session(plugin) {
  const root = tmpdir(), data = path.join(tmpdir(), "the person's data"), file = path.join(tmpdir(), 'env');
  gitRepo(root);
  const env = { ...process.env, CLAUDE_PLUGIN_ROOT: plugin, CLAUDE_PLUGIN_DATA: data, CLAUDE_ENV_FILE: file, CLAUDE_PROJECT_DIR: root };
  const start = () => {
    const r = spawnSync('sh', [path.join(plugin, 'adapters/claude-code/run.sh'), 'SessionStart'], { input: JSON.stringify({ session_id: 's1', cwd: root, source: 'startup' }), encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
  };
  start();
  return { root, start, command: path.join(data, 'bin/sutarta'), runs: (line, input = '') => spawnSync('sh', ['-c', `. '${file}'\n${line}`], { cwd: root, input, encoding: 'utf8' }) };
}

test('after an update the same session runs the new version, also when the old one is gone', () => {
  const versions = path.join(tmpdir(), 'cache of plugins/sutarta'), s = session(installed(versions, '0.9.0'));
  const own = s.runs('sutarta status');
  assert.equal(own.status, 0, own.stderr);
  assert.match(own.stdout, /sutarta/i);
  other(versions, '0.10.0');
  const r = s.runs(`sutarta end 'a b' --why "it's done"`, 'from stdin');
  assert.deepEqual([r.stdout, r.status], ["0.10.0: end a b --why it's done\nfrom stdin", 7], '0.10.0 is newer than 0.9.0; words, input and exit code go through');
  fs.rmSync(path.join(versions, '0.9.0'), { recursive: true });
  assert.match(s.runs('sutarta list').stdout, /^0\.10\.0: list/);
  fs.rmSync(path.join(versions, '0.10.0'), { recursive: true });
  const none = s.runs('sutarta list');
  assert.equal(none.status, 1);
  assert.match(none.stderr, /isn't installed in .*nothing was done/);
});

test('a version that Claude Code no longer uses is left alone while there is another', () => {
  const versions = path.join(tmpdir(), 'sutarta'), s = session(installed(versions, '1.0.0'));
  other(versions, '1.1.0'); other(versions, '1.2.0');
  fs.mkdirSync(path.join(versions, '1.3.0')); // not complete yet
  fs.writeFileSync(path.join(versions, '1.2.0/.orphaned_at'), '1');
  assert.match(s.runs('sutarta list').stdout, /^1\.1\.0: list/, 'set back to 1.1.0');
  for (const v of ['1.0.0', '1.1.0']) fs.writeFileSync(path.join(versions, v, '.orphaned_at'), '1');
  assert.match(s.runs('sutarta list').stdout, /^1\.2\.0: list/);
});

test("it is written once, and known as sutarta's when it is called by its path", () => {
  const s = session(installed(path.join(tmpdir(), 'sutarta'), '1.0.0')), at = fs.statSync(s.command).mtimeMs;
  s.start();
  assert.equal(fs.statSync(s.command).mtimeMs, at);
  const typed = `"${s.command}"`;
  assert.deepEqual(calls(`${typed} end x --why y`, s.root), [['end', 'x', '--why', 'y']]);
  assert.deepEqual(calls(`sh ${typed} end x`, s.root), [['end', 'x']]);
});

test('a copy that runs from a checkout has its own scripts on the PATH, as before', () => {
  const s = session(installed(tmpdir(), 'checkout'));
  assert.ok(!fs.existsSync(s.command));
  assert.match(s.runs('command -v sutarta').stdout, /checkout\/scripts\/sutarta/);
});
