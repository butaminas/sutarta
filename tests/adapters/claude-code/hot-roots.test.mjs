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
  return { bin, starts: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).length : 0) };
}
const read = (data, node, file) => spawnSync('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), 'PreToolUse'], {
  input: JSON.stringify({ session_id: 's', cwd: path.dirname(file), tool_name: 'Read', tool_input: { file_path: file } }),
  encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_DATA: data, SUTARTA_NODE: node.bin },
});

test('a Read starts Node only under a project with a hold; the hold still reaches its reads', () => {
  const held = project(), other = project();
  const s = session(held);
  s.prompt('Leave the server code alone until the review is done.');
  const r = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave server code alone', '--who', 'me', '--why', 'review', '--until', 'the review is done', '--paths', 'server/**');
  assert.equal(r.status, 0, r.stderr);
  const hot = fs.readdirSync(path.join(s.data, 'hot'));
  assert.equal(hot.length, 1);
  assert.deepEqual(fs.readFileSync(path.join(s.data, 'hot', hot[0]), 'utf8').split('\n').filter(Boolean), [held]);

  const node = fakeNode();
  read(s.data, node, path.join(other, 'README.md'));
  read(s.data, node, `${held}-other/x.js`); // a folder whose name starts the same
  assert.equal(node.starts(), 0, 'no Node for a read outside it');
  read(s.data, node, path.join(held, 'server/api/checks.js'));
  assert.equal(node.starts(), 1);
  // With the real Node, the hold is said on that read.
  assert.match(ctxOf(s.pre('Read', { file_path: path.join(held, 'server/api/checks.js') })), /Leave server code alone/);

  // A marker written by an older version (empty): every read starts Node, as before.
  fs.writeFileSync(path.join(s.data, 'hot', 'old'), '');
  read(s.data, node, path.join(other, 'README.md'));
  assert.equal(node.starts(), 2);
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
  assert.deepEqual(fs.readFileSync(path.join(s.data, 'hot', f), 'utf8').split('\n').filter(Boolean).sort(), [link, root].sort());
  const node = fakeNode();
  read(s.data, node, path.join(link, 'server/api/checks.js'));
  assert.equal(node.starts(), 1);
});
