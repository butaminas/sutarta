// Rules about the plugin's own code, checked by reading it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { PLUGIN, PLUGIN_PARTS, CORE, CODE, tmpdir } from '../helpers.mjs';
import { git } from '../../core/git.js';
import { violations } from '../lib/source.mjs';

function files(dir) {
  if (fs.statSync(dir).isFile()) return [dir];
  return fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
}
const code = () => CODE.flatMap(files).filter((f) => /\.(c?js|mjs)$/.test(f));

// The two ways out. Bytes reach the disk through store.js (put) or a git commit from
// transports/git.js; text leaves through out.js. These tests keep it that way.
const rel = (f) => path.relative(PLUGIN, f).split(path.sep).join('/');
const sources = () => Object.fromEntries(code().map((f) => [rel(f), fs.readFileSync(f, 'utf8')]));
const source = (name) => fs.readFileSync(path.join(PLUGIN, name), 'utf8');
// A function's source: from its first line to the closing brace at the margin.
const body = (text, head) => { const at = text.indexOf(head); assert.ok(at >= 0, `no ${head}`); return text.slice(at, text.indexOf('\n}\n', at) + 2); };

test('every import is followed: only store.js writes, only out.js and the git modules start programs, nothing connects', () => {
  assert.deepEqual(violations(sources()), []);
  // No file is read short: what is added at the end of each is seen.
  for (const [name, src] of Object.entries(sources())) assert.ok(violations({ [name]: `${src}\nglobalThis.x;` }).includes(`${name}: uses globalThis`), `${name} is not read to its end`);
});

test('the check sees indirect imports and other file APIs', () => {
  const fsImport = "import fs from 'node:fs';\n";
  const bad = {
    'fs/promises': "import { writeFile } from 'node:fs/promises';",
    'a dynamic import of fs': "const io = await import('node:fs'); io.writeFileSync('a', 'b');",
    'a re-export': "export * from 'node:fs';",
    'a named re-export': "export { spawn } from 'node:child_process';",
    'fs under another name': "import io from 'node:fs'; io.writeFileSync('a', 'b');",
    'a named fs import': "import { writeFileSync } from 'node:fs';",
    'fs taken apart': `${fsImport}const { writeSync } = fs;`,
    'fs handed on': `${fsImport}export const io = fs;`,
    'fs by key': `${fsImport}fs['writeFileSync']('a', 'b');`,
    'a descriptor write': `${fsImport}fs.writeSync(1, 'x');`,
    'open for writing': `${fsImport}fs.openSync(file, 'w');`,
    'a stream': `${fsImport}fs.createWriteStream(file);`,
    'the promises object': `${fsImport}await fs.promises.writeFile(file, 'x');`,
    'a write inside a template': `${fsImport}const s = \`\${fs.writeFileSync(file, 'x')}\`;`,
    'a write after a glob in a string': `${fsImport}const g = '**/*.env';\nfs.rmSync(g); // */`,
    'a helper outside the plugin': "import { put } from '../scripts/helper.js';",
    'a module by a name built at run time': 'await import(name);',
    'the compile cache': "const mod = require('node:module'); mod.enableCompileCache();",
    'a worker': "import { Worker } from 'node:worker_threads';",
    'a network module': "import http from 'node:http';",
    'fetch': "await fetch(url);",
    'a report file': 'process.report.writeReport();',
    'process by key': "process['binding']('fs');",
    'a print': 'process.stdout.write(text);',
    'console': 'console.log(text);',
    'eval': "eval('1');",
    'a program': "import { spawn } from 'node:child_process';",
  };
  for (const [what, src] of Object.entries(bad)) assert.notDeepEqual(violations({ 'core/x.js': src }), [], `not seen: ${what}`);
  // A module that may start programs may not hand the means on.
  assert.notDeepEqual(violations({ 'core/out.js': "import { spawn } from 'node:child_process';\nexport const run = spawn;" }), []);
  assert.notDeepEqual(violations({ 'core/store.js': `${fsImport}export const write = fs.writeFileSync;` }), []);
  assert.deepEqual(violations({ 'core/x.js': `${fsImport}// fs.writeFileSync in a comment\nconst s = "fs.rmSync(x)", r = /fs\\.write\\(/; fs.readFileSync(s); fs.openSync(s, 'r'); process.env.HOME;` }), []);
});

test('the compile cache is off: Node writes nothing on the plugin\'s behalf', () => {
  assert.doesNotMatch(source('core/entry.cjs'), /enableCompileCache|node:module/);
});

test('in store.js, new bytes go through put(), which checks them for known values', () => {
  const store = source('core/store.js');
  const put = body(store, 'function put(');
  assert.match(put, /holds\(/);
  assert.match(put, /incomplete\(\)/);
  assert.ok(put.indexOf('holds(') < put.indexOf('fs.writeFileSync') && put.indexOf('holds(') < put.indexOf('fs.appendFileSync'), 'checked before written');
  assert.doesNotMatch(store.replace(put, ''), /\bfs\s*\.\s*(?:write|writeSync|writev|writevSync|writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|open|openSync)\b/);
});

test('only the transport commits or pushes, and reads what it is about to send', () => {
  for (const [name, text] of Object.entries(sources())) {
    if (name === 'core/git.js' || name === 'core/transports/git.js') for (const m of text.matchAll(/\b(?:spawn|spawnSync|execFileSync)\(\s*([^,)]*)/g)) assert.equal(m[1], "'git'", `${name} starts something other than git`);
    if (name !== 'core/transports/git.js') assert.doesNotMatch(text, /(?:\bgit|\brun)\([^\n]*\[\s*'(?:commit|push)'/, `${name} commits or pushes`);
  }
  const transport = source('core/transports/git.js');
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

test('what out.js leaves as it is: the call\'s own input, handed back to the host', () => {
  for (const [name, text] of Object.entries(sources())) for (const m of text.matchAll(/echo:\s*\[([^\]]*)\]/g)) assert.deepEqual([name, m[1]], ['adapters/claude-code/hook.js', "'updatedInput'"]);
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
