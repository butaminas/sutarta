// Sending a project's memory to a git repo takes it off the machine: never approved silently, and
// only when the person asked for it. A folder stays on the machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, git } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const decision = (o) => o?.hookSpecificOutput?.permissionDecision || null;

test('connect: a git repo needs the person\'s words and their permission prompt; a folder is approved', () => {
  const bare = path.join(tmpdir(), 'room.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const folder = path.join(tmpdir(), 'mem');
  const root = project(); git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  const t = path.join(tmpdir(), 'transcript.jsonl');
  const s = session(root, tmpdir(), { SUTARTA_SHARED: `file://${bare} ${folder}`, SUTARTA_TRANSCRIPT: t });

  s.prompt('Fix the login button.');
  assert.equal(decision(s.pre('Bash', { command: `sutarta team connect --team file://${bare}` })), null, 'not approved silently');
  assert.equal(decision(s.pre('Bash', { command: 'sutarta team connect' })), null);
  assert.equal(decision(s.pre('Bash', { command: `sutarta team connect --team ${folder}` })), 'allow');
  assert.equal(decision(s.pre('Bash', { command: 'sutarta remember --kind hold --text x' })), 'allow');

  const no = s.sutarta('team', 'connect', '--team', `file://${bare}`);
  assert.equal(no.status, 2);
  assert.match(no.stderr + no.stdout, /needs the person's own yes/);
  s.prompt('Ok, go ahead.');
  const yes = s.sutarta('team', 'connect', '--team', `file://${bare}`);
  assert.equal(yes.status, 0, yes.stderr);
});

test('connect: the yes must be in the person\'s last message; an unreadable transcript is no', () => {
  const bare = path.join(tmpdir(), 'room.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const root = project(); git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  const t = path.join(tmpdir(), 'transcript.jsonl');
  const s = session(root, tmpdir(), { SUTARTA_SHARED: `file://${bare}`, SUTARTA_TRANSCRIPT: t });
  assert.equal(s.sutarta('team', 'connect').status, 4, 'no transcript: refused (fails closed)');
  s.prompt('Sync the lockfile with the team branch, then connect the database.');
  assert.equal(s.sutarta('team', 'connect').status, 2, '"sync" and "connect" about other things are no yes');
  s.prompt('Share this project with the team.');
  s.prompt('Now fix the login button.');
  const later = s.sutarta('team', 'connect');
  assert.equal(later.status, 2, 'an earlier yes, followed by other work, is not this one: ' + later.stdout + later.stderr);
  s.prompt('Connect this repo to the team memory.');
  assert.equal(s.sutarta('team', 'connect').status, 0, 'said in the last message');
});
