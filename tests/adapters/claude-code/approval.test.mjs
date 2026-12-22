// The commands that remove or weaken a protection: Claude Code asks the person, and the command runs only
// with what came with that approval. Every other command runs as it did in 0.3.2.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, tmpdir } from '../../helpers.mjs';
import { project, session, commandOf, tokenOf, denied, reasonOf, aloneIn, ctxOf, write } from './flow.mjs';
import { SENSITIVE, sensitive, calls } from '../../../core/approval.js';

const ok = (r) => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
const idOf = (r) => ok(r).match(/\d{8}-[0-9a-f]{8}/)[0];
const HOLD = ['remember', '--kind', 'hold', '--text', 'Leave docs alone', '--who', 'Ana', '--why', 'none', '--until', 'Ana says so', '--paths', 'docs/**'];
const holdOn = (glob) => HOLD.map((x) => (x === 'docs/**' ? glob : x));
const BLOCK = ['remember', '--kind', 'block', '--text', 'Never run npm run db:fresh', '--who', 'Ana', '--why', 'none', '--run', 'npm run db:fresh', '--start', 'strict'];
const ask = (s, args) => s.pre('Bash', { command: commandOf(args) })?.hookSpecificOutput;
const active = (s, id) => ok(s.sutarta('list')).includes(id);

// A profile as Claude Code lays it out: the transcript, and the prompt history next to projects/.
function profile() {
  const dir = tmpdir();
  const root = project();
  const s = session(root, undefined, { CLAUDE_CONFIG_DIR: dir });
  const transcript = s.base.transcript_path, sid = s.base.session_id;
  fs.mkdirSync(path.dirname(transcript), { recursive: true });
  let at = Date.now() - 60000; // each line a second after the one before
  const line = (o) => fs.appendFileSync(transcript, JSON.stringify({ sessionId: sid, timestamp: new Date(at += 1000).toISOString(), ...o }) + '\n');
  const typed = (display, more = {}) => fs.appendFileSync(path.join(dir, 'history.jsonl'), JSON.stringify({ display, pastedContents: {}, timestamp: (at += 1000), project: root, sessionId: sid, ...more }) + '\n');
  return { s, root, line, typed, env: { SUTARTA_TRANSCRIPT: transcript } };
}

test('the list: these commands and no others', () => {
  const yes = [['end', 'x'], ['--why', 'y', 'end', 'x'], ['move', 'x', '--to', 'me'], ['move', 'x', '--to=me'], ['shared', 'remove', 'x'], ['hook', 'install'], ['hook', 'remove'], ['stats', 'off'], ['place', '--from', 'x', '--decline', 'no']];
  const no = [[], ['help'], ['end', '--help'], ['status'], ['list', '--all'], ['why', 'end'], ['check'], ['report'], ['stats'], ['stats', 'on'], ['hook'], ['hook', 'status'], ['move', 'x', '--to', 'shared'],
    ['shared'], ['shared', 'status'], ['shared', 'show'], ['shared', 'use', 'x'], ['shared', 'cover', 'h/o/*'], ['shared', 'about', 'x'], ['shared', 'connect'], ['shared', 'accept', 'x'], ['place', '--text', 'end'], ['place', '--from', 'x'], HOLD, BLOCK];
  for (const a of yes) assert.ok(sensitive(a), a.join(' '));
  for (const a of no) assert.ok(!sensitive(a), a.join(' '));
  assert.ok(SENSITIVE.every((x) => x.does && x.why), 'each says what it does and why it is here');
});

