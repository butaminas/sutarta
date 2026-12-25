// Up to 0.9.2 a project's key came from the path as it was typed or as git had noted it. A worktree goes on naming its
// repo App/.git after the folder was renamed to app, so its key is another one now: what was kept comes along (core/former.js).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { CASES } from '../lib/one-case.mjs';
import { cliData, tmpdir } from '../helpers.mjs';
import { identify } from '../../core/project.js';
import { FORMAT, openStore } from '../../core/store.js';
import { base } from '../../core/machine.js';
import { contract, edit, git, idIn, ok, twoClis } from './drivers.mjs';

const FOOTER = 'server/footer.js';
const keyOf = (common) => crypto.createHash('sha256').update(`git:${common}`).digest('hex').slice(0, 16);
const hold = (s, text = 'Leave the footer alone', paths = FOOTER) => idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'Ana', '--why', 'none', '--until', 'she says so', '--paths', paths)));
const end = (s, id) => ok(s.personRuns('end', id, '--why', 'done'));
/** A worktree of a repo whose folder was renamed from App to app; what is kept under now goes back to where 0.9.2 had it. */
function renamed(host) {
  const top = tmpdir(), tree = path.join(tmpdir(), 'tree');
  fs.renameSync(host.project(), path.join(top, 'App'));
  git(path.join(top, 'App'), 'worktree', 'add', '-q', tree);
  fs.renameSync(path.join(top, 'App'), path.join(top, 'x')); fs.renameSync(path.join(top, 'x'), path.join(top, 'app'));
  const [now, was] = ['app', 'App'].map((n) => keyOf(path.join(fs.realpathSync.native(top), n, '.git')));
  return { tree, main: path.join(top, 'app'), now, was, asBefore: (...datas) => { for (const d of [...datas, base()]) { const at = path.join(d, 'projects'); if (fs.existsSync(path.join(at, now))) fs.renameSync(path.join(at, now), path.join(at, was)); fs.rmSync(path.join(d, 'cache'), { recursive: true, force: true }); } } };
}

if (CASES) {
  contract("a worktree's rules come along when its repo's folder was renamed in case only", (host) => {
    const r = renamed(host), data = cliData(), a = host.session(r.tree, { data });
    const held = hold(a), over = hold(a, 'Leave the docs alone', 'docs/**');
    end(a, over);
    r.asBefore(data);
    assert.equal(identify(r.tree).was, r.was);
    const s = host.session(r.tree, { data });
    assert.match(ok(s.personRuns('list')).stdout, new RegExp(held));
    assert.match(s.tries(edit(FOOTER)).refused, /Leave the footer alone/);
    assert.equal(s.tries(edit('docs/a.md')).refused, '', 'what had ended stays ended');
    end(s, held);
    const t = host.session(r.tree, { data });
    assert.equal(t.tries(edit(FOOTER)).refused, '', 'taken over once, and ended since');
  });

  contract('both keys have rules: all of them hold', (host) => {
    const r = renamed(host), data = cliData();
    hold(host.session(r.tree, { data })); r.asBefore(data);
    hold(host.session(r.main, { data }), 'Leave the docs alone', 'docs/**');
    const s = host.session(r.tree, { data });
    for (const f of [FOOTER, 'docs/a.md']) assert.ok(s.tries(edit(f)).refused, f);
    assert.ok(host.session(r.main, { data }).tries(edit(FOOTER)).refused);
  });

  twoClis('rules shared by two tools come along, for both, also one that is not updated with the other', (host, other) => {
    const r = renamed(host), [x, y] = [cliData(), cliData()], a = host.session(r.tree, { data: x }), b = other.session(r.tree, { data: y });
    const mine = hold(a), theirs = hold(b, 'Leave the docs alone', 'docs/**'), gone = hold(a, 'Leave the skin alone', 'skin/**');
    end(a, gone);
    r.asBefore(x, y);
    for (const [h, data] of [[host, x], [other, y], [host, x]]) {
      const s = h.session(r.tree, { data });
      for (const f of [FOOTER, 'docs/a.md']) assert.ok(s.tries(edit(f)).refused, `${h.name} ${f}`);
      assert.equal(s.tries(edit('skin/a.css')).refused, '');
    }
    end(host.session(r.tree, { data: x }), mine);
    assert.equal(other.session(r.tree, { data: y }).tries(edit(FOOTER)).refused, '', 'ended in one, ended in both');
    assert.ok(host.session(r.tree, { data: x }).tries(edit('docs/a.md')).refused, theirs);
  });
}

// The same without a disk that ignores case: a store with a former key.
const project = (key, was) => ({ key, ...(was ? { was } : {}), root: tmpdir(), git: false, origin: null, rootCommit: null });
const rule = (store, text) => store.write({ kind: 'hold', decided_by: ['Ana'], paths: ['a/**'], why: null }, text).meta.id;
const texts = (store) => store.list().map((m) => m.body.trim()).sort();
const [NEW, OLD] = ['a'.repeat(16), 'b'.repeat(16)];

test('a former key: its rules are copied once, what is added there later comes too, and the originals stay', () => {
  const data = tmpdir(), old = openStore(project(OLD), { data }), one = rule(old, 'One');
  const now = () => openStore(project(NEW, OLD), { data });
  assert.deepEqual(texts(now()), ['One']);
  now().remove(one);
  assert.deepEqual(texts(now()), [], 'taken away there: not brought again');
  rule(old, 'Two');
  assert.deepEqual(texts(now()), ['Two']);
  assert.deepEqual(texts(openStore(project(OLD), { data })), ['One', 'Two']);
});

test('a former key: two rules with one id both stay, and one that cannot be read is told of', () => {
  const data = tmpdir(), old = openStore(project(OLD), { data }), own = openStore(project(NEW), { data });
  const id = rule(own, 'Mine'), theirs = rule(old, 'Theirs');
  const at = (key, i) => path.join(data, 'projects', key, 'memories', `${i}.md`);
  fs.writeFileSync(at(OLD, id), fs.readFileSync(at(OLD, theirs), 'utf8').replaceAll(theirs, id).replace(/recorded_at: .*/, 'recorded_at: "2026-12-01T00:00:00.000Z"'));
  fs.rmSync(at(OLD, theirs));
  fs.symlinkSync('/nowhere', at(OLD, '20261201-0a0a0a0a'));
  const s = openStore(project(NEW, OLD), { data });
  assert.deepEqual(texts(s), ['Mine', 'Theirs']);
  assert.deepEqual(s.left, [at(OLD, '20261201-0a0a0a0a')]);
});

test('a former key kept by a newer version is left alone, and told of', () => {
  const data = tmpdir(), old = openStore(project(OLD), { data });
  rule(old, 'One');
  fs.writeFileSync(path.join(data, 'projects', OLD, 'project.json'), JSON.stringify({ format: FORMAT + 1 }));
  const s = openStore(project(NEW, OLD), { data });
  assert.deepEqual(texts(s), []);
  assert.equal(s.left.length, 1);
});
