// The note about what may be a secret (tests/contract/secrets.test.mjs) where Claude Code comes in: its
// rule files and auto memory, its settings, turns nobody typed, and runs without a person.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session as open, denied, ctxOf } from './flow.mjs';

// The end-of-turn question about rules and lessons is not what is tested here: the judge is off.
const session = (root, data = undefined, extra = {}) => open(root, data, { SUTARTA_JUDGE: 'off', ...extra });

const RAND = 'aB3dE5fG7hJ9kL2mN4pQ6rS8', OTHER = 'zY8xW6vU4tS2rQ9pN7mL5kJ3', HEX = '8c1f4e7a2b9d4063a5e8c7f19b2d6e40';
const read = (f) => fs.readFileSync(f, 'utf8');
const md = (root) => path.join(root, 'CLAUDE.md');
const add = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, `${text}\n`); };
const lineOf = (file, text) => read(file).split('\n').findIndex((l) => l.includes(text)) + 1;
const NOTE = /may be (?:a secret was|secrets were) written in /;
const quiet = (o, why) => { assert.doesNotMatch(ctxOf(o), /may be (?:a secret|secrets)/, why); assert.doesNotMatch(o?.systemMessage || '', /may be (?:a secret|secrets)/, why); };
// What Claude Code does for an Edit: the before-hook, the edit, the after-hook.
const edit = (s, file, text) => {
  const input = { file_path: file, content: (fs.existsSync(file) ? read(file) : '') + text + '\n' };
  const pre = s.pre('Write', input);
  if (denied(pre)) return { pre };
  add(file, text);
  return { pre, post: s.post('Write', input) };
};

test('several strings make one note, and it covers every file', () => {
  const root = project(), s = session(root), f = md(root), rule = path.join(root, '.claude/rules/ids.md'), mem = path.join(path.dirname(s.base.transcript_path), 'memory/notes.md');
  s.prompt('Note the ids.');
  add(f, `- one ${RAND}\n- two ${OTHER} and ${HEX}`);
  add(rule, `- three ${RAND.toLowerCase()}7`);
  add(mem, `- four ${OTHER.toLowerCase()}9`);
  const out = ctxOf(s.post('Bash', { command: 'node notes.mjs' }));
  assert.equal(out.match(/values that may be secrets were written/g).length, 1);
  assert.ok(out.includes(`CLAUDE.md (lines ${lineOf(f, RAND)}, ${lineOf(f, OTHER)})`), out);
  assert.match(out, /\.claude\/rules\/ids\.md \(line 1\)/);
  assert.match(out, /notes\.md \(line 1\)/);
  quiet(s.post('Bash', { command: 'node notes.mjs' }));
  quiet(s.stop());
});

test('a turn nobody typed: Claude judges it there and then', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('x');
  s.stop();
  s.prompt('<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n</task-notification>');
  const out = edit(s, f, `- board ${RAND}`).post;
  assert.match(ctxOf(out), NOTE);
  assert.equal(out.systemMessage, undefined);
  quiet(s.stop());
  quiet(s.prompt('Thanks, what is next?'));
});

test('without a person: a key is named in the final message, the file is left, and nothing loops', () => {
  const root = project(), s = session(root, undefined, { CLAUDE_CODE_SESSION_ATTENDED: '0' }), f = md(root);
  s.prompt('Note the id.');
  const { pre, post } = edit(s, f, `- board ${RAND}`);
  assert.equal(denied(pre), false);
  assert.ok(read(f).includes(RAND));
  assert.match(ctxOf(post), NOTE);
  assert.match(ctxOf(post), /name the file and line in your final message/);
  assert.doesNotMatch(ctxOf(post), /ask the person/);
  assert.equal(post.systemMessage, undefined);
  quiet(s.post('Bash', { command: 'node notes.mjs' }));
  add(f, `- other ${OTHER}`);
  assert.equal(s.stop(), null, 'never sent back');
});

test('settings and scripts under .claude/ are not swept: told of from the call itself, and never refused', () => {
  const root = project(), s = session(root);
  s.prompt('x');
  const settings = { file_path: path.join(root, '.claude/settings.json'), content: `{"env":{"BOARD":"${OTHER}"}}\n` };
  const first = s.pre('Write', settings);
  assert.equal(denied(first), false);
  assert.match(ctxOf(first), /written in \.claude\/settings\.json \(line 1\)/);
  s.stop();
  s.prompt('y');
  const command = `echo 'KEY=${RAND}' > .claude/hooks/x.sh`;
  assert.equal(denied(s.pre('Bash', { command })), false);
  add(path.join(root, '.claude/hooks/x.sh'), `KEY=${RAND}`);
  assert.match(ctxOf(s.post('Bash', { command })), /written in \.claude\/hooks\/x\.sh \(line 1\)/);
});
