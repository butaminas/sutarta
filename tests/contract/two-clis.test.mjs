// Two CLIs with sutarta on one machine, in one project: each has its own rules, settings and sessions,
// and a shared space is for both. Every test runs with each host as the first of the two.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { twoClis, commandOf, edit, git, idIn, kept, ok, quiet, shell } from './drivers.mjs';

const HELD = edit('server/greet.js', 'hello', 'hi');
const hold = (s, text, ...more) => idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'Ana', '--why', 'none', '--until', 'the audit is over', '--paths', 'server/**', ...more)));
const all = (said) => Object.values(said).join('\n');
const printed = (r) => r.stdout + r.stderr;

// A project, and a shared space in a folder that lists it.
function shared(host) {
  const root = host.project(), folder = tmpdir();
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/app.git');
  fs.writeFileSync(path.join(folder, 'repos.json'), JSON.stringify({ version: 1, name: 'team', repos: { app: { match: ['example.invalid/acme/app'] } } }));
  return { root, folder, env: { SUTARTA_SHARED: folder } };
}
const ruleFile = (folder, id) => path.join(folder, 'memories', `${id}.md`);
const textOf = (folder, id) => fs.readFileSync(ruleFile(folder, id), 'utf8');

twoClis('each keeps its own rules in the same project', (host, other) => {
  const root = host.project(), a = host.session(root), b = other.session(root);
  const id = hold(a, 'Leave the server alone');
  a.says('go on'); b.says('go on');
  assert.match(a.tries(HELD).refused, /Leave the server alone/);
  quiet(b.tries(HELD));
  assert.doesNotMatch(all(other.session(root, { data: b.data }).first) + printed(ok(b.sutarta('list', '--all'))), /Leave the server alone/);
  const r = b.personRuns('end', id, '--why', 'done');
  assert.equal(r.status, 2, printed(r));
  assert.doesNotMatch(printed(r), /Leave the server alone/);
  assert.match(a.tries(HELD).refused, /Leave the server alone/, 'still on hold');
});

twoClis('a rule in the shared space holds in both, and one ends it for both', (host, other) => {
  const { root, folder, env } = shared(host);
  const a = host.session(root, { env }), b = other.session(root, { env });
  const first = hold(a, 'Leave the server alone');
  assert.throws(() => hold(b, 'The greeting waits'), /kept here already.*\n.*Leave the server alone/, 'the other CLI is shown it, once');
  const second = hold(b, 'The greeting waits');
  for (const s of [a, b]) {
    s.says('go on');
    assert.match(s.tries(HELD).refused, /Leave the server alone|The greeting waits/);
    const list = printed(ok(s.sutarta('list')));
    for (const text of [/Leave the server alone/, /The greeting waits/]) assert.match(list, text);
  }
  ok(b.personRuns('end', first, '--why', 'the audit is over'));
  ok(a.personRuns('end', second, '--why', 'the audit is over'));
  for (const id of [first, second]) assert.match(textOf(folder, id), /^status: "?ended/m);
  for (const s of [a, b]) {
    s.says('and now?');
    const said = s.tries(HELD);
    assert.equal(said.refused, '');
    assert.match(said.context, /That hold ended/);
  }
});

twoClis('a rule kept for one CLI only is out of reach of the other, also by its id', (host, other) => {
  const { root, folder, env } = shared(host);
  const a = host.session(root, { env }), b = other.session(root, { env });
  const held = hold(a, 'Leave the server alone', '--for', host.name);
  const block = idIn(ok(a.sutarta('remember', '--kind', 'block', '--text', 'Never reset the greetings', '--who', 'Ana', '--why', 'none', '--run', 'npm run reset', '--for', host.name)));
  const before = [held, block].map((id) => textOf(folder, id));
  const rules = /Leave the server alone|Never reset the greetings/;
  b.says('go on');
  quiet(b.tries(HELD));
  for (const id of [held, block]) {
    for (const args of [['end', id, '--why', 'done'], ['move', id, '--to', 'me']]) {
      assert.doesNotMatch(all(b.tries(shell(commandOf(args)))), rules, args.join(' '));
      const r = b.personRuns(...args);
      assert.notEqual(r.status, 0, args.join(' '));
      assert.doesNotMatch(printed(r), rules, args.join(' '));
    }
    // Nor when the id stands in a longer line, which is looked at before it runs.
    assert.doesNotMatch(all(b.tries(shell(`X=done; sutarta end ${id} --why "$X"`))), rules);
  }
  assert.doesNotMatch(all(other.session(root, { env, data: b.data }).first), rules);
  assert.deepEqual([held, block].map((id) => textOf(folder, id)), before, 'nothing in them changed');
  a.says('go on');
  assert.match(a.tries(HELD).refused, /Leave the server alone/);
  ok(a.personRuns('end', held, '--why', 'the audit is over'));
});

twoClis('with one SUTARTA_DATA for the whole machine, their data still stays apart', (host, other) => {
  const root = host.project(), dir = tmpdir(), env = { SUTARTA_DATA: dir };
  const a = host.session(root, { env }), b = other.session(root, { env });
  const [mine, theirs] = [a, b].map((s) => s.handed().SUTARTA_DATA);
  assert.notEqual(mine, theirs);
  for (const d of [mine, theirs]) assert.ok(d === dir || d.startsWith(dir + path.sep), 'in the folder the person chose');
  const id = hold(a, 'Leave the server alone');
  assert.ok(kept(mine).some(({ file }) => file.endsWith(`${id}.md`)));
  a.says('go on'); b.says('go on');
  assert.match(a.tries(HELD).refused, /Leave the server alone/);
  quiet(b.tries(HELD));
  assert.doesNotMatch(printed(ok(b.sutarta('list', '--all'))), /Leave the server alone/);
});

twoClis("one started in the other's shell has its own session, data and shared space", (host, other) => {
  const { root, folder, env } = shared(host);
  const outer = host.session(root, { env });
  // What the first one's shell has: its data folder, its session and its shared space.
  const theirs = { ...outer.handed(), SUTARTA_SHARED: folder };
  const inner = other.session(root, { env: theirs }), mine = inner.handed();
  assert.equal(mine.SUTARTA_HOST, other.name);
  for (const k of ['SUTARTA_DATA', 'SUTARTA_SESSION']) assert.notEqual(mine[k], theirs[k], k);
  const id = hold(inner, 'Leave the server alone');
  assert.ok(kept(mine.SUTARTA_DATA).some(({ file }) => file.endsWith(`${id}.md`)), 'kept in its own data');
  assert.ok(!fs.existsSync(ruleFile(folder, id)), 'not in the space of the CLI around it');
  outer.says('go on'); inner.says('go on');
  quiet(outer.tries(HELD));
  assert.match(inner.tries(HELD).refused, /Leave the server alone/);
});
