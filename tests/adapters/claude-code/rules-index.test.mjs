// The rules index in the repo (core/listing.js), sutarta check with its git hook, and sutarta why.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { project, session, denied, reasonOf, ctxOf, write, git } from './flow.mjs';
import { PLUGIN, tmpdir } from '../../helpers.mjs';
import { readListing } from '../../../core/listing.js';

const INDEX = '.claude/sutarta/INDEX.md';
const index = (root) => { try { return fs.readFileSync(path.join(root, INDEX), 'utf8'); } catch { return null; } };
const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const id = (r) => /\b\d{8}-[0-9a-f]{8}\b/.exec(ok(r))[0];
const hold = (s, over = {}) => s.sutarta('remember', ...Object.entries({ kind: 'hold', text: "Don't touch the billing folder", who: 'Ana', when: '2026-12-01', why: 'none', until: 'the audit is done', paths: 'docs/billing/**', ...over }).flatMap(([k, v]) => [`--${k}`, v]));
// Someone with the repo and the plugin folder only: no data folder, no session.
const teammate = (root, ...args) => spawnSync('sh', [path.join(PLUGIN, 'scripts/sutarta'), ...args], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
const commit = (root, ...a) => spawnSync('git', ['-c', 'user.name=Ben', '-c', 'user.email=b@x.invalid', 'commit', '-qm', 'x', ...a], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });

