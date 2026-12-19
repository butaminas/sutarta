// The rules index (core/listing.js), in sutarta's data folder and never in the repo; sutarta check with
// its git hook; sutarta why; and a whole session leaving the repo as the person and the agent left it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { project, session, denied, reasonOf, ctxOf, write, git } from './flow.mjs';
import { PLUGIN, tmpdir } from '../../helpers.mjs';

// The index of the one project in a data folder.
const indexAt = (data) => { const d = path.join(data, 'projects'); const p = fs.existsSync(d) ? fs.readdirSync(d) : []; return p.length ? path.join(d, p[0], 'INDEX.md') : path.join(d, 'none', 'INDEX.md'); };
const index = (s) => { try { return fs.readFileSync(indexAt(s.data), 'utf8'); } catch { return null; } };
const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const id = (r) => /\b\d{8}-[0-9a-f]{8}\b/.exec(ok(r))[0];
const hold = (s, over = {}) => s.sutarta('remember', ...Object.entries({ kind: 'hold', text: "Don't touch the billing folder", who: 'Ana', when: '2026-12-01', why: 'none', until: 'the audit is done', paths: 'docs/billing/**', ...over }).flatMap(([k, v]) => [`--${k}`, v]));
// The command as the git hook runs it: the plugin and this machine's data folder, no session.
const machine = (s, ...args) => spawnSync('sh', [path.join(PLUGIN, 'scripts/sutarta'), ...args], { cwd: s.base.cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME, SUTARTA_DATA: s.data } });
const commit = (root, ...a) => spawnSync('git', ['-c', 'user.name=Ben', '-c', 'user.email=b@x.invalid', 'commit', '-qm', 'x', ...a], { cwd: root, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
const status = (root) => execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).map((l) => l.slice(3)).sort();

test('the index is in the data folder, never in the repo, and lists each rule with who, when, why, where and what ends it', () => {
  const root = project();
  const s = session(root);
  id(hold(s, { why: 'none', until: 'end of 2099-01-31' }));
  id(s.sutarta('remember', '--kind', 'block', '--text', 'Never run the reset script', '--who', 'me', '--why', 'none', '--run', 'node scripts/db.mjs fresh,npm run db:fresh', '--paths', 'db/migrations/001_users.sql'));
  id(s.sutarta('remember', '--kind', 'moment', '--text', 'Run the tests before a commit', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'npm test'));
  id(s.sutarta('remember', '--kind', 'task', '--text', 'A release gets a tag', '--who', 'me', '--why', 'none', '--task', 'cut a release', '--trigger', 'git tag'));
  const text = index(s);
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
  assert.deepEqual(status(root), [], 'nothing in the repo');
  assert.ok(!fs.existsSync(path.join(root, '.claude/sutarta')));
});

test('it is written only when a rule changes, and goes when the last rule ends', () => {
  const s = session(project());
  const a = id(hold(s));
  const file = indexAt(s.data), first = index(s);
  const at = fs.statSync(file).mtimeMs;
  s.prompt('Run the tests.'); s.stop(); s.start();
  assert.equal(fs.statSync(file).mtimeMs, at, 'a session changes nothing');
  s.prompt('Leave the docs alone.');
  const b = id(hold(s, { text: 'Leave the docs alone', paths: 'docs/**' }));
  assert.ok(index(s).includes(a) && index(s).includes(b));
  s.sutarta('end', b, '--why', 'done');
  assert.equal(index(s), first);
  s.sutarta('end', a, '--why', 'done');
  assert.equal(index(s), null, 'the last rule ended: no file');
});

test('a rule with a secret in it is left out of the index', () => {
  const root = project();
  const s = session(root);
  id(hold(s, { text: 'Leave the folder of quartz-mango-telescope-91 alone', paths: 'docs/**' }));
  assert.match(index(s), /quartz-mango/);
  fs.appendFileSync(path.join(root, '.env'), '\nDB_PASSWORD=quartz-mango-telescope-91\n');
  id(hold(s, { text: 'Leave the legal texts', paths: 'docs/legal/**' }));
  assert.doesNotMatch(index(s), /quartz-mango/);
  assert.match(index(s), /legal texts/);
});

test('the agent cannot edit the index by hand', () => {
  const s = session(project());
  id(hold(s));
  s.prompt('Change the rule.');
  const out = s.pre('Edit', { file_path: indexAt(s.data), old_string: 'Ana', new_string: 'Ben' });
  assert.ok(denied(out));
  assert.match(reasonOf(out), /plugin's own store/);
});

test('sutarta check: a staged held or blocked file fails it, with the rule, who and why', () => {
  const root = project();
  const s = session(root);
  id(hold(s, { why: 'none' }));
  id(s.sutarta('remember', '--kind', 'block', '--text', 'Migrations are never edited', '--who', 'me', '--why', 'none', '--paths', 'db/migrations/001_users.sql'));
  assert.equal(machine(s, 'check').status, 0, 'nothing staged');
  write(root, 'docs/billing/plan.md', 'x\n'); write(root, 'docs/other.md', 'x\n'); git(root, 'add', 'docs/other.md');
  assert.equal(machine(s, 'check').status, 0, 'a held file that is not staged');
  git(root, 'add', '-A');
  for (const r of [machine(s, 'check'), s.sutarta('check', '--staged')]) {
    assert.equal(r.status, 5, r.stderr);
    assert.match(r.stderr, /On hold: "Don't touch the billing folder"[\s\S]*Who: Ana[\s\S]*Until: the audit is done[\s\S]*docs\/billing\/plan\.md/);
  }
  git(root, 'reset', '-q'); fs.rmSync(path.join(root, 'docs/billing'), { recursive: true });
  git(root, 'mv', 'db/migrations/001_users.sql', 'db/migrations/000_users.sql');
  assert.match(machine(s, 'check').stderr, /Never: "Migrations are never edited"/, 'a rename is a change of the old name');
});

test('sutarta check: a hold that waits for a branch lets that branch work, and ends with its merge', () => {
  const root = project();
  git(root, 'branch', 'new-billing');
  const s = session(root);
  id(hold(s, { until: 'the new-billing branch is merged' }));
  git(root, 'checkout', '-q', 'new-billing'); git(root, 'merge', '-q', 'main');
  write(root, 'docs/billing/plan.md', 'x\n'); git(root, 'add', '-A');
  const r = machine(s, 'check');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /waits for the branch you are on/);
  git(root, 'commit', '-qm', 'billing');
  git(root, 'checkout', '-q', 'main');
  write(root, 'docs/billing/plan.md', 'y\n'); git(root, 'add', '-A');
  assert.equal(machine(s, 'check').status, 5);
  git(root, 'reset', '-q', '--hard'); git(root, 'clean', '-qfd', 'docs/billing');
  git(root, 'merge', '-q', '--no-ff', '-m', 'm', 'new-billing');
  write(root, 'docs/billing/plan.md', 'z\n'); git(root, 'add', '-A');
  assert.equal(machine(s, 'check').status, 0, 'merged: the hold is over for everyone');
});

test('the git hook: installed only with permission, stops a real commit, never when the tool is gone', () => {
  const root = project();
  const said = path.join(tmpdir(), 't.jsonl');
  const s = session(root, undefined, { SUTARTA_TRANSCRIPT: said });
  const h = path.join(root, '.git/hooks/pre-commit');
  s.say('Rename the column.');
  assert.equal(s.unapproved('hook', 'install').status, 4);
  assert.ok(!fs.existsSync(h));
  s.say('Install the sutarta commit check in this repo, please.');
  assert.match(ok(s.sutarta('hook', 'install')), /Installed/, 'approved installation');
  assert.equal(s.unapproved('hook', 'remove').status, 4, 'installation is not removal');
  s.say('Read the backend tests.');
  assert.equal(s.unapproved('hook', 'remove').status, 4, 'unrelated turn');
  assert.equal(s.unapproved('hook', 'install').status, 4, 'previous consent expired');
  s.say('Please remove the pre-commit hook.');
  assert.equal(s.sutarta('hook', 'remove').status, 0);
  s.say('Can you check our commits against the rules before they go in?');
  assert.equal(s.unapproved('hook', 'install').status, 4);
  s.say('Please install the pre-commit hook.');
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
  s.say('Remove the sutarta hook.');
  assert.match(ok(s.sutarta('hook', 'remove')), /Taken out/);
  // Another tool's hook is never overwritten.
  fs.writeFileSync(h, '#!/bin/sh\nexit 0\n');
  s.say('Install the commit check.');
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
});

test("a whole session leaves the repo clean but for the person's own edits and a rule placed in CLAUDE.md", () => {
  const root = project();
  const space = tmpdir();
  const s = session(root, undefined, { SUTARTA_SHARED: space });
  ok(s.sutarta('team', 'connect'));
  s.prompt("Don't touch the billing folder until the audit is done, Ana said.");
  id(hold(s));
  id(s.sutarta('remember', '--kind', 'block', '--text', 'Never run the reset script', '--who', 'me', '--why', 'none', '--run', 'npm run db:fresh'));
  id(s.sutarta('remember', '--kind', 'note', '--text', 'Prices are in cents', '--who', 'me', '--why', 'none', '--about', 'prices'));
  // The agent writes the convention where it belongs: the repo's CLAUDE.md.
  const line = '- Tests sit next to the code — me, 2026-12-15';
  s.pre('Edit', { file_path: path.join(root, 'CLAUDE.md'), old_string: '', new_string: line });
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), `\n${line}\n`);
  s.post('Edit', { file_path: path.join(root, 'CLAUDE.md'), old_string: '', new_string: line });
  s.stop();
  // The person's own edit.
  write(root, 'ui/src/main.js', 'export const x = 1;\n');
  s.prompt('Run the tests.'); s.pre('Bash', { command: 'npm test' }); s.post('Bash', { command: 'npm test' }, { stdout: 'ok' }); s.stop();
  s.start();
  assert.ok(fs.readdirSync(path.join(space, 'memories')).length, 'the shared space was used');
  assert.deepEqual(status(root), ['CLAUDE.md', 'ui/src/main.js']);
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
