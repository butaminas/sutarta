// Loaded or updated mid-session (/reload-plugins): SessionStart didn't run for this version, so the
// sutarta command may not be there. Claude and the person are told once to restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, hook, ctxOf } from './flow.mjs';

const RESTART = /restart Claude Code/i;
const say = (s, sid, text) => hook('UserPromptSubmit', { ...s.base, session_id: sid, prompt_id: `p-${text.length}-${sid}`, prompt: text }, s.env);
const stateOf = (data, sid) => {
  const dir = path.join(data, 'projects');
  return fs.readdirSync(dir).map((k) => path.join(dir, k, 'sessions', `${sid}.json`)).find((f) => fs.existsSync(f));
};

test('a session that started with this version hears nothing', () => {
  const root = project();
  const s = session(root);
  const out = say(s, s.base.session_id, 'Look at the header.');
  assert.doesNotMatch(ctxOf(out) + (out?.systemMessage || ''), RESTART);
});

test('a session with no start is told once, and the person sees it', () => {
  const root = project();
  const s = session(root);
  const first = say(s, 'loaded-later', 'Look at the header.');
  assert.match(ctxOf(first), RESTART);
  assert.match(ctxOf(first), /nothing was saved/);
  assert.match(first.systemMessage, RESTART);
  const second = say(s, 'loaded-later', 'And the footer too.');
  assert.doesNotMatch(ctxOf(second) + (second?.systemMessage || ''), RESTART);
});

test('a session started by another version is told once', () => {
  const root = project();
  const s = session(root);
  const file = stateOf(s.data, s.base.session_id);
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), version: '0.0.1' }));
  assert.match(ctxOf(say(s, s.base.session_id, 'Look at the header.')), RESTART);
});

test('a .env value that is the version: told once when it is due, never when it isn\'t', () => {
  const { version } = JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
  const root = project();
  fs.writeFileSync(path.join(root, '.env'), `DB_PASSWORD=${version}\n`);
  const s = session(root);
  for (const text of ['Look at the header.', 'And the footer too, please.']) assert.doesNotMatch(ctxOf(say(s, s.base.session_id, text)), RESTART, text);
  assert.match(ctxOf(say(s, 'loaded-later', 'Look at the header.')), RESTART);
  assert.doesNotMatch(ctxOf(say(s, 'loaded-later', 'And the footer too.')), RESTART);
});