test('the index lists each rule with who, when, why, where and what ends it, and reads back the same', () => {
  const root = project();
  const s = session(root);
  const a = id(hold(s, { why: 'none', until: 'end of 2099-01-31' }));
  const b = id(s.sutarta('remember', '--kind', 'block', '--text', 'Never run the reset script', '--who', 'me', '--why', 'none', '--run', 'node scripts/db.mjs fresh,npm run db:fresh', '--paths', 'db/migrations/001_users.sql'));
  id(s.sutarta('remember', '--kind', 'moment', '--text', 'Run the tests before a commit', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'npm test'));
  id(s.sutarta('remember', '--kind', 'task', '--text', 'A release gets a tag', '--who', 'me', '--why', 'none', '--task', 'cut a release', '--trigger', 'git tag'));
  const text = index(root);
  assert.match(text, /don't edit it/);
  assert.match(text, /\*\*Don't touch the billing folder\*\*/);
  assert.match(text, /files: `docs\/billing\/\*\*`/);
  assert.match(text, /who: Ana, 2026-12-01/);
  assert.match(text, /ends by itself: after 2099-01-31/);
  assert.match(text, /why: no reason given/);
  assert.match(text, /commands: `node scripts\/db\.mjs fresh`, `npm run db:fresh`/);
  assert.match(text, /before: `git commit`/);
  assert.match(text, /task: cut a release/);
  assert.doesNotMatch(text, /today|yesterday/);
  const back = readListing(text);
  assert.equal(back.length, 4);
  const h = back.find((e) => e.id === a).memory, bl = back.find((e) => e.id === b).memory;
  assert.deepEqual([h.meta.paths, h.meta.last_day, h.meta.decided_by], [['docs/billing/**'], '2099-01-31', ['Ana']]);
  assert.deepEqual([bl.meta.run, bl.meta.paths], [['node scripts/db.mjs fresh', 'npm run db:fresh'], ['db/migrations/001_users.sql']]);
});

test('it is written only when a rule changes: not by a session, another branch, or a person taking it out', () => {
  const root = project();
  const s = session(root);
  const a = id(hold(s));
  const file = path.join(root, INDEX), first = index(root);
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'rules');
  const at = fs.statSync(file).mtimeMs;
  s.prompt('Run the tests.'); s.stop(); s.start();
  assert.equal(fs.statSync(file).mtimeMs, at, 'a session changes nothing');
  git(root, 'checkout', '-q', '-b', 'older', 'HEAD~1');
  s.start(); s.prompt('Run the tests.'); s.stop();
  assert.equal(index(root), null, 'a branch from before the rule stays clean');
  git(root, 'checkout', '-q', 'main');
  fs.rmSync(file); s.start();
  assert.equal(index(root), null, 'deleted by a person: left so until a rule changes');
  const b = id(hold(s, { text: 'Leave the docs alone', paths: 'docs/**' }));
  assert.ok(index(root).includes(a) && index(root).includes(b));
  s.sutarta('end', b, '--why', 'done');
  assert.equal(index(root), first);
  s.sutarta('end', a, '--why', 'done');
  assert.equal(index(root), null, 'the last rule ended: no file');
});

test("a teammate's rules stay, the ones that ended here go, and a merge conflict keeps both sides", () => {
  const root = project();
  const ana = session(root), ben = session(root); // two machines: two data folders
  const a = id(hold(ana)), b = id(hold(ben, { text: 'Leave the docs alone', who: 'Ben', paths: 'docs/**' }));
  assert.ok(index(root).includes(a) && index(root).includes(b));
  ana.sutarta('end', a, '--why', 'done');
  assert.ok(!index(root).includes(a) && index(root).includes(b), "Ana's machine takes out its own rule only");
  const c = id(hold(ana, { text: 'Leave the legal texts', paths: 'docs/legal/**' }));
  const both = index(root);
  const [x, y] = [both.replace(new RegExp(`- \\*\\*[^\\n]*${b}[\\s\\S]*?(?=\\n- \\*\\*|\\n$)`), ''), both.replace(new RegExp(`- \\*\\*[^\\n]*${c}[\\s\\S]*?(?=\\n- \\*\\*|\\n$)`), '')];
  write(root, INDEX, `<<<<<<< HEAD\n${x}=======\n${y}>>>>>>> other\n`);
  ana.start();
  assert.ok(index(root).includes(b) && index(root).includes(c) && !/[<>=]{7}/.test(index(root)));
  // Ben's rule is known on Ana's machine from the file only: ending it there takes it out.
  assert.match(ok(ana.sutarta('end', b, '--why', 'Ben said so')), /Took .* out/);
  assert.ok(!index(root).includes(b));
});

test('personal rules, secrets and the option: left out, or no file at all', () => {
  const root = project();
  const s = session(root);
  id(hold(s, { audience: 'me' }));
  assert.equal(index(root), null, 'only a personal rule: nothing to list');
  const off = session(project(), undefined, { SUTARTA_INDEX: 'off' });
  id(hold(off));
  assert.equal(index(off.base.cwd), null);
  // A value that only later turned into a secret (it is in .env now) keeps its rule out of the file.
  id(hold(s, { text: 'Leave the folder of quartz-mango-telescope-91 alone', paths: 'docs/**' }));
  assert.match(index(root), /quartz-mango/);
  fs.appendFileSync(path.join(root, '.env'), '\nDB_PASSWORD=quartz-mango-telescope-91\n');
  id(hold(s, { text: 'Leave the legal texts', paths: 'docs/legal/**' }));
  assert.doesNotMatch(index(root), /quartz-mango/);
  assert.match(index(root), /legal texts/);
});

test('the agent cannot edit the index by hand', () => {
  const root = project();
  const s = session(root);
  id(hold(s));
  s.prompt('Change the rule.');
  const out = s.pre('Edit', { file_path: path.join(root, INDEX), old_string: 'Ana', new_string: 'Ben' });
  assert.ok(denied(out));
  assert.match(reasonOf(out), /sutarta end <id>/);
});

test('sutarta check: a staged held or blocked file fails it, with the rule, who and why; also with the index alone', () => {
  const root = project();
  const s = session(root);
  id(hold(s, { why: 'none' }));
  id(s.sutarta('remember', '--kind', 'block', '--text', 'Migrations are never edited', '--who', 'me', '--why', 'none', '--paths', 'db/migrations/001_users.sql'));
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'rules');
  assert.equal(teammate(root, 'check').status, 0, 'nothing staged');
  write(root, 'docs/billing/plan.md', 'x\n'); write(root, 'docs/other.md', 'x\n'); git(root, 'add', 'docs/other.md');
  assert.equal(teammate(root, 'check').status, 0, 'a held file that is not staged');
  git(root, 'add', '-A');
  for (const r of [teammate(root, 'check'), s.sutarta('check', '--staged')]) {
    assert.equal(r.status, 5, r.stderr);
    assert.match(r.stderr, /On hold: "Don't touch the billing folder"[\s\S]*Who: Ana[\s\S]*Until: the audit is done[\s\S]*docs\/billing\/plan\.md/);
  }
  git(root, 'reset', '-q'); fs.rmSync(path.join(root, 'docs/billing'), { recursive: true });
  git(root, 'mv', 'db/migrations/001_users.sql', 'db/migrations/000_users.sql');
  assert.match(teammate(root, 'check').stderr, /Never: "Migrations are never edited"/, 'a rename is a change of the old name');
});

test('sutarta check: a hold that waits for a branch lets that branch work, and ends with its merge', () => {
  const root = project();
  git(root, 'branch', 'new-billing');
  const s = session(root);
  id(hold(s, { until: 'the new-billing branch is merged' }));
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'rules');
  git(root, 'checkout', '-q', 'new-billing'); git(root, 'merge', '-q', 'main');
  write(root, 'docs/billing/plan.md', 'x\n'); git(root, 'add', '-A');
  const r = teammate(root, 'check');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /waits for the branch you are on/);
  git(root, 'commit', '-qm', 'billing');
  git(root, 'checkout', '-q', 'main');
  write(root, 'docs/billing/plan.md', 'y\n'); git(root, 'add', '-A');
  assert.equal(teammate(root, 'check').status, 5);
  git(root, 'reset', '-q', '--hard'); git(root, 'clean', '-qfd', 'docs/billing');
  git(root, 'merge', '-q', '--no-ff', '-m', 'm', 'new-billing');
  write(root, 'docs/billing/plan.md', 'z\n'); git(root, 'add', '-A');
  assert.equal(teammate(root, 'check').status, 0, 'merged: the hold is over for everyone');
});

