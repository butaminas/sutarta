// Session start syncs every shared memory at once; one that is slow doesn't hold the session up,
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

test('a slow shared memory does not hold the session start; the other one syncs', () => {
  const slow = room({ other: { match: ['example.invalid/acme/other'] } });
  const mine = room({ web: { match: ['example.invalid/acme/web'] } });
  const root = project(); git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  const env = { SUTARTA_SHARED: `file://${slow.bare} file://${mine.bare}` };
  const s = session(root, tmpdir(), env);
  const edit = () => s.pre('Edit', { file_path: path.join(root, 'server/api/checks.js'), old_string: 'a', new_string: 'b' });
  assert.ok(!denied(edit()));

  push(mine, '20261210-0000a001', { kind: 'hold', repo: 'web', until: 'the review is done', paths: ['server/**'] }, 'Leave the server code alone.');
  // The slow one: a sync of it is running (another process holds its lock), so none is started.
  const lock = path.join(s.data, 'shared', parseLocation(`file://${slow.bare}`).id, 'lock');
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'owner'), 'another process');
  try {
    later(s.data);
    const a = Date.now();
    s.start();
    const took = Date.now() - a;
    assert.ok(took < 3500, `the start waited ${took} ms`);
    assert.ok(denied(edit()), 'the hold from the other shared memory arrived');
  } finally { fs.rmSync(lock, { recursive: true, force: true }); }
});
