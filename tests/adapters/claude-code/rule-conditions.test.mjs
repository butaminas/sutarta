// A moment or task rule that applies only when the change touches certain files (--files): the step is
// not demanded when the change doesn't, and still is when it does.
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { project, session, denied, write, git, ctxOf, hook } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const ok = (r) => assert.equal(r.status, 0, r.stderr);

test('a moment rule with --files is skipped for a commit that touches other files, and demanded for one that does', () => {
  const root = project();
  const s = session(root);
  s.prompt('Before a commit that touches the migrations, run the build.');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Check the migrations before a commit that changes them', '--who', 'me', '--why', 'the mobile sync replays them in order', '--before', 'git commit', '--run', 'npm run build:ui', '--files', 'db/migrations/**'));
  write(root, 'server/app.js', '// page size 25\n');
  s.prompt('Commit the page size.');
  assert.equal(s.pre('Bash', { command: 'git commit -am "page size"' }), null, 'no migration in the change: the step is not asked for');
  write(root, 'db/migrations/003_tags.sql', 'create table tags (id integer);\n');
  s.prompt('Commit the new migration.');
  assert.ok(denied(s.pre('Bash', { command: 'git add -A && git commit -m "tags"' })), 'a migration in the change: the step is asked for');
  s.post('Bash', { command: 'npm run build:ui' });
  assert.equal(s.pre('Bash', { command: 'git commit -m "tags"' }), null, 'and once it ran, the commit goes');
});

test('a moment rule with no --files still applies to every commit', () => {
  const root = project();
  const s = session(root);
  s.prompt('Always build before committing.');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Build before every commit', '--who', 'me', '--why', 'CI is slow', '--before', 'git commit', '--run', 'npm run build:ui'));
  write(root, 'server/app.js', '// x\n');
  s.prompt('Commit it.');
  assert.ok(denied(s.pre('Bash', { command: 'git commit -am x' })));
});

test('a task rule with a trigger and --files fires only when the change touches them', () => {
  const root = project();
  const s = session(root);
  git(root, 'tag', 'v0.9.0');
  s.prompt('When the UI changes, a release tag needs the notes.');
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'A tag after a UI change carries the notes', '--who', 'me', '--why', 'the deploy script reads them', '--task', 'cut a UI release', '--trigger', 'git tag', '--files', 'ui/**'));
  s.prompt('Tag it.');
  assert.equal(s.pre('Bash', { command: 'git tag v1.0.0' }), null, 'nothing in ui/ changed');
  write(root, 'ui/src/extra.js', 'export const x = 1;\n');
  s.prompt('Tag it again.');
  assert.ok(denied(s.pre('Bash', { command: 'git tag v1.0.1' })), 'ui/ changed');
});

test('--files is accepted for a moment or a task, still refused for a hold, and a catch-all is refused', () => {
  const s = session(project());
  s.prompt('Before commits that touch the migrations, build.');
  const base = ['remember', '--kind', 'moment', '--text', 't', '--who', 'me', '--why', 'y', '--before', 'git commit', '--run', 'npm run build:ui'];
  ok(s.sutarta(...base, '--files', 'db/migrations/**, ui/**'));
  const wide = s.sutarta(...base, '--files', '**');
  assert.notEqual(wide.status, 0);
  assert.match(wide.stderr + wide.stdout, /every file/);
  const hold = s.sutarta('remember', '--kind', 'hold', '--text', 'h', '--who', 'me', '--why', 'y', '--until', 'friday', '--paths', 'ui/**', '--files', 'ui/**');
  assert.notEqual(hold.status, 0);
  assert.match(hold.stderr + hold.stdout, /--files is for/);
});

test('sutarta list says which files a moment rule is about', () => {
  const s = session(project());
  s.prompt('Before commits that touch the migrations, build.');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Build when migrations change', '--who', 'me', '--why', 'y', '--before', 'git commit', '--run', 'npm run build:ui', '--files', 'db/migrations/**'));
  const list = s.sutarta('list');
  assert.match(list.stdout, /only when[^\n]*db\/migrations/i);
});

test('a commit moment looks at what the commit takes, not at every uncommitted change', () => {
  const root = project();
  const s = session(root);
  s.prompt('Before a commit that touches the migrations, run the build.');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Check the migrations before a commit that changes them', '--who', 'me', '--why', 'the mobile sync replays them in order', '--before', 'git commit', '--run', 'npm run build:ui', '--files', 'db/**'));
  const tracked = `db/migrations/${fs.readdirSync(path.join(root, 'db/migrations'))[0]}`;
  const commit = (command) => { s.prompt('Commit it.'); return s.pre('Bash', { command }); };
  write(root, tracked, '-- edited, not part of this commit\n');
  write(root, 'db/migrations/009_draft.sql', '-- a draft\n');
  write(root, 'README.md', '# changed\n');
  git(root, 'add', 'README.md');
  for (const c of ['git commit -m docs', 'git add README.md && git commit -m docs', 'git commit README.md -m "db docs"', 'git commit -m docs -- README.md']) assert.equal(commit(c), null, c);
  // What the line itself stages, -a, or a path named to commit: the commit takes it.
  for (const c of ['git add db && git commit -m x', 'git add -A && git commit -m x', 'git add . && git commit -m x', 'git add db/migrations/009_draft.sql && git commit -m x', 'git add -u && git commit -m x', 'git commit -am x', `git commit ${tracked} -m x`]) assert.ok(denied(commit(c)), c);
  // Written by the same line, so not there to be seen yet.
  git(root, 'checkout', '--', tracked);
  fs.rmSync(path.join(root, 'db/migrations/009_draft.sql'));
  assert.ok(denied(commit('echo "create table t (id);" > db/migrations/010_t.sql && git add -A && git commit -m x')), 'written on the line');
  write(root, 'db/migrations/011_staged.sql', '-- staged\n');
  git(root, 'add', 'db');
  assert.ok(denied(commit('git commit -m x')), 'staged');
});

test('a task rule triggered by the commit counts what is uncommitted, staged or not', () => {
  const root = project();
  git(root, 'tag', 'v0.9.0');
  const s = session(root);
  s.prompt('When a commit changes the migrations, bump the schema note.');
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'A migration commit bumps the schema note', '--who', 'me', '--why', 'the sync reads it', '--task', 'commit a migration', '--trigger', 'git commit', '--files', 'db/**'));
  write(root, 'README.md', '# changed\n');
  git(root, 'add', 'README.md');
  s.prompt('Go.');
  assert.equal(s.pre('Bash', { command: 'git commit -m docs' }), null);
  write(root, 'db/migrations/009_draft.sql', '-- a draft\n');
  assert.ok(denied(s.pre('Bash', { command: 'git commit -m docs' })));
});

test('a task rule with --files is not brought up for a prompt while nothing under them changed', () => {
  const root = project();
  const s = session(root);
  git(root, 'tag', 'v0.9.0');
  s.prompt('When the UI changes, a release needs the notes.');
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'A release after a UI change carries the notes', '--who', 'me', '--why', 'the deploy script reads them', '--task', 'cut a release', '--files', 'ui/**'));
  assert.doesNotMatch(ctxOf(s.prompt('Cut a release.')), /has a rule for cut a release/);
  write(root, 'ui/src/banner.js', '// new\n');
  assert.match(ctxOf(s.prompt('Cut a release.')), /has a rule for cut a release/);
});

test('git resolves what an add or a commit on the line names: a wildcard reaches nested files', () => {
  const root = project();
  write(root, 'tests/helpers.mjs', '// one\n');
  write(root, 'notes/a.md', 'one\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'tests and notes');
  const s = session(root);
  s.prompt('Before a commit that touches the tests, run the build.');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Build before a commit that changes the tests', '--who', 'me', '--why', 'CI is slow', '--before', 'git commit', '--run', 'npm run build:ui', '--files', 'tests/**'));
  write(root, 'tests/helpers.mjs', '// two\n');
  write(root, 'notes/a.md', 'two\n');
  const commit = (command) => { s.prompt('Commit it.'); return s.pre('Bash', { command }); };
  for (const c of ["git add '*.mjs' && git commit -m tests", "git commit '*.mjs' -m tests", "git add '*helpers*' && git commit -m tests", 'cd tests && git add helpers.mjs && git commit -m tests', "git add ':(glob)**/*.mjs' && git commit -m tests"]) assert.ok(denied(commit(c)), c);
  for (const c of ["git commit '*.md' -m notes", 'cd notes && git add . && git commit -m notes']) assert.equal(commit(c), null, c);
  // In an add they aren't plain words any more: the rule applies.
  for (const c of ["git add '*.md' && git commit -m notes", "git add -- ':!tests' && git commit -m notes"]) assert.ok(denied(commit(c)), c);
});

