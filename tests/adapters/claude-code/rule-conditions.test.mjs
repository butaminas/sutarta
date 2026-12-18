// A moment or task rule that applies only when the change touches certain files (--files): the step is
// not demanded when the change doesn't, and still is when it does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, session, denied, write } from './flow.mjs';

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
