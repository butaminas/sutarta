// A Read starts Node only under a project with a hold or a note a read can bring up: run.sh matches
// the path against hot/<key> with shell built-ins. A fake node that logs each start shows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { project, session, ctxOf } from './flow.mjs';
import { tmpdir, PLUGIN } from '../../helpers.mjs';

function fakeNode() {
  const dir = tmpdir(), log = path.join(dir, 'starts');
  const bin = path.join(dir, 'node');
  fs.writeFileSync(bin, `#!/bin/sh\necho started >> '${log}'\nexit 0\n`, { mode: 0o755 });
  return { bin, starts: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(plainLine).length : 0) };
}
const read = (data, node, file) => spawnSync('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), 'PreToolUse'], {
  input: JSON.stringify({ session_id: 's', cwd: path.dirname(file), tool_name: 'Read', tool_input: { file_path: file } }),
  encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_DATA: data, SUTARTA_NODE: node.bin },
});

// Without the patterns for a disk that ignores case (tests/contract/same-file.test.mjs has those).
const plainLine = (l) => l && !l.startsWith('~/');

test('a Read starts Node only under a project with a hold; the hold still reaches its reads', () => {
  const held = project(), other = project();
  const s = session(held);
  s.prompt('Leave the server code alone until the review is done.');
  const r = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave server code alone', '--who', 'me', '--why', 'review', '--until', 'the review is done', '--paths', 'server/**');
  assert.equal(r.status, 0, r.stderr);
  const hot = fs.readdirSync(path.join(s.data, 'hot'));
  assert.equal(hot.length, 1);
  assert.deepEqual(fs.readFileSync(path.join(s.data, 'hot', hot[0]), 'utf8').split('\n').filter(plainLine), [held]);

  const node = fakeNode();
  read(s.data, node, path.join(other, 'README.md'));
  read(s.data, node, `${held}-other/x.js`); // a folder whose name starts the same
  assert.equal(node.starts(), 0, 'no Node for a read outside it');
  read(s.data, node, path.join(held, 'server/api/checks.js'));
  assert.equal(node.starts(), 1);
  // With the real Node, the hold is said on that read.
  assert.match(ctxOf(s.pre('Read', { file_path: path.join(held, 'server/api/checks.js') })), /Leave server code alone/);

  // After the next hook, only reads under the hold's folder: the project's other files skip Node.
  s.prompt('What is next?');
  assert.deepEqual(fs.readFileSync(path.join(s.data, 'hot', hot[0]), 'utf8').split('\n').filter(plainLine), [path.join(held, 'server')]);
  read(s.data, node, path.join(held, 'README.md'));
  assert.equal(node.starts(), 1, 'a read in the held project but outside the held folder');
  read(s.data, node, path.join(held, 'server/api/checks.js'));
  assert.equal(node.starts(), 2);

  // A marker an older version wrote (empty) is ignored; "*" means every read.
  fs.writeFileSync(path.join(s.data, 'hot', 'old'), '');
  read(s.data, node, path.join(other, 'README.md'));
  assert.equal(node.starts(), 2, 'a stale empty marker no longer makes every read start Node');
  fs.writeFileSync(path.join(s.data, 'hot', 'old'), '*\n');
  read(s.data, node, path.join(other, 'README.md'));
  assert.equal(node.starts(), 3);
});

test('hot: more folders than the runner should scan is every read; a root that no longer exists is dropped', async () => {
  const { Store } = await import('../../../core/store.js');
  const data = tmpdir(), root = project();
  const gone = path.join(tmpdir(), 'gone');
  fs.mkdirSync(gone);
  const st = new Store({ data, project: { key: 'k', root } });
  st.alias = gone;
  st.setHot(true, { prefixes: ['a/**'.replace('/**', '')] });
  assert.deepEqual(fs.readFileSync(path.join(data, 'hot', 'k'), 'utf8').split('\n').filter(plainLine).sort(), [path.join(gone, 'a'), path.join(root, 'a')].sort());
  fs.rmSync(gone, { recursive: true });
  st.alias = null;
  st.setHot(true, { prefixes: ['a'] });
  assert.deepEqual(fs.readFileSync(path.join(data, 'hot', 'k'), 'utf8').split('\n').filter(plainLine), [path.join(root, 'a')], 'a deleted worktree\'s root leaves the file');
  st.setHot(true, { prefixes: Array.from({ length: 40 }, (_, i) => `p${i}`) });
  assert.equal(fs.readFileSync(path.join(data, 'hot', 'k'), 'utf8'), '*\n');
});

test('the folder the session was opened in is listed too when it is another spelling of the root', () => {
  const root = project();
  const link = path.join(tmpdir(), 'link');
  fs.symlinkSync(root, link);
  const s = session(link);
  s.prompt('Leave the server code alone until the review is done.');
  s.sutarta('remember', '--kind', 'hold', '--text', 'Leave server code alone', '--who', 'me', '--why', 'review', '--until', 'the review is done', '--paths', 'server/**');
  s.prompt('What is next?');
  const [f] = fs.readdirSync(path.join(s.data, 'hot'));
  assert.deepEqual(fs.readFileSync(path.join(s.data, 'hot', f), 'utf8').split('\n').filter(plainLine).sort(), [path.join(link, 'server'), path.join(root, 'server')].sort());
  const node = fakeNode();
  read(s.data, node, path.join(link, 'server/api/checks.js'));
  assert.equal(node.starts(), 1);
});

test('a note\'s topic words: a Read starts Node only when its path holds one, in any case', () => {
  const data = tmpdir(), node = fakeNode();
  fs.mkdirSync(path.join(data, 'hot'));
  // What setHot writes for notes about "billing, invoices" (stems billing → bill, invoices → invoic).
  fs.writeFileSync(path.join(data, 'hot', 'k1'), '~*[bB][iI][lL][lL]*\n~*[iI][nN][vV][oO][iI][cC]*\n');
  const root = tmpdir();
  read(data, node, path.join(root, 'src/server/routes.ts'));
  read(data, node, path.join(root, 'README.md'));
  assert.equal(node.starts(), 0);
  read(data, node, path.join(root, 'src/BillingPage.tsx'));
  read(data, node, path.join(root, 'api/invoices/list.go'));
  read(data, node, path.join(root, 'docs/INVOICE-FLOW.md'));
  assert.equal(node.starts(), 3);
});
