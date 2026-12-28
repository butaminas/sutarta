// What only the Codex adapter does: patches, exit codes from Codex's own record, running sutarta for the agent,
// AGENTS.md, and who counts as the person. What every CLI must do is in tests/contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, PRELOADED, tmpdir } from '../../helpers.mjs';
import { edit, get, git, idIn, ok, project, put, shell, write } from '../../contract/drivers.mjs';
import { changesOf } from '../../../adapters/codex/patch.js';
import { exitCode, headless, heardWords } from '../../../adapters/codex/transcript.js';
import { asWritten } from '../../../adapters/codex/command.js';
import codex from './driver.mjs';

const start = (opts, root = project('AGENTS.md')) => { const s = codex.session(root, opts); return { ...s, sutarta: (...args) => s.agentRuns(args) }; };
const patch = (...body) => ['*** Begin Patch', ...body, '*** End Patch'].join('\n');
const raw = (s, command, more = {}) => s.hook('PreToolUse', { tool_name: 'apply_patch', tool_input: { command }, tool_use_id: 'exec-1', ...more })?.hookSpecificOutput || {};
const block = ['remember', '--kind', 'block', '--text', 'Never change the lockfile', '--who', 'Ana', '--why', 'none', '--paths', 'package-lock.json', '--run', 'npm run reset', '--start', 'strict'];

// --- patches ---------------------------------------------------------------------------------------------------

test('a patch gives each file its text before and after: add, change, delete, move, and a file changed twice', () => {
  const dir = tmpdir();
  put(dir, 'a.txt', 'one\n  two\nthree\nfour\n'); put(dir, 'b.txt', 'x\ny\n'); put(dir, 'c.txt', 'keep\nold\n');
  const all = changesOf(patch('*** Add File: new/n.txt', '+hi', '+there', '*** Update File: a.txt', '@@ one', '-two', '+TWO', ' three', '@@', '-four', '+4', '*** Delete File: b.txt',
    '*** Update File: c.txt', '*** Move to: d.txt', '@@', ' keep', '-old', '+new', '*** Update File: a.txt', '@@', ' 4', '+5', '*** End of File'), dir);
  assert.deepEqual(all.map(({ file, edit: e, text }) => [path.relative(dir, file), e.before, e.after, text]), [
    ['new/n.txt', '', 'hi\nthere\n', 'hi\nthere'],
    ['a.txt', 'one\n  two\nthree\nfour\n', 'one\nTWO\nthree\n4\n', 'TWO\n4'],
    ['b.txt', 'x\ny\n', '', ''],
    ['c.txt', 'keep\nold\n', '', ''],
    ['d.txt', '', 'keep\nnew\n', 'new'],
    ['a.txt', 'one\nTWO\nthree\n4\n', 'one\nTWO\nthree\n4\n5\n', '5'],
  ]);
  assert.equal(get(dir, 'a.txt'), 'one\n  two\nthree\nfour\n', 'nothing is written');
});

test('lines that differ in dashes, quotes or spaces are found as Codex finds them; one that fits nowhere has no text', () => {
  const dir = tmpdir();
  put(dir, 'a.txt', 'It\u2019s 1\u20132  \nend');
  assert.equal(changesOf(patch('*** Update File: a.txt', '@@', "-It's 1-2", '+It is'), dir)[0].edit.after, 'It is\nend\n');
  assert.deepEqual(changesOf(patch('*** Update File: a.txt', '@@', '-nowhere', '+x'), dir), [{ file: path.join(dir, 'a.txt'), edit: null, text: 'x' }]);
});

test('one file of a patch that may not change stops the whole patch, under every name for it', () => {
  const s = start(); s.says('go on');
  put(s.root, 'package-lock.json', '{}\n');
  ok(s.sutarta(...block));
  const other = ['*** Add File: notes.txt', '+x'];
  for (const p of [['*** Update File: package-lock.json', '@@', '-{}', '+{ }'], ['*** Delete File: package-lock.json'], ['*** Update File: package-lock.json', '*** Move to: old.json', '@@', '-{}', '+{ }'], [`*** Update File: ${s.root}/ui/../package-lock.json`, '@@', '-nowhere', '+x']]) {
    const said = raw(s, patch(...other, ...p));
    assert.equal(said.permissionDecision, 'deny', p[0]);
    assert.match(said.permissionDecisionReason, /Never change the lockfile.*Nothing in this patch was changed \(it stopped at package-lock\.json\)/s);
  }
  assert.equal(raw(s, patch(...other)).permissionDecision, undefined);
});

