// Sending a project's memory to a git repo takes it off the machine: never approved silently, and
// put to the person unless the place is in their setting or they approved it before (tests/contract/sharing.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, git, commandOf, tokenOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const user = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n';
const decision = (o) => o?.hookSpecificOutput?.permissionDecision || null;

const room = () => { const bare = path.join(tmpdir(), 'room.git'); execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]); return `file://${bare}`; };
const web = () => { const root = project(); git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git'); return root; };

test('connect: a place that only comes from the environment is put to them; one they approved goes to the usual permission prompt', () => {
  const url = room(), folder = path.join(tmpdir(), 'mem'), t = path.join(tmpdir(), 'transcript.jsonl');
  const s = session(web(), tmpdir(), { SUTARTA_SHARED: `${url} ${folder}`, SUTARTA_TRANSCRIPT: t });
  const connect = ['team', 'connect', '--team', url], ask = () => s.pre('Bash', { command: commandOf(connect) });
  // Words about sharing, a yes in any language, the address itself: the prompt decides, not the words.
  for (const text of ['Fix the login button.', 'Yes, share it with the team.', 'Taip, dalinkis su komanda.', `Dalinkis taisyklėmis per ${url}.`]) {
    fs.appendFileSync(t, user(text));
    const o = ask();
    assert.equal(decision(o), 'ask', text);
    assert.match(o.hookSpecificOutput.permissionDecisionReason, /shares this project's rules, and those of every other project it lists, in file:\/\/\S*room\.git, a place that isn't in the setting the person saved and that they haven't approved before \(everyone who can read that git repo reads them\)/);
    assert.equal(s.bare(connect).status, 4, 'nothing without the yes');
  }
  assert.equal(s.bare(connect, { SUTARTA_TOKEN: tokenOf(ask().hookSpecificOutput) }).stderr, '', 'approved');

  // Approved once: that place isn't asked about again, but never approved silently either.
  assert.equal(decision(ask()), null);
  assert.equal(s.bare(connect).status, 0);
  // A folder from the environment is no more theirs than a URL is.
  const other = ['team', 'connect', '--team', folder];
  const o = s.pre('Bash', { command: commandOf(other) });
  assert.equal(decision(o), 'ask');
  assert.match(o.hookSpecificOutput.permissionDecisionReason, /a folder: every agent and person who can open it reads them/);
  assert.equal(decision(s.pre('Bash', { command: 'sutarta remember --kind hold --text x' })), 'allow');
});

test('where nobody can answer a prompt, sharing with a place nobody named is refused', () => {
  const space = path.join(tmpdir(), 'space'), t = path.join(tmpdir(), 'transcript.jsonl');
  fs.writeFileSync(t, user('Share my rules with my other repos.'));
  const s = session(web(), tmpdir(), { SUTARTA_SHARED: room(), SUTARTA_TRANSCRIPT: t, CLAUDE_CODE_SESSION_ATTENDED: '0' });
  for (const args of [['shared', 'use', space], ['shared', 'connect'], ['shared', 'cover', 'github.com/acme/*']]) {
    const o = s.pre('Bash', { command: commandOf(args) });
    assert.equal(decision(o), 'deny', args.join(' '));
    assert.match(o.hookSpecificOutput.permissionDecisionReason, /they can't be asked here.*Ask them, in a plain message, to write [a-z ]+ themselves/s);
    const r = s.bare(args);
    assert.equal(r.status, 4);
    assert.match(r.stderr, /they can't be asked here/);
  }
  assert.ok(!fs.existsSync(space));
});