test('a helper agent and a compacted session are told which changes a conditional rule is for', () => {
  const root = project();
  const s = session(root);
  s.prompt('Before a commit that touches the migrations, run the build. A UI release carries notes.');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Build before a migration commit', '--who', 'me', '--why', 'y', '--before', 'git commit', '--run', 'npm run build:ui', '--files', 'db/migrations/**'));
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'A release carries the notes', '--who', 'me', '--why', 'y', '--task', 'cut a release', '--files', 'ui/**'));
  for (const [what, out] of [['helper', hook('SubagentStart', { ...s.base, agent_id: 'a1', agent_type: 'general-purpose' }, s.env)], ['compacted', hook('SessionStart', { ...s.base, source: 'compact' }, s.env)], ['asked', s.prompt('What rules apply here?')]]) {
    const text = ctxOf(out);
    assert.match(text, /db\/migrations\/\*\*[^\n]*Build before a migration commit|Build before a migration commit[^\n]*db\/migrations\/\*\*/, what);
    assert.match(text, /ui\/\*\*[^\n]*A release carries the notes|A release carries the notes[^\n]*ui\/\*\*/, what);
  }
});

const releaseRule = (s) => ok(s.sutarta('remember', '--kind', 'task', '--text', 'A release after a UI change carries the notes', '--who', 'me', '--why', 'the deploy script reads them', '--task', 'cut a release', '--trigger', 'git tag', '--files', 'ui/**'));
const brought = (s) => /has a rule for cut a release/.test(ctxOf(s.prompt('Cut a release.')));
const commitFile = (root, rel) => { write(root, rel, `// ${rel}\n`); git(root, 'add', '-A'); git(root, 'commit', '-qm', rel); };

