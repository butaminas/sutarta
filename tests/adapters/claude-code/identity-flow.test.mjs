// What a session says when this repo looks like a listed one but isn't by its origin, and when it
// can't be recognised at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, git } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const noticeOf = (o) => o?.systemMessage || '';

test('a host alias of a listed repo is said at session start, never guessed; --as connects it', () => {
  const folder = path.join(tmpdir(), 'mem');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, 'repos.json'), JSON.stringify({ version: 1, repos: { app: { match: ['github.com/acme/app'] } } }));
  const root = project(); git(root, 'remote', 'add', 'origin', 'git@github-work:acme/app.git');
  const s = session(root, tmpdir(), { SUTARTA_SHARED: folder });
  assert.match(noticeOf(s.first), /isn't listed in .*"app" there is github\.com\/acme\/app.*sutarta shared connect --as app/);
  assert.doesNotMatch(s.sutarta('team', 'status').stdout, /shared as/);
  const web = JSON.parse(fs.readFileSync(path.join(folder, 'repos.json'), 'utf8'));
  web.repos.web = { match: ['github.com/acme/web'] };
  fs.writeFileSync(path.join(folder, 'repos.json'), JSON.stringify(web));
  const wrong = s.sutarta('team', 'connect', '--as', 'web');
  assert.equal(wrong.status, 2, 'a different repo is never merged into another entry');
  assert.match(wrong.stderr, /doesn't look like this repo/);
  const c = s.sutarta('team', 'connect', '--as', 'app');
  assert.equal(c.status, 0, c.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'repos.json'), 'utf8')).repos.app.match, ['github.com/acme/app', 'github-work/acme/app']);
  assert.match(s.sutarta('team', 'status').stdout, /shared as "app"/);
  assert.doesNotMatch(noticeOf(s.start()), /isn't listed/);
});

test('a shallow clone with no remote is said to stay on this machine', () => {
  const src = project();
  const bare = path.join(tmpdir(), 'b.git');
  execFileSync('git', ['clone', '-q', '--bare', src, bare]);
  const shallow = path.join(tmpdir(), 'sh');
  execFileSync('git', ['clone', '-q', '--depth', '1', `file://${bare}`, shallow]);
  const s = session(shallow, tmpdir(), { SUTARTA_SHARED: path.join(tmpdir(), 'mem') });
  assert.match(noticeOf(s.first), /shallow clone with no remote/);
});
