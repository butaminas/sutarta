// A folder's rule is given once: not again when Claude Code loaded it itself with a file read there, and by one of
// several commands that start together.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { PLUGIN } from '../../helpers.mjs';
import { project, session, write, ctxOf } from './flow.mjs';

const RULE = /Bump the API revision/, FILE = 'server/api/checks.js', LOOK = { command: `cat ${FILE}` };
const start = () => {
  const root = project();
  write(root, '.claude/rules/server-api.md', '---\npaths:\n  - "server/api/**"\n---\n\n- Bump the API revision\n');
  const s = session(root);
  s.prompt('Look.');
  const line = (o) => { fs.mkdirSync(path.dirname(s.base.transcript_path), { recursive: true }); fs.appendFileSync(s.base.transcript_path, `${JSON.stringify(o)}\n`); };
  return { s, line, read: (file, more = {}) => line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Read', input: { file_path: path.join(root, file) } }] }, ...more }) };
};
const given = (s, more) => RULE.test(ctxOf(s.pre('Bash', LOOK, more)));

test('after a Read in the folder the rule is there already', () => {
  const { s, read } = start();
  read(FILE);
  assert.equal(given(s), false);
  assert.equal(given(s), false);
});

test('a Read elsewhere, by a helper, or before the conversation was summed up loads nothing here', () => {
  const summedUp = { type: 'user', isCompactSummary: true, message: { role: 'user', content: 'So far…' } };
  for (const put of [({ read }) => read('README.md'), ({ read }) => read(FILE, { isSidechain: true }), ({ read, line }) => { read(FILE); line(summedUp); }]) {
    const at = start();
    put(at);
    assert.equal(given(at.s), true);
    assert.equal(given(at.s), false);
  }
  const { s, read } = start();
  read(FILE);
  assert.equal(given(s, { agent_id: 'h1', agent_type: 'general-purpose' }), true, 'a helper has not seen what Claude read');
});

test('of commands that start together one gives it', async () => {
  const { s } = start();
  const run = () => new Promise((done) => {
    const k = spawn('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), 'PreToolUse'], { env: { ...process.env, ...s.env }, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    k.stdout.on('data', (d) => { out += d; });
    k.on('close', () => done(RULE.test(out)));
    k.stdin.end(JSON.stringify({ ...s.base, prompt_id: 'p', tool_name: 'Bash', tool_input: LOOK }));
  });
  assert.equal((await Promise.all([run(), run(), run(), run()])).filter(Boolean).length, 1);
});
