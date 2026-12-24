// The commands that wait for the person, where Claude Code comes in: how its hook puts the question, what the
// person types after ! (its prompt history vouches for it), and the rules in .claude/rules that go along. What
// waits, and what a yes is good for: tests/contract/approvals.test.mjs; how a line is read: tests/core/approval.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../../helpers.mjs';
import { project, session, commandOf, tokenOf, denied, ctxOf, write } from './flow.mjs';

const ok = (r) => { assert.equal(r.status, 0, r.stdout + r.stderr); return r.stdout; };
const idOf = (r) => ok(r).match(/\d{8}-[0-9a-f]{8}/)[0];
const HOLD = ['remember', '--kind', 'hold', '--text', 'Leave docs alone', '--who', 'Ana', '--why', 'none', '--until', 'Ana says so', '--paths', 'docs/**'];
const holdOn = (glob) => HOLD.map((x) => (x === 'docs/**' ? glob : x === 'Leave docs alone' ? `Leave ${glob.split('/')[0]} alone` : x));
const BLOCK = ['remember', '--kind', 'block', '--text', 'Never run npm run db:fresh', '--who', 'Ana', '--why', 'none', '--run', 'npm run db:fresh', '--start', 'strict'];
const ask = (s, args) => s.pre('Bash', { command: commandOf(args) })?.hookSpecificOutput;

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

test('the hook puts the question as Claude Code\'s own, with the command to run then; saving it approves without one', () => {
  const s = session(project());
  s.prompt('Leave docs alone until Ana says so.');
  assert.deepEqual(ask(s, HOLD), { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: 'sutarta: recording command' });
  const end = ['end', idOf(s.bare(HOLD)), '--why', 'done with them'];
  const { permissionDecisionReason: why, updatedInput, ...o } = ask(s, end);
  assert.deepEqual(o, { hookEventName: 'PreToolUse', permissionDecision: 'ask' });
  assert.match(why, /ends a rule: hold "Leave docs alone"/);
  assert.equal(updatedInput.command, `SUTARTA_TOKEN=${tokenOf({ updatedInput })} ${commandOf(end)}`);
  // Claude Code marks its own shells: one with the session taken out is still the agent's.
  assert.equal(s.bare(end, { SUTARTA_SESSION: '' }).status, 4);
  // What the hook reads from Claude Code's variables could point an end at another store.
  for (const c of [`CLAUDE_PROJECT_DIR=$Y ${commandOf(end)}`, `export CLAUDE_PLUGIN_DATA=$Y; ${commandOf(end)}`]) assert.ok(denied(s.pre('Bash', { command: c })), c);
  ok(s.bare(end, { SUTARTA_TOKEN: tokenOf({ updatedInput }) }));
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

test('a block: a helper\'s call is put to the person too; in a headless session it is refused, whatever the message says', () => {
  const s = session(project());
  s.prompt('x');
  const block = idOf(s.sutarta(...BLOCK)), end = ['end', block, '--why', 'dropped'];
  assert.equal(s.pre('Bash', { command: commandOf(end) }, { agent_id: 'a1', agent_type: 'general-purpose' }).hookSpecificOutput.permissionDecision, 'ask');
  const h = session(project(), undefined, { CLAUDE_CODE_SESSION_ATTENDED: '0' });
  h.prompt('Remove the block on db:fresh.');
  const kept = idOf(h.sutarta(...BLOCK));
  const o = ask(h, ['end', kept, '--why', 'dropped']);
  assert.equal(o.permissionDecision, 'deny');
  assert.match(o.permissionDecisionReason, /only the person can lift it, and they can't be asked here.*own terminal/s);
});
