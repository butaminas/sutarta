// A --files condition is skipped only when it is certainly false: not when the same line first changes
// the index, HEAD or a branch, or a file's mode, and never because the task's own trigger looks harmless.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, denied, write, git } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const moment = (root, before) => {
  const s = session(root);
  assert.equal(s.sutarta('remember', '--kind', 'moment', '--text', 'Check the UI first', '--who', 'me', '--why', 'none', '--before', before, '--run', 'npm run build:ui', '--files', 'ui/**').status, 0);
  return s;
};
const stopped = (s, command) => { s.prompt(`Run it: ${command.length}`); return denied(s.pre('Bash', { command })); };
const commitAll = (root, message) => { git(root, 'add', '-A'); git(root, 'commit', '-qm', message); };
const published = (root) => {
  const bare = path.join(tmpdir(), 'origin.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  git(root, 'remote', 'add', 'origin', bare);
  git(root, 'push', '-qu', 'origin', 'main');
};

test('restore from another branch, then commit', () => {
  const root = project();
  write(root, 'ui/banner.js', 'export const a = 1;\n');
  commitAll(root, 'banner');
  git(root, 'checkout', '-qb', 'feature');
  write(root, 'ui/banner.js', 'export const a = 2;\n');
  commitAll(root, 'new banner');
  git(root, 'checkout', '-q', 'main');
  const s = moment(root, 'git commit');
  assert.ok(stopped(s, 'git restore --source=feature --staged -- ui/banner.js && git commit -m banner'));
});

test('a mode-only change is a change', () => {
  const root = project();
  write(root, 'ui/build.sh', 'echo hi\n');
  commitAll(root, 'script');
  const s = moment(root, 'git commit');
  assert.ok(!stopped(s, 'git add server/app.js && git commit -m x'), 'literal paths elsewhere: certainly not');
  assert.ok(stopped(s, 'git add --chmod=+x ui/build.sh && git commit -m x'));
  assert.ok(stopped(s, 'chmod +x ui/build.sh && git commit -am x'));
  assert.ok(stopped(s, 'cd ui && chmod -x build.sh && git commit -am x'));
  assert.ok(!stopped(s, 'chmod +x server/app.js && git commit -am x'));
});

test('a pull before a push brings commits in', () => {
  const root = project();
  published(root);
  const s = moment(root, 'git push');
  assert.ok(!stopped(s, 'git push origin main'), 'nothing to send under ui/');
  assert.ok(stopped(s, 'git pull --ff-only upstream main && git push origin main'));
  assert.ok(stopped(s, 'git fetch upstream main:main && git push origin main'));
  assert.ok(stopped(s, 'bash -c "git pull" && git push origin main'));
});

test('a task rule on git push: the push is never read-only for it', () => {
  const root = project();
  published(root);
  git(root, 'tag', 'v1.0.0');
  write(root, 'ui/banner.js', 'export const a = 2;\n');
  commitAll(root, 'banner');
  const data = tmpdir();
  assert.equal(session(root, data).sutarta('remember', '--kind', 'task', '--text', 'Look at the screens first', '--who', 'me', '--why', 'none', '--task', 'sending UI work', '--trigger', 'git push', '--files', 'ui/**').status, 0);
  const once = (command) => { const s = session(root, data); s.prompt('Send it.'); return denied(s.pre('Bash', { command })); };
  for (const command of ['git push', 'git push -v', 'git push --verify', 'git push --delete origin old']) assert.ok(once(command), command);
  assert.ok(!once('git push --dry-run'));
  git(root, 'tag', 'v1.1.0'); // tagged, still not sent
  assert.ok(once('git push'), 'what the push sends counts, also from before the last tag');
});