test('a patch that can\'t be read is refused, not let through; one for another machine is not looked at', () => {
  const s = start();
  for (const p of ['*** Update File: a', patch('*** Rename File: a'), patch(' *** Delete File: a'), patch('*** Environment ID: x', '*** Delete File: a')]) assert.match(raw(s, p).permissionDecisionReason || '', /can't be read/, p);
  assert.deepEqual(raw(s, 'x', { tool_target_is_remote: true }), {});
});

test('a call that could not be checked does not run; other events let the session go on', () => {
  const run = (event) => spawnSync('sh', [path.join(PLUGIN, 'adapters/codex/run.sh'), event], { input: 'not json', encoding: 'utf8', env: { ...process.env, PLUGIN_DATA: tmpdir() } });
  assert.match(JSON.parse(run('PreToolUse').stdout).hookSpecificOutput.permissionDecisionReason, /could not be checked.*\/hooks/);
  const r = run('Stop');
  assert.deepEqual([r.status, r.stdout], [0, '']);
});

// --- how a command ended ---------------------------------------------------------------------------------------

test('the exit code comes from what Codex wrote down, also just after the hook began; without it nothing is concluded', async () => {
  const f = path.join(tmpdir(), 'rollout.jsonl');
  // A line as Codex 0.179.0 wrote it, with made-up ids and paths.
  const line = (id, code) => JSON.stringify({ timestamp: '2026-12-24T06:35:14.199Z', type: 'event_msg', payload: { type: 'item_completed', thread_id: 't', turn_id: 'u', item: { type: 'CommandExecution', id, process_id: '98952', command: ['/bin/zsh', '-lc', "sh -c 'sleep 2; exit 3'"], cwd: 'file:///work/app', parsed_cmd: [], source: 'unified_exec_startup', status: code ? 'failed' : 'completed', aggregated_output: '"id":"exec-c" "exit_code":0', exit_code: code } } }) + '\n';
  fs.writeFileSync(f, line('exec-a', 0) + line('exec-b', 3) + '{"cut off');
  assert.deepEqual([exitCode(f, 'exec-a'), exitCode(f, 'exec-b'), exitCode(null, 'exec-a'), exitCode(f + 'x', 'exec-a')], [0, 3, null, null]);
  assert.equal(exitCode(f, 'exec-c'), null, 'an id that only stands in some output');
  const late = spawnSync('sh', ['-c', `(sleep 0.2; printf '\\n%s' "$LINE" >> "$F") & exec "$NODE" --input-type=module -e "import { exitCode } from '${path.join(PLUGIN, 'adapters/codex/transcript.js')}'; console.log(exitCode(process.env.F, 'exec-d'))"`], { env: { ...process.env, F: f, NODE: process.execPath, LINE: line('exec-d', 5) }, encoding: 'utf8' });
  assert.equal(late.stdout.trim(), '5', late.stderr);
});

test('not known how the tests ended: the commit still waits for them', () => {
  const s = start(); s.says('go on');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Test first', '--who', 'Ana', '--why', 'none', '--before', 'git commit', '--run', 'npm test'));
  s.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'npm test' }, tool_response: 'ok', tool_use_id: 'exec-nowhere' });
  assert.match(s.tries(shell('git commit -m x')).refused, /Test first/);
  s.did(shell('npm test'), 'ok');
  assert.equal(s.tries(shell('git commit -m x')).refused, '');
});

test('a session of codex exec has nobody in it; the words of the messages are read for reasons only', () => {
  const f = path.join(tmpdir(), 'r.jsonl'), meta = (source) => fs.writeFileSync(f, JSON.stringify({ type: 'session_meta', payload: { source, base_instructions: { text: 'x'.repeat(60000) } } }) + '\n');
  meta('exec'); assert.equal(headless(f), true);
  meta('cli'); assert.equal(headless(f), false);
  assert.equal(heardWords(f), null);
  const s = start({ writes: true });
  s.says('Never touch the lockfile: the mirror is frozen.');
  assert.match(s.sutarta('place', '--kind', 'convention', '--text', 'Pin versions', '--who', 'Ana', '--why', 'auditors demanded it', '--where', 'all').stderr, /is this why the rule exists, as the person gave it/);
  ok(s.sutarta('place', '--kind', 'convention', '--text', 'Pin versions', '--who', 'Ana', '--why', 'the mirror is frozen', '--where', 'all'));
});

