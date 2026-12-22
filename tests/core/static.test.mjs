// Rules about the plugin's own code, checked by reading it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN, PLUGIN_PARTS, CORE, CODE } from '../helpers.mjs';

function files(dir) {
  if (fs.statSync(dir).isFile()) return [dir];
  return fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
}
const code = () => CODE.flatMap(files).filter((f) => /\.(c?js|mjs)$/.test(f));

test('only store.js (and node-path.cjs) write to disk', () => {
  const writers = /\b(writeFileSync|appendFileSync|renameSync|mkdirSync|rmSync|unlinkSync|copyFileSync|createWriteStream|writeFile|appendFile|rm|unlink)\s*\(/;
  for (const f of code()) {
    if (/(store\.js|node-path\.cjs)$/.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
    assert.ok(!writers.test(text), `${path.relative(PLUGIN, f)} writes to disk; route it through store.js`);
  }
});

// Names that exist only in the test fixture: the plugin must learn them, not ship with them.
const FIXTURE_ONLY = /Rasa|P[eē]teris|Ilze|footer-redesign|StatusFooter|API_REVISION|lint:sql|PULSE_ENV|apiAuth|recieve|db:fresh|\bpulse\b/i;
// Words the scope scenarios look for in unrelated sessions: hook text must never carry them.
const LEAK_WORDS = /release notes|deploy script|annotated tag|API revision|mobile sync/i;

test('the plugin ships no fixture names and no scope-leak words', () => {
  for (const f of PLUGIN_PARTS.flatMap((part) => files(path.join(PLUGIN, part)))) {
    const text = fs.readFileSync(f, 'utf8');
    const fx = text.match(FIXTURE_ONLY);
    assert.ok(!fx, `${path.relative(PLUGIN, f)} names something from the test fixture: ${fx && fx[0]}`);
    const lw = text.match(LEAK_WORDS);
    assert.ok(!lw, `${path.relative(PLUGIN, f)} holds a scope-leak word: ${lw && lw[0]}`);
  }
});

test('the plugin uses only node: built-ins (no npm packages)', () => {
  for (const f of code()) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*)['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      assert.ok(spec.startsWith('node:') || spec.startsWith('./') || spec.startsWith('../') || ['fs', 'path'].includes(spec), `${path.relative(PLUGIN, f)} imports ${spec}`);
    }
  }
});

test('no APIs that warn or are missing on Node 22.0', () => {
  const banned = /\bfs\.(glob|globSync)\b|\bpath\.matchesGlob\b|node:sqlite|\bimport\.meta\.(dirname|filename)\b|process\.getBuiltinModule/;
  for (const f of code()) {
    const text = fs.readFileSync(f, 'utf8');
    assert.ok(!banned.test(text), `${path.basename(f)} uses ${text.match(banned)?.[0]}`);
  }
});

// core/ is host-agnostic: everything about Claude Code lives in adapters/claude-code/ and reaches core
// through the host object (core/host.js). Comments count too: they are where a host's names creep in.
const HOST_NAMES = [
  [/claude/i, 'a Claude name'],
  [/['"`](?:Edit|Write|Read|Bash|MultiEdit|NotebookEdit)['"`]/, 'a tool name'],
  [/\b(?:MultiEdit|NotebookEdit)\b|\b(?:Edit|Write|Read|Bash) tool\b|\bone Edit\b|\bwith Write\b/, 'a tool name'],
  [/\b(?:PreToolUse|PostToolUse|PostToolUseFailure|UserPromptSubmit|SessionStart)\b|\bStop hook\b|hookSpecificOutput|permissionDecision|systemMessage/, 'a hook event or hook output'],
  [/\/plugin\b/, 'the /plugin menu'],
];

test('core names no host: no Claude names, tool names, hook events or plugin menu', () => {
  for (const f of files(CORE)) {
    let text = fs.readFileSync(f, 'utf8');
    // A web address among the page links people save (GitHub's, Notion's), not the host: the filter runs without one too.
    if (path.basename(f) === 'links.js') text = text.replaceAll('https://claude\\\\.ai/', '');
    for (const [re, what] of HOST_NAMES) {
      const m = text.match(re);
      assert.ok(!m, `${path.relative(PLUGIN, f)} names ${what}: "${m && m[0]}" (move it to adapters/ or the host object)`);
    }
  }
});

test('core imports nothing from adapters/', () => {
  for (const f of files(CORE)) {
    const text = fs.readFileSync(f, 'utf8');
    assert.ok(!/(?:from\s+|import\s*\(\s*)['"][^'"]*adapters\//.test(text), `${path.relative(PLUGIN, f)} imports an adapter`);
  }
});
