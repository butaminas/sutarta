// Session start syncs every shared space at once; one that is slow doesn't hold the session up,
// and the others' news still arrives.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, denied, git, later } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { parseLocation } from '../../../core/team.js';
import { serialize } from '../../../core/frontmatter.js';

function room(repos) {
  const bare = path.join(tmpdir(), 'room.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const work = tmpdir();
  execFileSync('git', ['clone', '-q', bare, work], { stdio: 'ignore' });
  fs.writeFileSync(path.join(work, 'repos.json'), JSON.stringify({ version: 1, repos }, null, 2));
  execFileSync('git', ['add', '-A'], { cwd: work });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'room'], { cwd: work });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: work });
  return { bare, work };
}
function push(r, id, meta, body) {
  fs.mkdirSync(path.join(r.work, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(r.work, 'memories', `${id}.md`), serialize({ format: 1, id, status: 'active', audience: 'team', recorded_at: '2026-12-10T09:00:00Z', decided_by: ['Ana'], said_at: '2026-12-10', recorded_by: 'Ana', ...meta }, body));
  execFileSync('git', ['add', '-A'], { cwd: r.work });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'add'], { cwd: r.work });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: r.work });
}

// An `ssh` on PATH that answers every host with one local repo. From hold() on, it logs that it was
// asked and answers nothing until answer().
function slowRemote(bare) {
  const bin = tmpdir();
  const file = (name) => path.join(bin, name);
  fs.writeFileSync(file('ssh'), `#!/bin/sh
for cmd; do :; done
if [ -e '${file('held')}' ]; then
  echo asked >> '${file('log')}'
  while [ -e '${file('held')}' ]; do kill -0 $PPID 2>/dev/null || exit 1; sleep 0.1; done
  echo answered >> '${file('log')}'
fi
exec "\${cmd%% *}" '${bare}'
`, { mode: 0o755 });
  return {
    env: { PATH: `${bin}${path.delimiter}${process.env.PATH}` },
    hold: () => fs.writeFileSync(file('held'), ''),
    answer: () => fs.rmSync(file('held'), { force: true }),
    log: () => (fs.existsSync(file('log')) ? fs.readFileSync(file('log'), 'utf8').trim().split('\n') : []),
  };
}
const until = (what, ok) => {
  for (let i = 0; i < 600; i++) { if (ok()) return; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); }
  assert.fail(`never: ${what}`);
};

// By the order of events, never by the clock: whatever the machine's load, the start is over while the
// slow space has not answered yet, and the other space's news is in before it does.
test('a slow shared space does not hold the session start; the other one syncs', () => {
  const remote = slowRemote(room({ other: { match: ['example.invalid/acme/other'] } }).bare);
  const mine = room({ web: { match: ['example.invalid/acme/web'] } });
  const root = project(); git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  const slowUrl = 'ssh://slow.invalid/room.git';
  const s = session(root, tmpdir(), { SUTARTA_SHARED: `${slowUrl} file://${mine.bare}`, ...remote.env });
  const edit = () => s.pre('Edit', { file_path: path.join(root, 'server/api/checks.js'), old_string: 'a', new_string: 'b' });
  assert.ok(!denied(edit()));
  const at = path.join(s.data, 'shared', parseLocation(slowUrl).id);
  until('the first copy of both', () => ['', '../' + parseLocation(`file://${mine.bare}`).id].every((x) => fs.existsSync(path.join(at, x, 'repo/.git'))) && !fs.existsSync(path.join(at, 'lock')));

  push(mine, '20261210-0000a001', { kind: 'hold', repo: 'web', until: 'the review is done', paths: ['server/**'] }, 'Leave the server code alone.');
  remote.hold();
  try {
    later(s.data);
    s.start();
    // Its sync writes a report when it ends, in whatever way; the start would have read it.
    until('the slow space is asked', () => remote.log().length > 0);
    assert.ok(fs.existsSync(path.join(at, 'lock')), 'the start was over while the slow space was still being synced');
    until('the hold from the other shared space arrives', () => denied(edit()));
    assert.deepEqual(remote.log(), ['asked'], 'and the slow one has still not answered');
  } finally { remote.answer(); }
  until('the slow space syncs after all', () => remote.log().includes('answered') && !fs.existsSync(path.join(at, 'lock')));
});