// --- the sutarta command -----------------------------------------------------------------------------------------

test('a sutarta command that stands alone is run by the hook, with its answer and exit code; it never runs twice', () => {
  const s = start(); s.says('go on');
  const line = "sutarta remember --kind hold --text 'Leave '\\''docs'\\'' alone; $(touch pwned)' --who Ana --why none --until 'the audit' --ends none --paths 'docs/**'";
  assert.equal(s.before(shell(line.replace('$(touch pwned)', 'please'))).refused, '');
  const { updatedInput: { command }, permissionDecision } = s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'sutarta list' }, tool_use_id: 'exec-1' }).hookSpecificOutput;
  assert.equal(permissionDecision, 'allow');
  assert.equal(asWritten(command), 'sutarta list', 'the engine then sees the call as it was written');
  // It prints what was kept, with nothing of the session in its environment, so it needs no access to the data folder.
  const r = spawnSync('sh', ['-c', command], { cwd: tmpdir(), encoding: 'utf8', env: { ...PRELOADED, PATH: process.env.PATH } });
  assert.match(ok(r).stdout, /Leave 'docs' alone; please/);
  assert.equal(r.stdout.match(/Leave 'docs' alone/g).length, 1);
  const bad = s.sutarta('remember', '--kind', 'hold');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /sutarta remember/);
  assert.ok(!fs.existsSync(path.join(s.root, 'pwned')));
});

test('called by its full path, it is the same command: it saves outside the sandbox, and ending a rule still needs the person', () => {
  const s = start(); s.says('Leave docs alone until the audit');
  const file = path.join(PLUGIN, 'scripts/sutarta');
  for (const [i, head] of [`sh ${file}`, file, `sh '${file}'`, `sh "${file}"`].entries()) {
    put(s.root, `part${i}/a.js`, 'a\n');
    const line = `${head} remember --kind hold --text 'Leave part ${i} alone' --who Ana --why none --until 'the audit' --ends none --paths 'part${i}/**'`;
    const { updatedInput: { command } } = s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: line }, tool_use_id: `exec-${i}` }).hookSpecificOutput;
    assert.equal(asWritten(command), line);
    const id = idIn(ok(spawnSync('sh', ['-c', command], { cwd: tmpdir(), encoding: 'utf8', env: { ...PRELOADED, PATH: process.env.PATH } })));
    assert.match(ok(s.sutarta('list')).stdout, new RegExp(`Leave part ${i} alone`));
    assert.match(s.tries(shell(`${head} end ${id} --why done`)).refused, /can't be asked here/);
  }
});

const alone = (text, more = '') => `sutarta remember --kind hold --text ${text} --who Ana --why none --until 'the audit' --ends none --paths 'docs/**'${more}`;
test('a rule with a backtick or a $ in single quotes is saved by the hook, letter for letter', () => {
  for (const [text, kept] of [
    ["'Use `member`, not user'", 'Use `member`, not user'], ["'Prices start with $ and `$(touch pwned)`'", 'Prices start with $ and `$(touch pwned)`'], ["'Don'\\''t write `$HOME`'", "Don't write `$HOME`"], ["'`a`'\\''`b` \\ $'", "`a`'`b` \\ $"], ["'Say \"`x`; $y\"'", 'Say "`x`; $y"'],
  ]) {
    const s = start(); s.says('go on');
    const { updatedInput: { command } } = s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: alone(text) }, tool_use_id: 'exec-1' }).hookSpecificOutput;
    assert.doesNotMatch(command, /export SUTARTA_HOST/, text);
    assert.equal(asWritten(command), alone(text));
    const r = ok(spawnSync('sh', ['-c', command], { cwd: s.root, encoding: 'utf8', env: { ...PRELOADED, PATH: process.env.PATH } }));
    assert.match(r.stdout, /Recorded hold/, text);
    assert.ok(ok(s.sutarta('list')).stdout.includes(kept), text);
    assert.ok(!fs.existsSync(path.join(s.root, 'pwned')));
  }
});

