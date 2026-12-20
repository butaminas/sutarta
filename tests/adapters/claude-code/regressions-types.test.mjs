// Bugs the type check (0.2.6) led to: a stored or given value that wasn't the shape the code took it for.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, denied, ctxOf, reasonOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace, roomFiles } from '../../lib/workspace.mjs';

// These cases are about shared rules as delivered with the setting shared_delivery on.
process.env.SUTARTA_SHARED_DELIVERY = 'on';

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const stored = (data) => fs.readdirSync(data, { recursive: true }).filter((f) => /memories\/[^/]+\.md$/.test(f)).map((f) => fs.readFileSync(path.join(data, f), 'utf8'));

test('a moment rule kept in a shared space comes up before its command, in every repo it is for', () => {
  const w = workspace();
  const a = session(w.a, tmpdir(), w.env);
  ok(a.sutarta('remember', '--kind', 'moment', '--text', 'Run the checks before a commit', '--who', 'Ana', '--why', 'none', '--before', 'git commit', '--run', 'npm run check', '--repos', 'submodule-a,submodule-b'));
  assert.match(roomFiles(w.shared)[0].text, /^run: "npm run check"$/m, 'one command, as released versions store it');
  for (const root of [w.a, w.b]) {
    const s = session(root, tmpdir(), w.env); // another machine
    s.prompt('Commit the change.');
    const r = s.pre('Bash', { command: 'git commit -m x' });
    assert.ok(denied(r), path.basename(root));
    assert.match(reasonOf(r), /npm run check/);
  }
});

test('a --who with no name in it is refused, never kept as "null" or "true"', () => {
  const data = tmpdir();
  const s = session(project(), data);
  const task = (...more) => s.sutarta('remember', '--kind', 'task', '--text', 'Tag every release', '--why', 'none', '--task', 'cut a release', ...more);
  const no = task('--who', ',');
  assert.equal(no.status, 2);
  assert.match(no.stderr, /--who has no name in it/);
  const place = s.sutarta('place', '--kind', 'decision', '--text', 'Use tabs', '--who', ',', '--why', 'none', '--where', 'all');
  assert.equal(place.status, 2);
  assert.equal(place.stdout, '');
  const id = /Recorded task (\S+)/.exec(ok(task('--who', 'Ana')))[1];
  for (const who of [['--who'], ['--who', ',']]) assert.equal(s.sutarta('end', id, ...who, '--why', 'done').status, 2, who.join(' '));
  ok(s.sutarta('end', id, '--who', 'Ana and Ben', '--why', 'done'));
  const [m, ...more] = stored(data);
  assert.equal(more.length, 0);
  assert.match(m, /decided_by: \["Ana"\]/);
  assert.match(m, /ended_by: "Ana and Ben"/);
});

test('an option given without its value is refused, not dropped', () => {
  const data = tmpdir();
  const s = session(project(), data);
  const common = ['--text', 'Tag every release', '--who', 'Ana', '--why', 'none'];
  for (const k of ['trigger', 'also', 'until']) {
    const r = s.sutarta('remember', '--kind', 'task', ...common, '--task', 'cut a release', `--${k}`);
    assert.equal(r.status, 2, k);
    assert.match(r.stderr, new RegExp(`--${k} needs a value`));
  }
  for (const k of ['paths', 'written']) assert.equal(s.sutarta('remember', '--kind', 'block', ...common, '--run', 'make reset', `--${k}`).status, 2, k);
  assert.equal(stored(data).length, 0);
});

test('a shared convention one repo already placed is still given where its line is missing; one malformed decline does not hide the others', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  ok(m.sutarta('place', '--kind', 'convention', '--text', 'Use the term member', '--who', 'Ana', '--why', 'none', '--repos', 'submodule-a,submodule-b'));
  const { file } = roomFiles(w.shared)[0];
  const add = (line) => { const f = path.join(w.shared, 'memories', file); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/\n---\n/, `\n${line}\n---\n`)); };
  add('placed: {"submodule-b":"2026-12-11"}');
  add('declined: {"submodule-b":null,"submodule-a":{"by":"Ana","date":"2026-12-11","words":"not here"}}');
  const b = ctxOf(session(w.b, tmpdir(), w.env).first);
  assert.match(b, /- Use the term member — Ana, /);
  assert.doesNotMatch(b, /undefined/);
  assert.match(ctxOf(session(w.main, tmpdir(), w.env).first), /submodule-a declined the convention said here/, 'also in a space that lists this repo by name');
});