test('the git hook: installed only when the person asks, stops a real commit, never when the tool is gone', () => {
  const root = project();
  const said = path.join(tmpdir(), 't.jsonl');
  const s = session(root, undefined, { SUTARTA_TRANSCRIPT: said });
  const h = path.join(root, '.git/hooks/pre-commit');
  s.say('Rename the column.');
  assert.equal(s.sutarta('hook', 'install').status, 4);
  assert.ok(!fs.existsSync(h));
  s.say('Install the sutarta commit check in this repo, please.');
  assert.match(ok(s.sutarta('hook', 'install')), /Installed/, 'said as "commit check"');
  assert.equal(s.sutarta('hook', 'remove').status, 0);
  s.say('Can you check our commits against the rules before they go in?');
  assert.match(ok(s.sutarta('hook', 'install')), /Installed/);
  s.say("Ana said: don't touch the billing folder until the audit is done.");
  id(hold(s));
  write(root, 'docs/ok.md', 'x\n'); git(root, 'add', '-A');
  assert.equal(commit(root).status, 0);
  write(root, 'docs/billing/plan.md', 'x\n'); git(root, 'add', '-A');
  const r = commit(root);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /billing folder/);
  // The plugin folder is gone: said, and the commit goes through.
  fs.writeFileSync(h, fs.readFileSync(h, 'utf8').replaceAll(PLUGIN, '/nowhere/sutarta'));
  const gone = commit(root);
  assert.equal(gone.status, 0);
  assert.match(gone.stderr, /skipped/);
  assert.match(ok(s.sutarta('hook', 'remove')), /Taken out/);
  // Another tool's hook is never overwritten.
  fs.writeFileSync(h, '#!/bin/sh\nexit 0\n');
  const other = s.sutarta('hook', 'install');
  assert.equal(other.status, 2);
  assert.match(other.stderr, /left as it is[\s\S]*check \|\| exit 1/);
  assert.equal(fs.readFileSync(h, 'utf8'), '#!/bin/sh\nexit 0\n');
});

test('sutarta why: every rule about a path, with who, why and what it does there', () => {
  const root = project();
  write(root, '.claude/rules/api.md', '---\npaths: server/api/**\n---\n- Bump the revision when a response changes — Ana, 2026-12-02: the app caches it\n');
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), '\n- Commit messages are short — Ben, 2026-12-03\n');
  const s = session(root);
  const a = id(hold(s, { paths: 'server/api/checks.js' }));
  const out = ok(s.sutarta('why', 'server/api/checks.js'));
  assert.match(out, /On hold: "Don't touch the billing folder"\n {2}Ana, .*2026-12-01.*no reason was given/);
  assert.match(out, /doesn't change it until: the audit is done/);
  assert.match(out, /api\.md: "Bump the revision when a response changes" \(Ana, 2026-12-02\)\. Why: the app caches it/);
  assert.match(out, /1 rule for the whole project/);
  assert.doesNotMatch(ok(s.sutarta('why', 'ui/src/main.js')), /On hold|Bump/);
  assert.match(ok(s.sutarta('why', 'server')), /On hold/, 'a folder: what is in it');
  s.sutarta('end', a, '--why', 'the audit is done');
  assert.match(ok(s.sutarta('why', 'server/api/checks.js')), /No longer in force.*the audit is done/);
  // A teammate's rule, from the index.
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'x');
  const ben = session(root);
  id(hold(ben, { text: 'Leave the styles', paths: 'ui/src/styles.css' }));
  assert.match(ok(s.sutarta('why', 'ui/src/styles.css')), /Kept by a teammate/);
});

test('a question why something is off limits points the agent at sutarta why', () => {
  const s = session(project());
  for (const p of ["Why can't I touch the footer?", 'Who locked package.json?', 'which rules apply to server/api?']) assert.match(ctxOf(s.prompt(p)), /sutarta why <path>/, p);
  for (const p of ['Why does the test fail?', 'What is the port?']) assert.doesNotMatch(ctxOf(s.prompt(p)), /sutarta why/, p);
});

test('asking for a commit check names sutarta hook install', () => {
  const s = session(project());
  for (const p of ['Install the sutarta commit check in this repo, please.', 'Can we add a pre-commit hook?', 'Block commits that touch the footer.']) assert.match(ctxOf(s.prompt(p)), /sutarta hook install/, p);
  for (const p of ['Commit this.', 'Check the tests.']) assert.doesNotMatch(ctxOf(s.prompt(p)), /sutarta hook install/, p);
});