test('ending a rule: asked, run once with the approval, refused without it', () => {
  const s = session(project());
  s.prompt('Ana is done with the docs, end that hold.');
  const id = idOf(s.sutarta(...HOLD));
  const end = ['end', id, '--why', 'done with them'];
  const o = ask(s, end);
  assert.equal(o.permissionDecision, 'ask');
  assert.match(o.permissionDecisionReason, /ends a rule: hold "Leave docs alone" \(Ana, today/, 'the person sees which rule');
  const token = tokenOf(o);
  assert.equal(o.updatedInput.command, `SUTARTA_TOKEN=${token} ${commandOf(end)}`);

  for (const [why, args, more] of [['no approval', end, {}], ['made up', end, { SUTARTA_TOKEN: 'a'.repeat(token.length) }], ['another command', ['end', id, '--why', 'x'], { SUTARTA_TOKEN: token }]]) {
    const r = s.bare(args, more);
    assert.equal(r.status, 4, why);
    assert.match(r.stderr, /needs the person's approval/, why);
  }
  assert.ok(active(s, id));
  ok(s.bare(end, { SUTARTA_TOKEN: token }));
  assert.ok(!active(s, id));
  assert.equal(s.bare(end, { SUTARTA_TOKEN: token }).status, 4, 'once');
});

test('a reason with a dollar sign in single quotes is asked about like any other', () => {
  const s = session(project());
  s.prompt('x');
  const id = idOf(s.sutarta(...BLOCK));
  s.prompt('Remove the block on db:fresh, it costs under $50.');
  const end = ['end', id, '--why', 'under $50'];
  const o = ask(s, end);
  assert.equal(o.permissionDecision, 'ask');
  assert.match(ok(s.bare(end, { SUTARTA_TOKEN: tokenOf(o) })), /under \$50/);
});

test('two asked for at once: each approval is for its own command', () => {
  const s = session(project());
  s.prompt('End both.');
  const calls = [HOLD, holdOn('ui/**')].map((h) => ['end', idOf(s.sutarta(...h)), '--why', 'done']);
  const tokens = calls.map((c) => tokenOf(ask(s, c)));
  assert.equal(s.bare(calls[0], { SUTARTA_TOKEN: tokens[1] }).status, 4);
  calls.forEach((c, i) => ok(s.bare(c, { SUTARTA_TOKEN: tokens[i] })));
});

test('the other commands on the list ask too, and do nothing without the approval', () => {
  const root = project();
  const s = session(root);
  s.prompt('Hello.');
  const others = [
    [['hook', 'install'], /git hook/], [['hook', 'remove'], /git hook/], [['stats', 'off'], /counts/], [['shared', 'remove', 'x'], /shared space/],
    [['move', '20261201-aaaaaaaa', '--to', 'me'], /shared space/], [['place', '--from', '20261201-aaaaaaaa', '--decline', 'no'], /agreed for this repo/],
  ];
  for (const [args, says] of others) {
    const o = ask(s, args);
    assert.equal(o?.permissionDecision, 'ask', args.join(' '));
    assert.match(o.permissionDecisionReason, says);
    assert.equal(s.bare(args).status, 4, args.join(' '));
  }
  assert.ok(!fs.existsSync(path.join(root, '.git/hooks/pre-commit')));
  assert.match(ok(s.sutarta('hook', 'install')), /Installed/);
});

test('saving and reading: approved by the hook as before, no token, none needed', () => {
  const s = session(project());
  s.prompt('Leave docs alone until Ana says so.');
  for (const args of [HOLD, BLOCK, ['list'], ['status'], ['stats'], ['hook', 'status'], ['why', 'docs/a.md'], ['place', '--kind', 'convention', '--text', 'Dates are ISO', '--who', 'me', '--why', 'none', '--where', 'all']]) {
    assert.deepEqual(ask(s, args), { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: 'sutarta: recording command' }, args.join(' '));
    ok(s.bare(args));
  }
});

test('written so that the hook cannot vouch for it: refused, never run silently', () => {
  const root = project();
  const s = session(root);
  s.prompt('End it.');
  const id = idOf(s.sutarta(...HOLD));
  const bin = path.join(PLUGIN, 'scripts/sutarta');
  // Seen by the hook, but not on its own or not plain: told to run it plainly.
  for (const c of [`cd . && sutarta end ${id} --why x`, `sutarta end ${id} --why x | cat`, `env -i sutarta end ${id} --why x`, `env -u CLAUDECODE sutarta end ${id} --why x`, `bash -c 'sutarta end ${id} --why x'`,
    `SUTARTA_TOKEN=x sutarta end ${id} --why x`, `"sutarta" end ${id} --why x`, `sh ${bin} end ${id} --why x`, `node ${path.join(PLUGIN, 'core/entry.cjs')} cli end ${id} --why x`]) {
    const o = s.pre('Bash', { command: c });
    assert.ok(denied(o), c);
    assert.match(reasonOf(o), /on its own/, c);
    assert.equal(aloneIn(reasonOf(o)), `sutarta end ${id} --why x`, c);
  }
  // Not seen by the hook: the command itself refuses.
  fs.writeFileSync(path.join(root, 'tidy.sh'), `sutarta end ${id} --why x\n`);
  for (const c of [`x=sutarta; y=end; "$x" "$y" ${id} --why x`, 'sh tidy.sh']) {
    const r = spawnSync('sh', ['-c', c], { cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${path.dirname(bin)}:${process.env.PATH}`, SUTARTA_DATA: s.data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: s.base.session_id, CLAUDECODE: '1' } });
    assert.equal(r.status, 4, c + r.stderr);
    assert.equal(aloneIn(r.stderr), `sutarta end ${id} --why x`, c);
  }
  assert.ok(!denied(s.pre('Bash', { command: 'sh tidy.sh' })));
  assert.equal(s.bare(['end', id, '--why', 'x'], { SUTARTA_SESSION: '' }).status, 4, 'the session taken out of the environment');
  assert.ok(active(s, id));
  // Only words about it: nothing to ask.
  for (const c of ["git commit -m 'Document sutarta end'", 'grep -rn "sutarta" end', 'echo sutarta hook install']) assert.equal(s.pre('Bash', { command: c }), null, c);
});

test('the command to run alone is the one in the line: running it asks, and the approval ends that rule', () => {
  const s = session(project());
  s.prompt('End it.');
  for (const why of ["it's done; (really) > that", 'say "x" | y & z', 'a\\b *.js ~ {1,2}', '']) {
    const id = idOf(s.sutarta(...HOLD)), typed = commandOf(['end', id, '--why', why]);
    const alone = aloneIn(reasonOf(s.pre('Bash', { command: `npm test; ${typed} 2>&1 | tail -3` })));
    const o = s.pre('Bash', { command: alone }).hookSpecificOutput;
    assert.equal(o.permissionDecision, 'ask', alone);
    assert.deepEqual(calls(alone, s.base.cwd), [['end', id, '--why', why]]);
  }
  // Nothing to repeat for ever: written plainly, with no session to keep an approval in.
  const o = s.pre('Bash', { command: 'sutarta stats off', session_id: undefined });
  assert.ok(!/run only/.test(reasonOf(o)), reasonOf(o));
});

test('a longer line is split in its own order: what stands before the command comes first, and it runs only if the line would get to it', () => {
  const s = session(project());
  s.prompt('End it.');
  const id = idOf(s.sutarta(...HOLD));
  for (const [line, alone] of [[`npm test && sutarta end ${id} --why 'tests passed'`, `sutarta end ${id} --why 'tests passed'`], ['sutarta hook install && cd ../web && npm test', 'sutarta hook install']]) {
    const [, first, then, command, last, ...more] = reasonOf(s.pre('Bash', { command: line })).split('\n');
    assert.match(first, /^1\. What stands before it, if anything/);
    assert.match(then, /^2\. Only if the line would then go on to it \(after && that means it worked\), and in the same folder: run only this/);
    assert.equal(command, alone);
    assert.match(last, /^3\. What comes after it, on the same terms\.$/);
    assert.deepEqual(more, []);
  }
});

test('a comment is no part of the command: neither what is asked about nor what runs', () => {
  const s = session(project());
  s.prompt('End it.');
  const id = idOf(s.sutarta(...HOLD));
  const o = s.pre('Bash', { command: `sutarta end ${id} --why done # as agreed` }).hookSpecificOutput;
  assert.equal(o.permissionDecision, 'ask');
  const why = ['end', id, '--why', '#12 is done'];
  assert.deepEqual(calls(`sutarta end ${id} --why '#12 is done' # don't; sutarta stats off`, s.base.cwd), [why]);
  assert.deepEqual(calls(`echo a#b; sutarta end ${id} --why \\#12\\ is\\ done`, s.base.cwd), [why]);
  assert.deepEqual(calls(`echo '# x'; sutarta end ${id} --why "#12 is done"`, s.base.cwd), [why]);
  assert.deepEqual(calls('echo "a\n# b"; sutarta stats off', s.base.cwd), [['stats', 'off']]);
  assert.deepEqual(calls('ls # x\nsutarta stats off', s.base.cwd), [['stats', 'off']]);
  // Its approval is for what runs: the arguments without the comment.
  const run = spawnSync('sh', ['-c', o.updatedInput.command], { cwd: s.base.cwd, encoding: 'utf8', env: { ...process.env, PATH: `${path.join(PLUGIN, 'scripts')}:${process.env.PATH}`, SUTARTA_DATA: s.data, SUTARTA_PROJECT_ROOT: s.base.cwd, SUTARTA_SESSION: s.base.session_id, CLAUDECODE: '1' } });
  assert.equal(run.status, 0, run.stderr);
});

test('the question about the commit check names the repo it acts on', () => {
  const root = project();
  const s = session(root);
  s.prompt('Hello.');
  for (const what of ['install', 'remove']) {
    assert.ok(ask(s, ['hook', what]).permissionDecisionReason.includes(`checks each commit, in ${fs.realpathSync(root)}. It runs only if`), what);
  }
});

test('a block nobody asked to lift is refused, not asked about', () => {
  const s = session(project());
  s.prompt('x');
  const id = idOf(s.sutarta(...BLOCK));
  s.prompt('Tidy up.');
  assert.match(reasonOf(s.pre('Bash', { command: `sutarta end ${id} --why x` })), /only the person can lift it/);
});

test("the person's own terminal needs no approval", () => {
  const root = project();
  const s = session(root);
  s.prompt('x');
  const id = idOf(s.sutarta(...BLOCK));
  const run = (...args) => spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, SUTARTA_DATA: s.data } });
  ok(run('hook', 'install')); ok(run('hook', 'remove'));
  ok(run('end', id, '--why', 'x'));
});

test('typed after !: runs, whatever the reason says, and only while it is what the person just typed', () => {
  const { s, line, typed, env } = profile();
  s.prompt('x');
  const [a, b, c] = ['docs/**', 'ui/**', 'server/**'].map((g) => idOf(s.sutarta(...holdOn(g))));
  const block = idOf(s.sutarta(...BLOCK));
  const end = (id, why = 'x') => s.bare(['end', id, '--why', why], env);
  // The first thing in a session: no transcript yet. Claude Code writes the line there only afterwards.
  typed(`!sutarta end ${a} --why 'under $50'`);
  assert.match(ok(end(a, 'under $50')), /under \$50/);
  line({ type: 'user', message: { role: 'user', content: `<bash-input>sutarta end ${a}</bash-input>` } });
  line({ type: 'assistant', message: { role: 'assistant', content: [] } });
  assert.equal(end(b).status, 4, 'it has run: what comes now is Claude');
  typed('!ls'); assert.equal(end(b).status, 4, 'another command');
  typed(`sutarta end ${b}`); assert.equal(end(b).status, 4, 'a message, not a command');
  typed(`!sutarta end ${b}`, { sessionId: 'another' }); assert.equal(end(b).status, 4, 'another session');
  typed(`!sutarta end ${b} --why x`); ok(end(b));
  typed(`!sutarta end ${block} --why x`); ok(end(block));
  typed(`!sutarta end ${c} --why x`); const r = s.bare(['end', c, '--why', 'x'], { SUTARTA_TRANSCRIPT: '' });
  assert.equal(r.status, 4, 'no transcript to look beside');
  assert.match(r.stderr, /in their own terminal/);
});

test('the prompt names the rule the command will end, not another id in it', () => {
  const s = session(project());
  s.prompt('End one.');
  const [a, b] = ['docs/**', 'ui/**'].map((g, i) => idOf(s.sutarta(...holdOn(g).map((x) => (x === 'Leave docs alone' ? `Rule ${i ? 'B' : 'A'}` : x)))));
  const o = ask(s, ['end', '--why', a, b]);
  assert.match(o.permissionDecisionReason, /"Rule B"/);
  assert.doesNotMatch(o.permissionDecisionReason, /"Rule A"/);
});

test('while another ! command runs, a script of Claude\'s still needs an approval', () => {
  const { s, typed, env } = profile();
  s.prompt('x');
  const [a, b] = ['docs/**', 'ui/**'].map((g) => idOf(s.sutarta(...holdOn(g))));
  for (const display of ['!sutarta list', '!cd ~/code/sutarta && npm run dev', `!sutarta end ${a} --why x`, '!echo sutarta stats off']) {
    typed(display);
    assert.equal(s.bare(['end', b, '--why', 'x'], env).status, 4, display);
    assert.equal(s.bare(['stats', 'off'], env).status, 4, display);
  }
  typed(`!sutarta end ${b} --why 'x > y'`);
  assert.equal(s.bare(['end', b, '--why', 'x'], env).status, 4, 'a > in quotes is part of the reason');
  typed(`!cd . && sutarta end ${b} --why "it is over"`);
  ok(s.bare(['end', b, '--why', 'it is over'], env));
});

test('typed after ! with its output sent elsewhere: still that command', () => {
  const { s, typed, env } = profile();
  s.prompt('x');
  for (const to of ['> receipt.txt', '>>receipt.txt 2>&1', '2> /dev/null', '&> "my receipt.txt"', '>| receipt.txt', '| tee receipt.txt', '< /dev/null']) {
    const id = idOf(s.sutarta(...holdOn('ui/**')));
    typed(`!sutarta end ${id} --why done ${to}`);
    assert.equal(s.bare(['end', id, '--why', 'done'], env).status, 0, to);
  }
});

test('$, a backtick or a new line runs nothing on approval: only real single quotes make them text', () => {
  const s = session(project());
  s.prompt('Install the commit hook.');
  for (const c of [`sutarta hook install "it's $(touch pwned) '"`, "sutarta hook install \"it's `touch pwned` '\"", "sutarta hook install \\'$(touch pwned)\\'", "sutarta hook install # '\ntouch pwned #'"]) {
    assert.ok(denied(s.pre('Bash', { command: c })), c);
  }
  assert.equal(s.pre('Bash', { command: "sutarta hook install 'a $(b) `c`'" }).hookSpecificOutput.permissionDecision, 'ask');
});

test('an approval that was not used is gone at the next message', () => {
  const s = session(project());
  s.prompt('End it.');
  const end = ['end', idOf(s.sutarta(...HOLD)), '--why', 'x'];
  const token = tokenOf(ask(s, end)); // declined
  s.prompt('No, leave it.');
  assert.equal(s.bare(end, { SUTARTA_TOKEN: token }).status, 4);
});

test('a prompt history entry from the future vouches for nothing; an approval is used before the history is read', () => {
  const { s, line, typed, env } = profile();
  s.prompt('x');
  const end = ['end', idOf(s.sutarta(...HOLD)), '--why', 'x'];
  typed(`!${commandOf(end)}`, { timestamp: Date.now() + 3600000 });
  assert.equal(s.bare(end, env).status, 4, 'an hour ahead');
  typed(`!${commandOf(end)}`, { timestamp: undefined });
  assert.equal(s.bare(end, env).status, 4, 'no time');
  // Both an approval and a typed command: the approval is the one used up.
  const install = ['hook', 'install'];
  const token = tokenOf(ask(s, install));
  typed('!sutarta hook install');
  ok(s.bare(install, { ...env, SUTARTA_TOKEN: token }));
  line({ type: 'user', message: { role: 'user', content: '<bash-input>sutarta hook install</bash-input>' } });
  assert.equal(s.bare(install, { ...env, SUTARTA_TOKEN: token }).status, 4);
});

test("another project's cli.js is not sutarta, and a refused call uses up no rule", () => {
  const root = project();
  write(root, '.claude/rules/tools.md', '---\npaths: ["tools/**"]\n---\n- Tools print JSON.\n');
  for (const f of ['tools/cli.js', 'tools/sutarta', 'tools/entry.cjs']) write(root, f, '');
  const s = session(root);
  s.prompt('Turn the stats off.');
  assert.ok(denied(s.pre('Bash', { command: 'node tools/cli.js x && sutarta stats off' })));
  const o = s.pre('Bash', { command: 'node tools/cli.js stats off' });
  assert.ok(!denied(o));
  assert.match(ctxOf(o), /Tools print JSON/);
  for (const c of ['sh tools/sutarta stats off', './tools/sutarta stats off', 'node tools/entry.cjs cli stats off']) assert.ok(!denied(s.pre('Bash', { command: c })), c);
});

test('a rule for that moment holds the command back first, as in 0.3.2, then the person is asked', () => {
  const s = session(project());
  s.prompt('x');
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Tests before the hook', '--who', 'Ana', '--why', 'none', '--before', 'sutarta hook install', '--run', 'npm test'));
  s.prompt('Install the commit hook.');
  const install = () => s.pre('Bash', { command: 'sutarta hook install' });
  for (let i = 0; i < 2; i++) assert.match(reasonOf(install()), /rule for this moment.*Tests before the hook/);
  assert.equal(install().hookSpecificOutput.permissionDecision, 'ask');
});

test('a reminder goes along with the question, and a call that did not run uses none up', () => {
  const root = project();
  write(root, '.claude/rules/docs.md', '---\npaths: ["docs/**"]\n---\n- Docs are in plain English.\n');
  const s = session(root);
  s.prompt('x');
  const end = `sutarta end ${idOf(s.sutarta(...holdOn('ui/**')))} --why 'docs/header.md approved'`;
  s.prompt('The hold is over.');
  assert.ok(denied(s.pre('Bash', { command: `${end} | cat` })));
  for (let i = 0; i < 2; i++) { // declined, then asked again
    const o = s.pre('Bash', { command: end });
    assert.equal(o.hookSpecificOutput.permissionDecision, 'ask');
    assert.match(ctxOf(o), /Docs are in plain English/);
  }
  assert.match(ctxOf(s.pre('Bash', { command: 'wc -l docs/header.md' })), /Docs are in plain English/);
  assert.equal(ctxOf(s.pre('Bash', { command: end })), '', 'given: not again');
});

test('what comes after an approved call reads it without its token', () => {
  const root = project();
  const trace = path.join(tmpdir(), 'trace.jsonl');
  const s = session(root, undefined, { SUTARTA_TRACE: trace });
  s.prompt('x');
  const rule = ok(s.sutarta('remember', '--kind', 'block', '--text', 'Ask before the hook', '--who', 'Ana', '--why', 'none', '--run', 'sutarta hook install'));
  assert.match(rule, /held back once/);
  const files = () => fs.readdirSync(s.data, { recursive: true }).map((f) => path.join(s.data, f)).filter((f) => fs.statSync(f).isFile());
  const block = files().find((f) => f.endsWith(`memories/${idOf({ status: 0, stdout: rule })}.md`));
  const before = fs.readFileSync(block, 'utf8');
  s.prompt('Install the hook.');
  const command = ask(s, ['hook', 'install']).updatedInput.command;
  s.fail(command, 'Exit code 1');
  s.post('Bash', { command }, { stdout: 'Installed', stderr: '' });
  assert.equal(fs.readFileSync(block, 'utf8'), before, 'still only watched');
  const token = tokenOf({ updatedInput: { command } });
  assert.match(fs.readFileSync(trace, 'utf8'), /"PostToolUse"/);
  for (const f of [trace, ...files()]) assert.ok(!fs.readFileSync(f, 'utf8').includes(token), f);
});

test('a backslash in double quotes: the approved command is the one that runs', () => {
  const root = project();
  const s = session(root);
  s.prompt('x');
  for (const why of ['"Moved to C:\\docs"', '"a \\"b\\" \\\\ c\\d"', "'C:\\docs'", 'C:\\\\docs']) {
    const id = idOf(s.sutarta(...HOLD));
    const { command } = s.pre('Bash', { command: `sutarta end ${id} --why ${why}` }).hookSpecificOutput.updatedInput;
    const r = spawnSync('sh', ['-c', command], { cwd: root, encoding: 'utf8', env: { ...process.env, PATH: `${path.join(PLUGIN, 'scripts')}:${process.env.PATH}`, SUTARTA_DATA: s.data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: s.base.session_id, CLAUDECODE: '1' } });
    assert.equal(r.status, 0, why + r.stderr);
  }
});

test('a long command full of << is read at once', () => {
  const lines = Array.from({ length: 3000 }, (_, i) => `  std::cout << "it's ${i} sutarta" << value_${i} << std::endl;`).join('\n');
  const from = performance.now();
  for (const c of [`cat > a.cpp <<'EOF'\n${lines}\nEOF`, `cat > a.cpp <<'EOF'\n${lines}`, `cat > a.cpp <<EOF\n${lines}\nEOF`]) assert.deepEqual(calls(c, '/'), []);
  assert.ok(performance.now() - from < 3000);
});

test('a heredoc that is only printed or written runs nothing; one fed to a shell does', () => {
  const s = session(project());
  s.prompt('x');
  const body = (head, end = 'EOF') => `${head}\nsutarta stats off\n${end}`;
  for (const c of [body("cat <<'EOF'"), body('cat <<"EOF" > notes.txt'), body("cat > run.sh <<-'EOF'", '\tEOF'), body("tee notes.txt <<'EOF'") + '\nls', body('cat <<EOF'), body('cat <<EOF > notes.txt'), body('cat <<-EOF', '\tEOF'), body("cat <<'THE END'", 'THE END'), 'cat > setup.md <<EOF\nGenerated $(date)\nsutarta hook install\nEOF', 'cat <<EOF\nOn `date`:\nsutarta stats off\nCosts \\$(5)\nEOF',  'cat <<EOF\nIn $HOME, it\'s:\nsutarta stats off\nEOF']) assert.ok(!denied(s.pre('Bash', { command: c })), c);
  for (const c of [body("bash <<'EOF'"), body("cat <<'EOF' | sh"), body("sudo -u x zsh -s <<'EOF'"), body("cat <<'EOF'") + '\nsutarta stats off', body("cat <<'EOF'", 'EOFF'),
    body('bash <<EOF'), body('cat <<EOF | sh'), 'cat <<EOF\n$(\nsutarta stats off\n)\nEOF', 'cat <<EOF\nIt is $(date; echo ")"; sutarta stats off)\nEOF',  'cat <<EOF\n`\nsutarta stats off\n`\nEOF', body('cat <<EOF') + '\nsutarta stats off']) assert.ok(denied(s.pre('Bash', { command: c })), c);
});

test('a skill loaded in the turn (a line in the transcript nobody typed): saving works, ending asks', () => {
  const { s, line, env } = profile();
  const text = 'Never run npm run db:fresh here: it wipes the local database. Ana decided this today.';
  s.prompt(text);
  line({ type: 'user', promptId: 'p1', origin: { kind: 'human' }, promptSource: 'typed', message: { role: 'user', content: text } });
  line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Skill', input: { skill: 'sutarta:remember' } }] } });
  line({ type: 'user', promptId: 'p1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'Launching skill: sutarta:remember' }] } });
  line({ type: 'user', promptId: 'p1', isMeta: true, message: { role: 'user', content: [{ type: 'text', text: 'Base directory for this skill: /x\n\n# Record it once' }] } });
  assert.equal(ask(s, BLOCK).permissionDecision, 'allow');
  const id = idOf(s.bare(BLOCK, env));
  s.prompt('Remove the block on db:fresh.');
  const o = ask(s, ['end', id, '--why', 'dropped']);
  assert.equal(o.permissionDecision, 'ask');
  ok(s.bare(['end', id, '--why', 'dropped'], { ...env, SUTARTA_TOKEN: tokenOf(o) }));
});

test('updated in the middle of a session: what 0.3.2 left behind is enough', () => {
  const s = session(project());
  s.prompt('Leave docs alone.');
  const projects = path.join(s.data, 'projects');
  const f = path.join(projects, fs.readdirSync(projects)[0], 'sessions', `${s.base.session_id}.json`);
  assert.ok(fs.existsSync(f));
  // The session's file as 0.3.2 wrote it, then with none at all.
  for (const left of [{ started: 1, turn: { p: 'x', cue: 'none' } }, null]) {
    if (left) fs.writeFileSync(f, JSON.stringify(left)); else fs.rmSync(f);
    const end = ['end', idOf(s.bare(HOLD)), '--why', 'done'];
    ok(s.bare(end, { SUTARTA_TOKEN: tokenOf(ask(s, end)) }));
  }
});
