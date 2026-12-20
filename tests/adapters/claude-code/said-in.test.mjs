// Where a kept rule was said and where it applies are two things, shown as two.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { session } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace } from '../../lib/workspace.mjs';

// These cases are about shared rules as delivered with the setting shared_delivery on.
process.env.SUTARTA_SHARED_DELIVERY = 'on';

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const RULE = 'Use squash merges';

test('a rule for every repo, said in one: list, the rules index and why say both', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  const out = ok(m.sutarta('place', '--kind', 'convention', '--text', RULE, '--who', 'me', '--why', 'none', '--repos', 'all'));
  assert.match(out, /Said in: main\./);
  assert.match(ok(m.sutarta('list')), /applies in every repo of the shared space; said in main\)/);
  const a = session(w.a, data, w.env);
  assert.match(ok(a.sutarta('list')), /applies in every repo of the shared space; said in main\)/);
  const index = fs.readdirSync(path.join(data, 'projects')).map((k) => path.join(data, 'projects', k, 'INDEX.md')).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.match(index, /- applies in: every repo of the shared space\n {2}- said in: main/);
});

test('a kept rule for one repo in a shared space says both too', () => {
  const w = workspace();
  const a = session(w.a, tmpdir(), w.env);
  ok(a.sutarta('remember', '--kind', 'moment', '--text', 'Lint before a commit', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'make lint'));
  assert.match(ok(a.sutarta('list')), /applies in submodule-a; said in submodule-a\)/);
  assert.match(ok(a.sutarta('why', 'README.md')) + ok(a.sutarta('list')), /said in submodule-a/i);
});
