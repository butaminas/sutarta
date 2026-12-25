// Folder rules reach Claude when it works in the folder through the shell, once per session.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { project, session, write } from './flow.mjs';
import { onOneCaseDisk } from '../../lib/one-case.mjs';
import { namedPaths } from '../../../adapters/claude-code/scoped.js';

const ctx = (o) => o?.hookSpecificOutput?.additionalContext || '';

test('a Bash command in a folder with rules gets them, once; other folders get nothing', () => {
  const root = project();
  write(root, '.claude/rules/server-api.md', '---\npaths:\n  - "server/api/**"\n---\n\n- Bump the API revision when a response changes — Dev One, 2026-12-05: clients cache per revision\n');
  const s = session(root);
  s.prompt('Make the slug filter trim whitespace.');
  assert.equal(s.pre('Bash', { command: 'cat ui/src/styles.css' }), null);
  assert.equal(s.pre('Bash', { command: 'ls' }), null);
  const out = ctx(s.pre('Bash', { command: 'cat server/app.js server/api/checks*.js' }));
  assert.match(out, /folder rules.*\n\nFrom \.claude\/rules\/server-api\.md \(for server\/api\/\*\*\):\n- Bump the API revision/s);
  assert.equal(s.pre('Bash', { command: "python3 - <<'E'\np='server/api/checks.js'\nE" }), null, 'once per session');
  const s2 = session(root, s.data);
  s2.prompt('Again.');
  assert.match(ctx(s2.pre('Bash', { command: "python3 - <<'E'\np='server/api/checks.js'\nopen(p,'w').write('x')\nE" })), /Bump the API revision/);
  const s3 = session(root, s.data);
  s3.prompt('And again.');
  assert.match(ctx(s3.pre('Bash', { command: 'cd server/api && grep -n slug checks.js' })), /Bump the API revision/);
});

test('named paths', () => {
  const root = project();
  const n = (c, cwd = root) => namedPaths(c, { root, cwd }).sort();
  assert.deepEqual(n('cat server/api/checks*.js README.md'), ['README.md', 'server/api/checks']);
  assert.deepEqual(n('curl https://example.com/a/b.js'), []);
  assert.ok(n('grep -n x checks.js', path.join(root, 'server/api')).includes('server/api/checks.js'));
});

test("a folder's rules come however the folder is spelled, on a disk that takes the spellings for one", () => onOneCaseDisk(() => {
  const root = project();
  write(root, '.claude/rules/server-api.md', '---\npaths:\n  - "server/api/**"\n---\n\n- Bump the API revision\n');
  for (const command of ['cat SERVER/Api/checks.js', 'cd Server/API && grep -n slug checks.js']) {
    const s = session(root);
    s.prompt('Look.');
    assert.match(ctx(s.pre('Bash', { command })), /Bump the API revision/, command);
  }
}));
