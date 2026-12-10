// The hook after a tool call starts Node only when something there can happen (run.sh's fast path):
// a watched block or a moment rule the call reached, a failure noted this turn, an instruction file,
// sutarta, output that reads like a failure, or a shell command that isn't a plain read.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { session } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace } from '../../lib/workspace.mjs';

const lastTrace = (f) => { const l = fs.readFileSync(f, 'utf8').trim().split('\n'); return JSON.parse(l[l.length - 1]); };

test('after-hook: skipped without Node for a plain edit; run when a block, a moment or a failure needs it', () => {
  const w = workspace();
  const data = tmpdir();
  const trace = path.join(tmpdir(), 'trace.jsonl');
  const s = session(w.b, data, { SUTARTA_TRACE: trace });
  const sid = s.base.session_id;
  const flag = path.join(data, 'after', sid);
  s.prompt('Tidy the profile code.');
  s.pre('Edit', { file_path: path.join(w.b, 'src/user/profile.js'), old_string: 'a', new_string: 'b' });
  s.post('Edit', { file_path: path.join(w.b, 'src/user/profile.js'), old_string: 'a', new_string: 'b' });
  assert.equal(lastTrace(trace).fast, true, 'a plain edit: no Node after it');
  assert.equal(fs.existsSync(flag), false);
  s.post('Bash', { command: 'git status' }, { stdout: 'nothing to commit' });
  assert.equal(lastTrace(trace).fast, true, 'a plain read in the shell: no Node');
  for (const command of ['npm run gen', 'git status > notes.txt', 'cat a | tee b', 'cd x && ls']) {
    s.post('Bash', { command }, { stdout: 'done' });
    assert.notEqual(lastTrace(trace).fast, true, `${command}: could have written a knowledge file, Node sweeps`);
  }
  s.post('mcp__x__write', { path: 'a' });
  assert.notEqual(lastTrace(trace).fast, true, 'a tool not named in run.sh: Node runs');
  s.post('Bash', { command: 'git log' }, { stdout: 'Error: 2 tests failed' });
  assert.notEqual(lastTrace(trace).fast, true, 'output that reads like a failure: Node runs');
  s.post('Edit', { file_path: path.join(w.b, 'CLAUDE.md'), old_string: 'a', new_string: 'b' });
  assert.notEqual(lastTrace(trace).fast, true, 'an instruction file: Node runs');
  // A failure noted this turn: every call after it counts (a lesson), until the next prompt.
  s.fail('npm run build', 'Exit code 1');
  assert.equal(fs.existsSync(flag), true);
  s.post('Edit', { file_path: path.join(w.b, 'src/user/profile.js'), old_string: 'a', new_string: 'b' });
  assert.notEqual(lastTrace(trace).fast, true);
  s.prompt('Next thing.');
  assert.equal(fs.existsSync(flag), false, 'cleared at the next prompt');
  // A watched block the call reaches: the after-hook makes it firm when it is broken.
  assert.equal(s.sutarta('remember', '--kind', 'block', '--text', 'Never run the reset script', '--who', 'Ana', '--why', 'none', '--run', 'npm run reset').status, 0);
  s.prompt('Run the tests.');
  s.pre('Bash', { command: 'npm test' });
  assert.equal(fs.existsSync(flag), true);
});
