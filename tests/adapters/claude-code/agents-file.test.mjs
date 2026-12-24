// CLAUDE.md and AGENTS.md in one project: where a project rule goes, which file an earlier version is replaced in, and
// what each of Claude Code and Codex is given of the lines it doesn't load by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cliData } from '../../helpers.mjs';
import { files } from '../../../adapters/claude-code/files.js';
import { files as codexFiles } from '../../../adapters/codex/files.js';
import claude from './driver.mjs';
import codex from '../codex/driver.mjs';
import { project, write } from './flow.mjs';

const LINE = (text) => `- ${text} — Ana, 2026-12-04: none given\n`;
/** A project with only these files as instructions. */
function having(texts) {
  const root = project();
  fs.rmSync(path.join(root, 'CLAUDE.md'));
  for (const [f, text] of Object.entries(texts)) write(root, f, text);
  return root;
}
const place = (s, text) => { const r = s.agentRuns(['place', '--kind', 'convention', '--text', text, '--who', 'Ana', '--why', 'none', '--where', 'all']); assert.equal(r.status, 0, r.stderr); return r.stdout; };

test('a project rule goes to AGENTS.md when Claude Code reads it there', () => {
  for (const [texts, want] of [
    [{ 'CLAUDE.md': '@AGENTS.md\n', 'AGENTS.md': '# A\n' }, 'AGENTS.md'],
    [{ 'CLAUDE.md': '# x\nSee @./docs/a.md for more\n', 'docs/a.md': '@../AGENTS.md\n', 'AGENTS.md': '# A\n' }, 'AGENTS.md'],
    [{ '.claude/CLAUDE.md': '@../AGENTS.md\n', 'AGENTS.md': '# A\n' }, 'AGENTS.md'],
    [{ 'AGENTS.md': '# A\n' }, 'AGENTS.md'],
    [{ 'AGENTS.md': '# A\n', 'CLAUDE.local.md': '# mine\n' }, 'CLAUDE.md'],
    [{ 'CLAUDE.md': '# x\n', 'AGENTS.md': '# A\n' }, 'CLAUDE.md'],
    [{ 'CLAUDE.md': 'Write `@AGENTS.md` to import it\n```\n@AGENTS.md\n```\nmail me@AGENTS.md\n', 'AGENTS.md': '# A\n' }, 'CLAUDE.md'],
    [{ 'CLAUDE.md': '@AGENTS.md\n' }, 'CLAUDE.md'],
    [{}, 'CLAUDE.md'],
  ]) assert.equal(files.main(having(texts)), want, JSON.stringify(texts));
  const linked = having({ 'AGENTS.md': '# A\n' });
  fs.symlinkSync('AGENTS.md', path.join(linked, 'CLAUDE.md'));
  assert.equal(files.main(linked), 'AGENTS.md');
});

test('an earlier version is replaced in the file it stands in', () => {
  const root = having({ 'CLAUDE.md': `@AGENTS.md\n${LINE('Dates are shown as day, month, year')}`, 'AGENTS.md': '# A\n' });
  const s = claude.session(root);
  const out = place(s, 'Dates are shown as year, month, day');
  assert.match(out, /^Target: CLAUDE\.md[\s\S]*Line 2 is an earlier version of this rule\. Replace it/);
  assert.match(place(s, 'Buttons have rounded corners'), /^Target: AGENTS\.md/);
});

test('which files the other one reads and this one does not', () => {
  const all = { 'CLAUDE.md': '# x\n', 'AGENTS.md': '# A\n', 'ui/CLAUDE.md': '# u\n', 'api/AGENTS.md': '# a\n', '.claude/rules/db.md': '---\npaths:\n  - "db/**"\n---\nx\n', 'CLAUDE.local.md': '# mine\n' };
  const root = having(all);
  assert.deepEqual(files.unloaded(root).map((f) => f.file).sort(), ['AGENTS.md', 'api/AGENTS.md']);
  assert.deepEqual(codexFiles.unloaded(root), [{ file: '.claude/rules/db.md', paths: ['db/**'] }, { file: 'CLAUDE.md', paths: [] }, { file: 'ui/CLAUDE.md', paths: ['ui/**'] }]);
  const joined = having({ 'CLAUDE.md': '@AGENTS.md\n', 'AGENTS.md': '# A\n' });
  assert.deepEqual(files.unloaded(joined), []);
});

test('used with both, each is given the recorded lines it does not load, and Claude offers once to connect the files', () => {
  const root = having({ 'CLAUDE.md': `# x\nA line without an ending\n${LINE('Dates are shown as day, month, year')}`, 'AGENTS.md': `# A\n${LINE('Buttons have rounded corners')}`, '.claude/rules/db.md': `---\npaths:\n  - "db/**"\n---\n${LINE('Migrations run by hand')}` });
  const env = { CLAUDE_CODE_SESSION_ATTENDED: '1' }, a = claude.session(root, { data: cliData(), env });
  assert.doesNotMatch(a.first.context, /rounded corners|AGENTS\.md/, 'alone: nothing of it');
  const b = codex.session(root, { data: cliData() });
  assert.match(b.first.context, /CLAUDE\.md:3: Dates are shown as day, month, year/);
  assert.match(b.first.context, /\.claude\/rules\/db\.md:\d+ \(for db\/\*\*\): Migrations run by hand/);
  assert.doesNotMatch(b.first.context, /without an ending|offer the person/);
  const again = a.starts('startup').context;
  assert.match(again, /AGENTS\.md:2: Buttons have rounded corners/);
  assert.match(again, /offer the person[\s\S]*@AGENTS\.md[\s\S]*Change nothing before their yes/);
  assert.doesNotMatch(a.starts('startup').context, /offer the person/);
  // A change said to Codex is made where the line stands: Claude Code reads it there.
  assert.match(place(b, 'Dates are shown as year, month, day'), /^Target: CLAUDE\.md[\s\S]*Line 3 is an earlier version/);
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8').split('\n')[0], '# x', 'nobody changed the file');
});

test('connected files: nothing is handed over twice, and nothing is offered', () => {
  const root = having({ 'CLAUDE.md': '@AGENTS.md\n', 'AGENTS.md': `# A\n${LINE('Buttons have rounded corners')}` });
  const a = claude.session(root, { data: cliData() }), b = codex.session(root, { data: cliData() });
  for (const said of [a.starts('startup'), b.first]) assert.doesNotMatch(said.context, /rounded corners|offer the person/);
});
