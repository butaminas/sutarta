// Holds kept in a shared space (in a folder, one only for the person too) count as ended, each once, however many repos on this machine use it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { session } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace } from '../../lib/workspace.mjs';

test('holds ended in a shared space are in the numbers of the repos they were for, and once in the report', () => {
  const w = workspace(), data = tmpdir(), env = { ...w.env, SUTARTA_STATS: 'on' };
  const a = session(w.a, data, env), b = session(w.b, data, env);
  for (const s of [a, b]) s.prompt('Leave billing alone until Ana says so.');
  const run = (s, ...args) => { let r = s.sutarta(...args); if (r.status === 4) r = s.sutarta(...args); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const hold = (s, text, ...more) => /Recorded hold (\S+)/.exec(run(s, 'remember', '--kind', 'hold', '--text', text, '--who', 'me', '--why', 'none', '--until', 'Ana says so', '--ends', 'none', ...more))?.[1];
  const over = (s, id) => run(s, 'end', String(id), '--why', 'Ana is done');
  over(a, hold(a, 'Leave the invoices alone', '--paths', 'src/billing/**', '--audience', 'me'));
  over(b, hold(b, 'Leave the reset script alone', '--paths', 'scripts/**'));
  over(b, hold(a, 'Leave the profiles alone', '--repos', 'submodule-a,submodule-b', '--paths', 'src/user/**'));
  const ended = (s) => run(s, 'stats').match(/holds ended.*/)?.[0] || '';
  assert.match(ended(a), /holds ended\s+2 /);
  assert.match(ended(b), /holds ended\s+2 /);
  const report = run(a, 'report');
  assert.match(report, /## All projects[\s\S]*?\| holds ended \| 3 \(ended by the person 3\) \|/);
  assert.match(report, /## Shared spaces[\s\S]*?\| holds ended \| 3 /);
  assert.match(run(a, 'stats', '--all'), /Shared spaces: holds ended 3 /);
  assert.match(run(a, 'report', '--since', '2099-01-01'), /\| holds ended \| 0 \|/);
});
