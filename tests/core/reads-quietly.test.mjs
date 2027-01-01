// The guard on the shared folder and sutarta's own data: a part that throws messages away (2>/dev/null) writes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { createHost } from '../../adapters/claude-code/host.js';
import { checkBash } from '../../core/guards.js';

const host = createHost({ env: {} }), cwd = tmpdir();
const SPACE = path.join(os.homedir(), 'team-rules'), DATA = path.join(tmpdir(), 'data'), ROOM = path.join(cwd, 'rules');
const refused = (/** @type {string} */ command, at = cwd) => !!checkBash({ host, command, cwd: at, envValues: [], data: DATA, spaces: [SPACE], rooms: [ROOM] });
const QUIET = ['2>/dev/null', '2> /dev/null', '2>>/dev/null', '>/dev/null', '1>/dev/null', '&>/dev/null', '&> /dev/null', '>&/dev/null', '2>&1', '>&2', '2>&-', '>/dev/null 2>&1', '2>/dev/null | head -5', '2>/dev/null; echo done', '2>/dev/null && pwd', '2>&1 | tail -3'];

test('a command that only reads the folder passes, with its messages thrown away or joined', () => {
  for (const q of QUIET) for (const c of ['cat ~/team-rules/README*', 'ls -la . ~/team-rules', `cat ${DATA}/notes.json`, `grep -rn build ${ROOM}`, 'git -C ~/team-rules log --oneline', 'cd ~/team-rules && cat README.md', 'find ~/team-rules -name "*.md"']) assert.equal(refused(`${c} ${q}`), false, `${c} ${q}`);
  for (const c of ['ls -la . .. ~/team-rules; cat README* package.json 2>/dev/null', 'echo "$(cat ~/team-rules/README.md 2>/dev/null)"', 'cat ~/team-rules/a.md 2>/dev/null\nls 2>&1', 'cp ~/team-rules/a.md copy.md 2>/dev/null']) assert.equal(refused(c), false, c);
  for (const c of ['cat README.md 2>&1', 'ls 2>/dev/null']) assert.equal(refused(c, SPACE), false, `in the folder: ${c}`);
});

test('a command that writes into the folder is refused, also with such a part in it', () => {
  for (const q of ['', ...QUIET]) for (const c of [
    'echo x > ~/team-rules/a.md', 'echo x >> ~/team-rules/a.md', 'echo x >| ~/team-rules/a.md', 'echo x &> ~/team-rules/a.md', 'echo x | tee ~/team-rules/a.md', 'rm ~/team-rules/a.md', 'rm -rf ~/team-rules', 'mv ~/team-rules/a.md b.md', 'cp b.md ~/team-rules/a.md',
    "sed -i '' s/a/b/ ~/team-rules/a.md", 'touch ~/team-rules/b.md', 'git -C ~/team-rules commit -am x', 'git -C ~/team-rules checkout .', `echo x > ${DATA}/notes.json`, `rm ${ROOM}/a.md`, 'cd ~/team-rules && echo x > a.md', 'cd ~/team-rules && rm a.md', 'find ~/team-rules -name "*.md" -delete', 'curl -o ~/team-rules/a.md https://example.com/a',
  ]) assert.equal(refused(`${c} ${q}`), true, `${c} ${q}`);
  for (const q of QUIET) assert.equal(refused(`sed -e s/a/b/ -i ~/team-rules/a.md ${q}`), true, `sed … -i ${q}`);
  for (const c of [
    'echo x 2>/dev/null > ~/team-rules/a.md', '2>/dev/null rm ~/team-rules/a.md', 'cat b.md 2>/dev/null >~/team-rules/a.md', 'cat ~/team-rules/a.md 2>/dev/null | tee ~/team-rules/b.md', 'cat ~/team-rules/a.md 2>/dev/null; rm ~/team-rules/a.md', 'echo x >~/team-rules/a2>/dev/null', `rm ${ROOM}/a.md>/dev/null`, 'sh -c "rm ~/team-rules/a.md 2>/dev/null"',
  ]) assert.equal(refused(c), true, c);
  for (const c of ['echo x > a.md 2>/dev/null', 'rm a.md 2>&1']) assert.equal(refused(c, SPACE), true, `in the folder: ${c}`);
});

test('only /dev/null itself and a number count: a path or a name that begins so is a file', () => {
  const up = `/dev/null/../..${SPACE}/a.md`;
  for (const c of [`cat ~/team-rules/a.md >${up}`, `cat ~/team-rules/a.md > /dev/null"/../..${SPACE}/a.md"`, 'cat ~/team-rules/a.md >/dev/nullx', 'cat ~/team-rules/a.md >/dev/null$X', 'cat ~/team-rules/a.md >/dev/null\\x', 'cat ~/team-rules/a.md >&2x', 'cat ~/team-rules/a.md >&2"x"', 'cat ~/team-rules/a.md >&x']) assert.equal(refused(c), true, c);
  const f = path.join(tmpdir(), 'rules1');
  assert.ok(checkBash({ host, command: `rm ${f}>/dev/null`, cwd, envValues: [], data: null, spaces: [f] }), 'a digit at the end of a name stays with the name');
});