test('nothing else leaves the sandbox: what a shell would work out, and any other command on the line', () => {
  const s = start(); s.says('go on');
  for (const line of [
    alone('"Use `touch pwned`"'), alone('"Use $(touch pwned)"'), alone('"Use $HOME"'), alone('"Use \\$HOME"'), alone('"Use \\`x\\`"'), alone('"It\'s `touch pwned`"'), alone("$'Use `x`'"), alone('$"Use x"'), alone("'Use '`touch pwned`"), alone("'Use '$HOME"), alone("'Use '\\$HOME"), alone("'Use '\\'`touch pwned`\\'"), alone("'a'$'b'"),
    alone("'Use `x`'", '; touch pwned'), alone("'Use `x`'", ' && touch pwned'), alone("'Use `x`'", ' | tee pwned'), alone("'Use `x`'", ' > pwned'), alone("'Use `x`'", ' &'), alone("'Use `x`'", '\ntouch pwned'), alone("'Use `x`\n$y'"), `${alone("'Use `x`'")}\n${alone("'Use `y`'")}`,
    `cd docs && ${alone("'Use `x`'")}`, `A=\`x\` ${alone("'Use `x`'")}`, `echo '\`' ; ${alone("'Use `x`'")}`, alone("'Use `x`"), alone("'Use `x`' '"), `(${alone("'Use `x`'")})`,
  ]) {
    const command = s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: line }, tool_use_id: 'exec-1' })?.hookSpecificOutput?.updatedInput?.command;
    if (command) assert.match(command, /\nexport SUTARTA_HOST=/, line); // only made findable: it stays in the sandbox
  }
  assert.doesNotMatch(ok(s.sutarta('list')).stdout, /Use/);
  assert.ok(!fs.existsSync(path.join(s.root, 'pwned')));
  // Ending a rule stays the person's, however its words are quoted.
  ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Use `x`', '--who', 'Ana', '--why', 'none', '--until', 'x', '--ends', 'none', '--paths', 'docs/**'));
  const id = /\d{8}-[0-9a-f]{8}/.exec(ok(s.sutarta('list')).stdout)[0];
  assert.match(s.tries(shell(`sutarta end ${id} --why '\`x\` is $done'`)).refused, /can't be asked here/);
});

test('saving from inside the sandbox fails with what to do, not with a fault of the storage', { skip: process.getuid?.() === 0 && 'root can write anywhere' }, () => {
  const s = start(); s.says('go on');
  fs.rmSync(s.data, { recursive: true }); fs.mkdirSync(s.data); fs.chmodSync(s.data, 0o500);
  try {
    const { stderr, status } = s.agentShell(`true && ${alone("'Use x'")}`);
    assert.equal(status, 1);
    assert.match(stderr, /^sutarta remember: nothing was saved, as this ran in Codex's sandbox\. .*Run the same sutarta command again as a call of its own, on one line, with each text in single quotes/);
    assert.doesNotMatch(stderr, /EPERM|EACCES|permission denied|Tell the person/);
    // Outside the sandbox it is a fault of the folder.
    assert.match(s.personRuns('remember', '--kind', 'hold', '--text', 'Use x', '--who', 'Ana', '--why', 'none', '--until', 'x', '--ends', 'none', '--paths', 'docs/**').stderr, /permission denied/);
  } finally { fs.chmodSync(s.data, 0o700); }
});

test("the hook's own run is outside the sandbox: a disk fault is one there, also when Codex was started from an agent's shell", { skip: process.getuid?.() === 0 && 'root can write anywhere' }, () => {
  for (const mark of ['again', 'theirs']) {
    const s = start({ env: { CODEX_TOOL_CALL_ID: 'call_outer', SUTARTA_SANDBOX: mark } }); s.says('go on');
    fs.rmSync(s.data, { recursive: true }); fs.mkdirSync(s.data); fs.chmodSync(s.data, 0o500);
    try {
      const { stderr, status } = s.agentShell(alone("'Use x'"));
      assert.equal(status, 1);
      assert.match(stderr, /permission denied.*Tell the person/);
      assert.doesNotMatch(stderr, /sandbox|again/);
    } finally { fs.chmodSync(s.data, 0o700); }
  }
});

test('a plain command that the hook leaves in the sandbox is given to the person, not to be run again', { skip: process.getuid?.() === 0 && 'root can write anywhere' }, () => {
  const root = project('AGENTS.md'), src = tmpdir(), bare = path.join(tmpdir(), 'rules.git');
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  put(src, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start'); git(src, 'clone', '-q', '--bare', src, bare);
  const s = start({}, root); s.says('go on');
  const lock = (how) => assert.equal(spawnSync('chmod', ['-R', how, s.data]).status, 0);
  const file = path.join(PLUGIN, 'scripts/sutarta');
  const theirs = (args, by = 'sutarta') => {
    const line = `${by} ${args}`;
    assert.equal(s.tries(shell(line)).refused, '', line);
    lock('a-w');
    try {
      const { stderr, status } = s.agentShell(line);
      assert.equal(status, 1, line + stderr);
      assert.match(stderr, /nothing was saved, as this ran in Codex's sandbox/, line);
      assert.doesNotMatch(stderr, /Run the same|EPERM|EACCES|permission denied/i, line);
      const run = stderr.trim().split('\n').at(-1);
      assert.match(stderr, /in their own terminal, in this folder:\n/, line);
      assert.ok(run.startsWith('SUTARTA_HOST=codex SUTARTA_DATA=') && run.endsWith(`/scripts/sutarta ${args}`), run);
      // In a longer line it is told to run on its own first, and then the same as above.
      assert.match(s.agentShell(`true && ${line}`).stderr, /Run the same sutarta command again as a call of its own/, line);
      lock('u+w');
      const env = { ...process.env }; delete env.CODEX_TOOL_CALL_ID;
      ok(spawnSync('sh', ['-c', run], { cwd: root, encoding: 'utf8', env }));
    } finally { lock('u+w'); }
  };
  ok(s.personRuns('shared', 'use', `file://${bare}`));
  theirs('shared connect'); // no copy of the space here yet
  theirs('shared connect');
  theirs('shared accept team');
  for (const by of [file, `sh ${file}`, `'${file}'`]) { theirs("shared connect --name 'x y'", by); theirs('shared accept team', by); }
});

test('when Codex only looks at a call, nothing is saved', () => {
  const s = start(); s.says('go on');
  const o = s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: "sutarta remember --kind hold --text 'Wait' --who Ana --why none --until x --ends none --paths 'docs/**'" }, tool_use_id: 'exec-1', review_only: true });
  assert.equal(o, null);
  assert.doesNotMatch(ok(s.sutarta('list')).stdout, /Wait/);
});

test('only a sutarta call is read back from a changed one: no other command passes for having run', () => {
  assert.equal(asWritten(": sutarta 'sutarta list'\nexit 0"), 'sutarta list');
  const fake = ": sutarta 'npm test'\nexit 0";
  assert.equal(asWritten(fake), fake);
});

test('the agent is never taken for the person: not in a script, not without the variable Codex sets', () => {
  const s = start(); s.says('End that hold.');
  const id = idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Wait', '--who', 'Ana', '--why', 'none', '--until', 'x', '--ends', 'none', '--paths', 'docs/**')));
  const theirs = s.tries(shell(`sutarta end ${id} --why done`)).refused.split('\n').at(-1);
  assert.match(theirs, /^SUTARTA_HOST=codex SUTARTA_DATA=\S+ sh \S+\/scripts\/sutarta end /);
  put(s.root, 'tidy.sh', `${theirs}\n`);
  assert.equal(s.tries(shell('sh tidy.sh')).refused, '', 'the line says nothing of it');
  const r = s.agentShell('sh tidy.sh');
  assert.equal(r.status, 4);
  assert.match(r.stderr, /needs the person's approval, and nothing was done/);
  for (const c of ['env -u CODEX_TOOL_CALL_ID sh tidy.sh', 'CODEX_TOOL_CALL_ID= sh tidy.sh', theirs]) assert.ok(s.tries(shell(c)).refused, c);
  assert.match(ok(s.sutarta('list')).stdout, /Wait/);
  const env = { ...process.env }; delete env.CODEX_TOOL_CALL_ID;
  ok(spawnSync('sh', ['-c', theirs], { cwd: s.root, encoding: 'utf8', env }));
  assert.doesNotMatch(ok(s.sutarta('list')).stdout, /Wait/);
});

// --- settings, and the shared space ------------------------------------------------------------------------------

test('a shared space: the agent gets the command, the person runs it once, and every later session has it', () => {
  const folder = tmpdir(), s = start(); s.says(`Share our rules in ${folder}`);
  const no = s.tries(shell(`sutarta shared use '${folder}'`)).refused;
  assert.match(no, /can't be asked here/);
  const env = { ...process.env };
  ok(spawnSync('sh', ['-c', no.split('\n').at(-1)], { cwd: s.root, encoding: 'utf8', env }));
  assert.equal(JSON.parse(get(s.data, 'settings.json')).shared_space, folder);
  const next = start({ data: s.data }, s.root);
  assert.equal(next.handed().SUTARTA_SHARED, folder);
  ok(next.sutarta('remember', '--kind', 'hold', '--text', 'Wait for all', '--who', 'Ana', '--why', 'none', '--until', 'x', '--ends', 'none', '--paths', 'docs/**'));
  assert.ok(fs.readdirSync(path.join(folder, 'memories')).length);
  // The agent can't write the setting itself.
  assert.ok(next.tries(write(path.join(s.data, 'settings.json'), '{}\n')).refused);
  assert.ok(next.tries(shell(`echo '{}' > '${s.data}/settings.json'`)).refused);
});

test('usage stats are turned on by the person, and kept', () => {
  const s = start(); s.says('Turn on sutarta usage stats');
  assert.match(s.sutarta('stats', 'on').stdout, /Not turned on from here: tell the person to run this in their own terminal:\nSUTARTA_HOST=codex .*scripts\/sutarta stats on$/m);
  ok(s.personRuns('stats', 'on'));
  s.says('go on');
  assert.match(ok(s.sutarta('stats')).stdout, /This project/);
});

// --- instruction files -------------------------------------------------------------------------------------------

test('AGENTS.md is kept up: a rule is placed there once and replaced later; an override is used where there is one', () => {
  const s = start(); s.says('go on');
  const place = (where, text) => ok(s.sutarta('place', '--kind', 'convention', '--text', text, '--who', 'Ana', '--why', 'none', '--where', where)).stdout;
  assert.match(place('all', 'Tests sit next to the code'), /AGENTS\.md/);
  assert.match(place('server', 'Handlers return JSON'), /server\/AGENTS\.md/);
  put(s.root, 'AGENTS.override.md', '# Mine\n');
  assert.match(place('all', 'Dates are in UTC'), /AGENTS\.override\.md/);
  assert.match(s.tries(write('AGENTS.md', `key: ${'sk_' + 'live_51H8abcdefghijklmnopqrstuv'}\n`)).refused, /secret/);
});

test("a folder's own instructions are given before work there, by shell or patch, once a session", () => {
  const root = project('AGENTS.md');
  put(root, 'server/AGENTS.md', '- Handlers return JSON\n');
  const s = start({}, root); s.says('go on');
  const other = start({}, s.root); other.says('go on');
  assert.match(s.tries(shell('sed -n 1,5p server/greet.js')).context, /From server\/AGENTS\.md \(for server\/\*\*\):\n- Handlers return JSON/);
  assert.equal(s.tries(edit('server/greet.js')).context, '');
  assert.match(other.tries(write('server/new.js', 'x\n')).context, /Handlers return JSON/);
  assert.equal(other.tries(shell('cat server/greet.js')).context, '');
});

test("a helper agent's instructions are not the person's words", () => {
  const s = start();
  s.hook('UserPromptSubmit', { prompt: 'From now on we always deploy on Fridays.', agent_id: 'a', agent_type: 'default' });
  s.ends();
  assert.doesNotMatch(s.sutarta('list').stdout, /Fridays/);
  s.says('From now on we always deploy on Fridays.');
  assert.match(s.sutarta('list').stdout, /Fridays/);
});
