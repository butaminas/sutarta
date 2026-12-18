// Changing a shared space always goes through the host's approval prompt.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, git } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const decision = (o) => o?.hookSpecificOutput?.permissionDecision || null;

test('connect: changing either a git or folder destination asks for approval', () => {
  const bare = path.join(tmpdir(), 'room.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const folder = path.join(tmpdir(), 'mem');
  const root = project(); git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  const t = path.join(tmpdir(), 'transcript.jsonl');
  const s = session(root, tmpdir(), { SUTARTA_SHARED: `file://${bare} ${folder}`, SUTARTA_TRANSCRIPT: t });

  s.prompt('Fix the login button.');
  assert.equal(decision(s.pre('Bash', { command: `sutarta team connect --team file://${bare}` })), 'ask', 'not approved silently');
  assert.equal(decision(s.pre('Bash', { command: 'sutarta team connect' })), 'ask');
  assert.equal(decision(s.pre('Bash', { command: `sutarta team connect --team ${folder}` })), 'ask');
  assert.equal(decision(s.pre('Bash', { command: 'sutarta remember --kind hold --text x' })), 'allow');

  const no = s.unapproved('team', 'connect', '--team', `file://${bare}`);
  assert.equal(no.status, 4);
  s.prompt('Ok, go ahead.');
  const yes = s.sutarta('team', 'connect', '--team', `file://${bare}`);
  assert.equal(yes.status, 0, yes.stderr);
});

test('connect: approval needs a verified turn and a token even after an explicit yes', () => {
  const bare = path.join(tmpdir(), 'room.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const root = project(); git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  const t = path.join(tmpdir(), 'transcript.jsonl');
  const s = session(root, tmpdir(), { SUTARTA_SHARED: `file://${bare}`, SUTARTA_TRANSCRIPT: t });
  assert.equal(s.sutarta('team', 'connect').status, 4, 'no transcript: refused (fails closed)');
  s.prompt('Sync the lockfile with the team branch, then connect the database.');
  assert.equal(s.unapproved('team', 'connect').status, 4);
  s.prompt('Share this project with the team.');
  s.prompt('Now fix the login button.');
  const later = s.unapproved('team', 'connect');
  assert.equal(later.status, 4, 'an earlier yes, followed by other work, is not this one: ' + later.stdout + later.stderr);
  s.prompt('Connect this repo to the team memory.');
  assert.equal(s.sutarta('team', 'connect').status, 0, 'said in the last message');
});
