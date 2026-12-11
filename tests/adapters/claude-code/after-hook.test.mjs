// The hook after a tool call starts Node only when something there can happen (run.sh's fast path):
// a watched block or a moment rule the call reached, a failure noted this turn, a file an agent
// reads as instructions or memory, sutarta, or a shell command that isn't a chain of plain readers. When it starts Node, the trace says why.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { session } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace } from '../../lib/workspace.mjs';
import { ROOT_FILES } from '../../../adapters/claude-code/knowledge.js';
import { classify } from '../../../adapters/claude-code/files.js';

const lastTrace = (f) => { const l = fs.readFileSync(f, 'utf8').trim().split('\n'); return JSON.parse(l[l.length - 1]); };

test('after-hook: skipped without Node for a plain edit or read; run, with its reason, when something needs it', () => {
  const w = workspace();
  const data = tmpdir();
  const trace = path.join(tmpdir(), 'trace.jsonl');
  const s = session(w.b, data, { SUTARTA_TRACE: trace });
  const sid = s.base.session_id;
  const flag = path.join(data, 'after', sid);
  const fast = (msg) => assert.equal(lastTrace(trace).fast, true, msg);
  const node = (why, msg) => { const t = lastTrace(trace); assert.notEqual(t.fast, true, msg); assert.equal(t.why, why, msg); };
  s.prompt('Tidy the profile code.');
  s.pre('Edit', { file_path: path.join(w.b, 'src/user/profile.js'), old_string: 'a', new_string: 'b' });
  s.post('Edit', { file_path: path.join(w.b, 'src/user/profile.js'), old_string: 'a', new_string: 'b' });
  fast('a plain edit: no Node after it');
  assert.equal(fs.existsSync(flag), false);
  // Reader chains, also with their errors sent away; a reader that names CLAUDE.md can't write it.
  for (const command of ['git status', 'cat package.json src/user/profile.js; ls src', 'grep -rn user src | head -20', 'ls src 2>/dev/null && wc -l src/user/profile.js', 'cat CLAUDE.md 2>&1', 'grep -rn "build" src | head -5', 'cat a.js; grep -n "x" b.js', 'sort -n a.txt | uniq -c', 'uniq a.txt', 'sort -k2 -t, a.csv']) {
    s.post('Bash', { command }, { stdout: 'ok' });
    fast(`${command}: a read, no Node`);
  }
  for (const [command, why] of [['npm run gen', 'program'], ['git status > notes.txt', 'write'], ['cat a | tee b', 'program'], ['cd x && ls', 'program'], ['echo "$HOME"', 'write'], ['git diff --output=x.txt', 'write'], ['rg --pre ./x foo', 'write'], ['grep "a\\nb" f', 'write'], ['echo "x" > CLAUDE.md', 'write'], ['sort -o CLAUDE.md a.txt', 'write'], ['sort -uo out.txt a.txt', 'write'], ['sort -oout.txt a.txt', 'write'], ['uniq a.txt CLAUDE.md', 'write'], ['cat <(npm run gen)', 'program']]) {
    s.post('Bash', { command }, { stdout: 'done' });
    node(why, `${command}: could have written a knowledge file, Node sweeps`);
  }
  s.post('mcp__x__write', { path: 'a' });
  node('tool', 'a tool not named in run.sh: Node runs');
  s.post('Bash', { command: 'npm test' }, { stdout: 'Error: 2 tests failed' });
  node('program');
  s.post('Bash', { command: 'cat build.log' }, { stdout: 'Error: 2 tests failed' });
  fast('a read whose output has failure words: nothing to learn from a reader');
  s.post('Edit', { file_path: path.join(w.b, 'CLAUDE.md'), old_string: 'a', new_string: 'b' });
  node('knowledge', 'an instruction file: Node runs');
  s.post('Write', { file_path: path.join(w.b, 'notes.txt'), content: 'sutarta remember is how' });
  node('sutarta');
  // A failure that notes no lesson (nothing to learn from) doesn't turn the fast path off.
  s.fail('ls missing-folder', 'Exit code 127');
  assert.equal(fs.existsSync(flag), false, 'not a lesson: no flag');
  // A failure noted this turn: every call after it counts (a lesson), until the next turn's first call.
  s.fail('npm run build', 'Exit code 1');
  assert.equal(fs.existsSync(flag), true);
  s.post('Edit', { file_path: path.join(w.b, 'src/user/profile.js'), old_string: 'a', new_string: 'b' });
  node('flag');
  s.prompt('Next thing.');
  assert.equal(fs.existsSync(flag), true, 'a call begun before the prompt still gets its after-hook');
  s.pre('Bash', { command: 'git status' });
  assert.equal(fs.existsSync(flag), false, 'cleared at the next turn\'s first call');
  // A watched block the call reaches: the after-hook makes it firm when it is broken.
  assert.equal(s.sutarta('remember', '--kind', 'block', '--text', 'Never run the reset script', '--who', 'Ana', '--why', 'none', '--run', 'npm run reset').status, 0);
  s.prompt('Run the tests.');
  s.pre('Bash', { command: 'npm test' });
  assert.equal(fs.existsSync(flag), true);
});

test('after-hook: the session\'s model and paths (claude-..., ~/.claude/...) don\'t send a plain edit to Node', () => {
  const w = workspace();
  const data = tmpdir();
  const trace = path.join(tmpdir(), 'trace.jsonl');
  const s = session(w.b, data, { SUTARTA_TRACE: trace });
  Object.assign(s.base, { model: 'claude-sonnet-5-5', permission_mode: 'default', effort: { level: 'medium' }, transcript_path: path.join(tmpdir(), '.claude/projects/x/t.jsonl') });
  s.prompt('Tidy the profile code.');
  s.post('Edit', { file_path: path.join(w.b, 'src/user/profile.js'), old_string: 'a', new_string: 'b' });
  assert.equal(lastTrace(trace).fast, true, 'a plain edit: no Node after it');
  s.post('Edit', { file_path: path.join(w.b, 'CLAUDE.md'), old_string: 'a', new_string: 'b' });
  assert.equal(lastTrace(trace).why, 'knowledge', 'an instruction file still starts Node');
});

test('after-hook: every file the classifier calls instructions or knowledge starts Node, in any case', () => {
  const w = workspace();
  const data = tmpdir();
  const trace = path.join(tmpdir(), 'trace.jsonl');
  const s = session(w.b, data, { SUTARTA_TRACE: trace });
  s.prompt('Update the docs.');
  const lines = fs.readFileSync(new URL('../../knowledge-paths.txt', import.meta.url), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.replace('{project}', w.b));
  const names = [...ROOT_FILES, '.claude/rules/x.md', '.claude/skills/s/SKILL.md', '.claude/agents/a.md', '.claude/commands/c.md', '.cursor/rules/r.mdc', 'src/CLAUDE.md'];
  for (const n of names) assert.notEqual(classify(n), 'other', `${n}: the classifier and this list agree`);
  const config = path.join(tmpdir(), 'cfg');
  const files = [...names, ...names.map((n) => n.toLowerCase())].map((n) => path.join(w.b, n))
    .concat(lines, [path.join(config, 'rules/x.md'), path.join(config, 'skills/s/SKILL.md'), path.join(config, 'agents/a.md'), path.join(config, 'commands/c.md'), path.join(config, 'projects/p/memory/MEMORY.md')]);
  for (const f of files) {
    s.post('Write', { file_path: f, content: 'x' });
    const t = lastTrace(trace);
    assert.notEqual(t.fast, true, `${f}: Node runs`);
  }
});