test('cut a release after the UI commits, on a branch: the requirement still stands', () => {
  const root = project();
  git(root, 'checkout', '-qb', 'banner');
  const s = session(root);
  s.prompt('When the UI changed, a release carries the notes.');
  releaseRule(s);
  commitFile(root, 'docs/note.md');
  assert.ok(!brought(s), 'nothing under ui/ on this branch');
  commitFile(root, 'ui/src/banner.js');
  assert.ok(brought(s));
  // A session that was not told yet is held back at the command.
  const t = session(root, s.data);
  t.prompt('Tag it.');
  assert.ok(denied(t.pre('Bash', { command: 'git tag v1.0.0' })));
});

test('cut a release after the UI commits, on the default branch: everything since the last release tag counts', () => {
  const root = project();
  git(root, 'tag', 'v0.9.0');
  const s = session(root);
  s.prompt('When the UI changed, a release carries the notes.');
  releaseRule(s);
  assert.ok(!brought(s), 'nothing since v0.9.0');
  commitFile(root, 'ui/src/banner.js');
  commitFile(root, 'docs/note.md');
  assert.ok(brought(s));
  git(root, 'tag', 'v1.0.0');
  assert.ok(!brought(s), 'released: nothing since v1.0.0');
});

test('with no release tag yet there is nothing to compare with: a release requirement is not dropped', () => {
  const root = project();
  const s = session(root);
  s.prompt('When the UI changed, a release carries the notes.');
  releaseRule(s);
  commitFile(root, 'ui/src/banner.js');
  assert.ok(brought(s));
});

