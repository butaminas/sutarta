// Rules about the plugin's own code, checked by reading it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { PLUGIN, PLUGIN_PARTS, CORE, CODE, tmpdir } from '../helpers.mjs';
import { git } from '../../core/git.js';

function files(dir) {
  if (fs.statSync(dir).isFile()) return [dir];
  return fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
}
const code = () => CODE.flatMap(files).filter((f) => /\.(c?js|mjs)$/.test(f));

// The two ways out. Bytes reach the disk through store.js (put) or a git commit from
// transports/git.js; text leaves through out.js. These tests keep it that way.
const rel = (f) => path.relative(PLUGIN, f).split(path.sep).join('/');
// Comment lines out (only whole lines: a glob in a string holds "/*").
const bare = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(?:\/\/|\/\*|\*)/.test(l)).join('\n');
const sources = () => [...code(), path.join(PLUGIN, 'scripts', 'sutarta')].filter((f) => /\.(c?js|mjs)$/.test(f)).map((f) => ({ name: rel(f), text: bare(f) }));
const only = (re, allowed, what) => {
  for (const { name, text } of sources()) {
    const m = text.match(re);
    if (!allowed.includes(name)) assert.ok(!m, `${name} ${what}: "${m && m[0]}"`);
  }
};
// A function's source: from its first line to the closing brace at the margin.
const body = (text, head) => { const at = text.indexOf(head); assert.ok(at >= 0, `no ${head}`); return text.slice(at, text.indexOf('\n}\n', at) + 2); };

test('only store.js writes to disk', () => {
  only(/\bfs\s*\.\s*(?:write|writeSync|writev|writevSync|writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|rename|renameSync|mkdir|mkdirSync|mkdtemp|mkdtempSync|rm|rmSync|rmdir|rmdirSync|unlink|unlinkSync|copyFile|copyFileSync|cp|cpSync|symlink|symlinkSync|link|linkSync|truncate|truncateSync|ftruncate|ftruncateSync|chmod|chmodSync|utimes|utimesSync|promises)\b/,
    ['core/store.js'], 'writes to disk; route it through store.js');
  // A file is opened for reading only.
  only(/\bfs\s*\.\s*open(?:Sync)?\((?![^,()]+,\s*'r'\))/, ['core/store.js'], 'opens a file for more than reading');
  // fs has one name everywhere, so that the checks above see every use of it.
  for (const { name, text } of sources()) {
    for (const l of text.split('\n').filter((l) => /['"](?:node:)?fs(?:\/promises)?['"]/.test(l) && /\bimport\b|\brequire\b/.test(l))) assert.equal(l.trim(), "import fs from 'node:fs';", `${name} reaches fs another way`);
    assert.ok(!/=\s*fs\s*[;,\n]|\bfs\s*\[/.test(text), `${name} renames fs`);
  }
});

test('in store.js, new bytes go through put(), which checks them for known values', () => {
  const store = sources().find((s) => s.name === 'core/store.js').text;
  const put = body(store, 'function put(');
  assert.match(put, /holds\(/);
  assert.match(put, /incomplete\(\)/);
  assert.ok(put.indexOf('holds(') < put.indexOf('fs.writeFileSync') && put.indexOf('holds(') < put.indexOf('fs.appendFileSync'), 'checked before written');
  assert.doesNotMatch(store.replace(put, ''), /\bfs\s*\.\s*(?:write|writeSync|writev|writevSync|writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|open|openSync)\b/);
});

test('only out.js and the git modules start programs, and only the transport commits or pushes', () => {
  only(/child_process/, ['core/out.js', 'core/git.js', 'core/transports/git.js'], 'starts programs; go through out.js or a git module');
  for (const name of ['core/git.js', 'core/transports/git.js']) {
    const { text } = sources().find((s) => s.name === name);
    for (const m of text.matchAll(/\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\(\s*([^,)]*)/g)) assert.equal(m[1], "'git'", `${name} starts something other than git`);
  }
  only(/(?:\bgit|\brun)\([^\n]*\[\s*'(?:commit|push)'/, ['core/transports/git.js'], 'commits or pushes');
  const transport = sources().find((s) => s.name === 'core/transports/git.js').text;
  assert.equal(transport.match(/\[\s*'push'/g)?.length, 1, 'one push');
  const push = body(transport, 'export function push(');
  assert.ok(push.indexOf('outgoing(dir)') >= 0 && push.indexOf('outgoing(dir)') < push.indexOf("['push'"), 'every outgoing object is read before the push');
  assert.throws(() => git(PLUGIN, ['commit', '-m', 'x']), /transports\/git\.js/);
  assert.throws(() => git(PLUGIN, ['-c', 'a=b', 'push']), /transports\/git\.js/);
});

test('the shell scripts write one thing: the day they last said Node is missing', () => {
  for (const f of ['adapters/claude-code/run.sh', 'scripts/sutarta']) {
    const writes = fs.readFileSync(path.join(PLUGIN, f), 'utf8').split('\n').filter((l) => !/^\s*#/.test(l) && /(?:^|[;&|]\s*)\s*(?:mkdir|cp|mv|rm|tee|touch|ln|git)\s|>>?\s*"?\$/.test(l));
    assert.deepEqual(writes.map((l) => l.trim()), f.endsWith('run.sh') ? [`[ -n "$data" ] && mkdir -p "$data" && printf '%s\\n' "$day" > "$data/no-node-notice"`] : [], f);
  }
});

test('only out.js sends text out, and nothing opens a connection', () => {
  only(/process\s*\.\s*(?:stdout|stderr)\s*\.\s*write|\bconsole\s*\./, ['core/out.js'], 'prints; use say, warn or sayJson');
  only(/\bfetch\s*\(|['"]node:(?:http|https|http2|net|dgram|tls)['"]/, [], 'opens a connection');
  // What is left as it is: the call's own input, handed back to the host.
  for (const { name, text } of sources()) for (const m of text.matchAll(/echo:\s*\[([^\]]*)\]/g)) assert.deepEqual([name, m[1]], ['adapters/claude-code/hook.js', "'updatedInput'"]);
});

test('everything out.js sends is redacted, to the screen, a hook, a judge or the host', () => {
  const root = tmpdir();
  const secret = 'bluefish43horse';
  fs.writeFileSync(path.join(root, '.env'), `DB_PASSWORD=${secret}\n`);
  const script = `
    import { watch } from ${JSON.stringify(pathToFileURL(path.join(CORE, 'secretset.js')).href)};
    import { say, warn, sayJson, askModel, runHost } from ${JSON.stringify(pathToFileURL(path.join(CORE, 'out.js')).href)};
    watch(null, ${JSON.stringify(root)});
    const text = 'the password is ${secret}';
    say(text); warn(text); sayJson({ a: [{ b: text }] });
    const judged = askModel(process.execPath, ['-e', 'process.stdin.pipe(process.stdout)'], text, { encoding: 'utf8' });
    const saved = runHost(process.execPath, ['-e', ''], text, { encoding: 'utf8' });
    process.exitCode = judged.stdout.startsWith('the password is') && !judged.stdout.includes('${secret}') && saved.refused ? 0 : 1;
  `;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /the password is/);
  assert.doesNotMatch(r.stdout + r.stderr, new RegExp(secret));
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
    const text = fs.readFileSync(f, 'utf8');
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