const pushRule = (s) => ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Build before pushing UI changes', '--who', 'me', '--why', 'the preview deploys on push', '--before', 'git push', '--run', 'npm run build:ui', '--files', 'ui/**'));
const pushing = (s) => (command = 'git push') => { s.prompt('Push it.'); return s.pre('Bash', { command }); };
const add = (root, rel, text = `// ${rel}\n`) => { write(root, rel, text); git(root, 'add', rel); git(root, 'commit', '-qm', rel); };

test('a push moment with --files looks at what the push sends, not at the working tree', () => {
  const root = project(), remote = tmpdir();
  git(remote, 'init', '-q', '--bare');
  git(root, 'remote', 'add', 'origin', remote);
  git(root, 'push', '-qu', 'origin', 'main');
  const s = session(root);
  s.prompt('Before a push that changes the UI, run the build.');
  pushRule(s);
  const push = pushing(s);
  write(root, 'ui/src/draft.js', '// not committed\n');
  add(root, 'docs/note.md');
  assert.equal(push(), null, 'only docs are sent; the UI draft stays here');
  assert.equal(push('git commit --allow-empty -m x && git push'), null, 'nor does the commit on the line take it');
  assert.ok(denied(push('git add -A && git commit -m draft && git push')), 'committed by the line, then sent');
  add(root, 'ui/src/banner.js');
  for (const c of ['git push', 'git push origin main', 'git push -u origin HEAD', 'git pull --rebase && git push']) assert.ok(denied(push(c)), c);
  git(root, 'push', '-q');
  assert.equal(push(), null, 'all of it is upstream');
  write(root, 'ui/src/banner.js', '// changed\n');
  assert.ok(denied(push('git commit -am banner && git push')), 'a tracked change the line commits');
  // Another ref, or one brought in on the line: what it holds can't be read from HEAD.
  for (const c of ['git push origin other-work', 'git push --all', 'git merge other-work && git push']) assert.ok(denied(push(c)), c);
});

test('with no upstream a push is compared with where the branch began, or the last tag', () => {
  const onBranch = project();
  git(onBranch, 'checkout', '-qb', 'banner');
  const onMain = project();
  git(onMain, 'tag', 'v0.9.0');
  for (const root of [onBranch, onMain]) {
    const s = session(root);
    s.prompt('Before a push that changes the UI, run the build.');
    pushRule(s);
    const push = pushing(s);
    add(root, 'docs/note.md');
    write(root, 'ui/src/draft.js', '// not committed\n');
    assert.equal(push('git push'), null, 'only docs are committed');
    assert.ok(denied(push('git push -u origin HEAD')), 'a destination that cannot be resolved');
    add(root, 'ui/src/banner.js');
    assert.ok(denied(push('git push')));
  }
  // Nothing to compare with: the rule is not dropped.
  const root = project();
  const s = session(root);
  s.prompt('Before a push that changes the UI, run the build.');
  pushRule(s);
  add(root, 'docs/note.md');
  assert.ok(denied(pushing(s)()));
});

test('a push is compared with the destination its refspec names, not with the upstream', () => {
  const root = project(), remote = tmpdir();
  git(remote, 'init', '-q', '--bare');
  git(root, 'remote', 'add', 'origin', remote);
  git(root, 'push', '-qu', 'origin', 'main');
  git(root, 'checkout', '-qb', 'banner');
  add(root, 'ui/src/banner.js');
  git(root, 'push', '-qu', 'origin', 'banner');
  const s = session(root);
  s.prompt('Before a push that changes the UI, run the build.');
  pushRule(s);
  const push = pushing(s);
  // All of it is on origin/banner already.
  for (const c of ['git push', 'git push origin banner', 'git push origin HEAD', 'git push 2>&1 | tail -3', 'git push -q origin banner > push.log']) assert.equal(push(c), null, c);
  // origin/main doesn't have it.
  for (const c of ['git push origin HEAD:main', 'git push origin banner:main', 'git push origin +HEAD:refs/heads/main', 'git push origin banner && git push origin HEAD:main']) assert.ok(denied(push(c)), c);
  // No such destination here, no such remote, an option that can't be read.
  for (const c of ['git push origin HEAD:preview', 'git push elsewhere banner', 'git push -o ci.skip origin banner']) assert.ok(denied(push(c)), c);
});

test('a commit after an add that cannot be read plainly gets the rule', () => {
  const root = project();
  write(root, '.gitignore', 'ui/generated.js\n');
  git(root, 'add', '.gitignore');
  git(root, 'commit', '-qm', 'ignore the generated file');
  write(root, 'ui/generated.js', '// generated\n');
  const s = session(root);
  s.prompt('Before a commit that touches the UI, run the build.');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Build before a UI commit', '--who', 'me', '--why', 'the preview deploys it', '--before', 'git commit', '--run', 'npm run build:ui', '--files', 'ui/**'));
  const commit = (command) => { s.prompt('Commit it.'); return s.pre('Bash', { command }); };
  write(root, 'README.md', '# changed\n');
  git(root, 'add', 'README.md');
  // Redirects, a heredoc and a comment are not paths.
  const plain = ['git commit -m docs', 'git commit -m docs 2>&1 | tail -3', 'git commit -m docs > commit.log', "git commit -F - <<'EOF'\ndocs\nEOF", 'git commit -m docs # the readme', 'git add README.md && git commit -m ">= 2 pages"'];
  for (const c of plain) assert.equal(commit(c), null, c);
  for (const c of ['git add -f ui/generated.js && git commit -m x', 'git add --force ui/generated.js && git commit -m x', 'git add docs/* && git commit -m x', 'git add ui/made-by-the-line.js && git commit -m x', 'ls | xargs git add && git commit -m x', 'git reset --soft HEAD~1 && git commit -m x', 'git commit --amend --no-edit', 'cd .. && git commit -m x']) assert.ok(denied(commit(c)), c);
  write(root, 'ui/src/banner.js', '// new\n');
  git(root, 'add', 'ui/src/banner.js');
  for (const c of plain) assert.ok(denied(commit(c)), c);
});

test('a fresh branch with nothing of its own does not inherit what the default branch changed since the last tag', () => {
  const root = project();
  git(root, 'tag', 'v0.9.0');
  add(root, 'ui/src/banner.js');
  git(root, 'checkout', '-qb', 'fresh');
  const s = session(root);
  s.prompt('When the UI changed, a release carries the notes. Before a push that changes the UI, run the build.');
  releaseRule(s);
  pushRule(s);
  assert.ok(!brought(s), 'nothing of this branch is under ui/');
  assert.equal(pushing(s)(), null);
  // On a detached HEAD there is no telling which branch this is: the rule applies.
  git(root, 'checkout', '-q', '--detach');
  assert.ok(brought(s));
  git(root, 'checkout', '-q', 'fresh');
  write(root, 'ui/src/draft.js', '// not committed\n');
  assert.ok(brought(session(root, s.data)), 'uncommitted changes still count');
});
