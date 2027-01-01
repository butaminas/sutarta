// The extension inside pi, with a stand-in for pi's side: what it does with the hook's answers, and with a hook that
// fails. The hook itself is run by the contract tests (driver.mjs) and in pi.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN, tmpdir } from '../../helpers.mjs';
import sutarta, { connect, runHook } from '../../../adapters/pi/extension.js';

/** pi with this extension in it. answers: per event, what the hook says; a function may throw. */
function inPi(answers = {}, { hasUI = true, entries = [] } = {}) {
  const handlers = {}, sent = [], told = [], asked = [];
  const pi = { on: (event, fn) => { handlers[event] = fn; }, sendMessage: (m, o = {}) => { sent.push({ text: m.content, shown: m.display, ...o }); } };
  const ctx = { cwd: tmpdir(), hasUI, ui: { notify: (text, type) => { told.push([type, text]); } }, sessionManager: { getSessionId: () => 's1', getSessionFile: () => undefined, getEntries: () => entries } };
  connect(pi, async (event, input) => { asked.push([event, input]); const a = answers[event]; return (typeof a === 'function' ? a(input) : a) || {}; });
  return { ctx, sent, told, asked, handlers, fire: (event, e = {}) => handlers[event]({ type: event, ...e }, ctx) };
}
const down = () => { throw new Error('no Node here'); };
const call = (more = {}) => ({ toolName: 'bash', toolCallId: 'c1', input: { command: 'ls' }, ...more });
const result = (more = {}) => call({ content: [{ type: 'text', text: 'out' }], structuredContent: { exit_code: 0 }, isError: false, ...more });
/** Runs fn with pi's environment, and puts back what it was. */
async function withEnv(set, fn) {
  const was = { ...process.env };
  Object.assign(process.env, set);
  try { return await fn(); } finally { for (const k of Object.keys(process.env)) if (!(k in was)) delete process.env[k]; Object.assign(process.env, was); }
}

test('a call that is refused, or could not be checked, does not run, whatever tool it is', async () => {
  const no = inPi({ PreToolUse: { refused: 'on hold' } });
  assert.deepEqual(await no.fire('tool_call', call()), { block: true, reason: 'on hold' });
  assert.equal(await inPi().fire('tool_call', call()), undefined);
  const broken = inPi({ PreToolUse: down });
  for (const toolName of ['bash', 'read', 'edit', 'mcp__x__y']) {
    const r = await broken.fire('tool_call', call({ toolName }));
    assert.equal(r.block, true, toolName);
    assert.match(r.reason, /could not be checked \(no Node here\).*didn't run.*pi config/s);
  }
});

test('anything else that fails leaves the session alone, and the person hears of it once', async () => {
  const s = inPi({ SessionStart: down, UserPromptSubmit: down, PostToolUse: down, Stop: down });
  for (const [event, e] of [['session_start', { reason: 'startup' }], ['input', { text: 'hi', source: 'interactive' }], ['before_agent_start', {}], ['tool_result', result()], ['agent_settled', {}], ['session_compact', {}]]) assert.equal(await s.fire(event, e), undefined, event);
  assert.deepEqual([s.sent, s.told.length, s.told[0][0]], [[], 1, 'warning']);
  assert.match(s.told[0][1], /no Node here/);
  // Also when pi has let go of the session meanwhile.
  const gone = inPi({ Stop: down });
  gone.ctx.ui.notify = () => { throw new Error('stale'); };
  assert.equal(await gone.fire('agent_settled'), undefined);
});

test('the hook of a real process: an answer, and each way to give none', async () => {
  const input = { session: 's1', transcript: null, cwd: tmpdir(), agentDir: tmpdir(), hasUI: true, turn: 't1', tool: 'bash', input: { command: 'ls' } };
  input.data = path.join(input.agentDir, 'sutarta');
  assert.deepEqual(await runHook('PreToolUse', input), {});
  await assert.rejects(runHook('NoSuchEvent', input), /unknown event/);
  await assert.rejects(runHook('PreToolUse', { ...input, cwd: path.join(input.cwd, 'gone') }), /ENOENT/);
  /** A plugin whose hook does this. */
  const plugin = (code) => { const dir = tmpdir(); fs.mkdirSync(path.join(dir, 'core')); fs.writeFileSync(path.join(dir, 'core/entry.cjs'), code); return dir; };
  await assert.rejects(runHook('PreToolUse', input, { plugin: plugin('') }), /no answer/);
  await assert.rejects(runHook('PreToolUse', input, { plugin: plugin('console.log("{")') }), /no answer/);
  await assert.rejects(runHook('PreToolUse', input, { plugin: plugin('console.log("null")') }), /no answer/);
  await assert.rejects(runHook('PreToolUse', input, { plugin: plugin('console.log("{}"); process.exitCode = 3') }), /code 3/);
  await assert.rejects(runHook('PreToolUse', input, { plugin: plugin('setInterval(() => {}, 1000)'), limit: 300 }), /no answer after 0\.3 seconds/);
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 200);
  await assert.rejects(runHook('PreToolUse', input, { plugin: plugin('setInterval(() => {}, 1000)'), signal: stop.signal }), /stopped/);
  await assert.rejects(runHook('PreToolUse', input, { signal: AbortSignal.abort() }), /stopped/);
});

test('text for the agent: at the start, with a message, and while it works', async () => {
  const s = inPi({ SessionStart: ({ source }) => ({ context: `start ${source}`, notice: 'hello' }), UserPromptSubmit: { context: 'rules' }, PreToolUse: { context: 'before' }, PostToolUse: { context: 'after' } });
  await s.fire('session_start', { reason: 'new' });
  await s.fire('session_compact', { reason: 'threshold' });
  assert.deepEqual(s.sent.splice(0), [{ text: 'start startup', shown: false }, { text: 'start compact', shown: false }]);
  assert.deepEqual(s.told, [['info', 'hello'], ['info', 'hello']]);

  await s.fire('input', { text: 'hi', source: 'interactive' });
  assert.deepEqual((await s.fire('before_agent_start')).message, { customType: 'sutarta', content: 'rules', display: false });
  assert.equal(await s.fire('before_agent_start'), undefined, 'given once');
  await s.fire('input', { text: 'wait', source: 'interactive', streamingBehavior: 'followUp' });
  assert.deepEqual(s.sent.splice(0), [{ text: 'rules', shown: false, deliverAs: 'followUp' }]);
});

const own = (content) => ({ type: 'custom_message', customType: 'sutarta', content, display: false });

test('text that comes with a call is one message of its own after the results, once, and starts nothing', async () => {
  const s = inPi({ PreToolUse: ({ input }) => ({ context: `before ${input.path}` }), PostToolUse: { context: 'after' } });
  assert.equal(await s.fire('turn_end', { entries: [] }), undefined, 'nothing to say');
  // Two calls at the same time, and one made by a script, whose result goes only to the script.
  const calls = [{ toolCallId: 'c1', input: { path: 'a' } }, { toolCallId: 'c2', input: { path: 'b' } }, { toolCallId: 'c3/1', parentToolCallId: 'c3', input: { path: 'c' } }];
  for (const c of calls) assert.equal(await s.fire('tool_call', call({ toolName: 'read', ...c })), undefined);
  for (const c of calls) assert.equal(await s.fire('tool_result', result({ toolName: 'read', ...c })), undefined, 'the result stays as it is');
  // Another extension's entry stays; no `continue`, which would ask for a request.
  const theirs = { type: 'custom', customType: 'x' };
  assert.deepEqual(await s.fire('turn_end', { entries: [theirs] }), { entries: [theirs, own('before a\nbefore b\nbefore c\nafter')] });
  assert.equal(await s.fire('turn_end', { entries: [] }), undefined, 'given once');
  assert.deepEqual(s.sent, []);
});

test('text of calls whose turn never ended goes with the next message, and not into another session', async () => {
  const s = inPi({ PreToolUse: { context: 'before' }, UserPromptSubmit: { context: 'rules' } });
  await s.fire('tool_call', call());
  await s.fire('input', { text: 'hi', source: 'interactive' });
  assert.equal((await s.fire('before_agent_start')).message.content, 'before\nrules');
  assert.equal(await s.fire('turn_end', { entries: [] }), undefined);
  await s.fire('tool_call', call());
  await s.fire('session_start', { reason: 'new' });
  assert.equal(await s.fire('turn_end', { entries: [] }), undefined);
});

test('what came before a call is not lost when the check after it fails; another tool\'s result starts no process', async () => {
  const s = inPi({ PreToolUse: { context: 'before' }, PostToolUse: down });
  await s.fire('tool_call', call());
  assert.equal(await s.fire('tool_result', result()), undefined);
  assert.equal(s.told.length, 1);
  assert.deepEqual(await s.fire('turn_end', { entries: [] }), { entries: [own('before')] });
  const n = s.asked.length;
  assert.equal(await s.fire('tool_result', result({ toolName: 'mcp__x__y', toolCallId: 'c9' })), undefined);
  assert.equal(s.asked.length, n);
});

test('each message begins a turn; only one that a person can have typed counts as typed; a session that goes on is no new one', async () => {
  const s = inPi(), last = () => s.asked.at(-1)[1];
  await s.fire('input', { text: 'a', source: 'interactive' });
  const first = last();
  await s.fire('tool_call', call());
  assert.equal(last().turn, first.turn);
  await s.fire('input', { text: 'b', source: 'extension' });
  assert.notEqual(last().turn, first.turn);
  assert.deepEqual([first.typed, last().typed], [true, false]);
  const alone = inPi({}, { hasUI: false });
  await alone.fire('input', { text: 'yes', source: 'interactive' });
  assert.equal(alone.asked[0][1].typed, false);
  for (const [reason, entries, source] of [['startup', [], 'startup'], ['startup', [{ type: 'model_change' }], 'startup'], ['startup', [{ type: 'message' }], 'resume'], ['new', [], 'startup'], ['resume', [], 'resume'], ['fork', [], 'resume'], ['reload', [], 'resume']]) {
    const p = inPi({}, { entries });
    await p.fire('session_start', { reason });
    assert.equal(p.asked[0][1].source, source, `${reason} ${JSON.stringify(entries)}`);
  }
});

test("the agent's shell gets sutarta; the hooks don't take that for the person's own settings", () => withEnv({ PI_CODING_AGENT_DIR: '~/other', SUTARTA_SHARED: 'theirs' }, async () => {
  const s = inPi({ SessionStart: { env: { SUTARTA_HOST: 'pi', SUTARTA_SESSION: 's1', SUTARTA_SHARED: 'handed' } } });
  // Before the first hook started: what pi itself was started with.
  delete globalThis[Symbol.for('sutarta.startedWith')];
  const dir = tmpdir(), input = { cwd: dir };
  fs.mkdirSync(path.join(dir, 'core'));
  fs.writeFileSync(path.join(dir, 'core/entry.cjs'), "console.log(JSON.stringify({ context: [process.env.SUTARTA_SHARED, process.env.SUTARTA_SESSION, process.env.OTHER].join() }))");
  assert.equal((await runHook('Stop', input, { plugin: dir })).context, 'theirs,,');
  await s.fire('session_start', { reason: 'startup' });
  await s.fire('session_start', { reason: 'reload' });
  assert.equal(s.asked[0][1].agentDir, path.join(process.env.HOME, 'other'));
  assert.equal(s.asked[0][1].data, path.join(process.env.HOME, 'other/sutarta'));
  assert.deepEqual([process.env.SUTARTA_SESSION, process.env.SUTARTA_SHARED], ['s1', 'handed']);
  assert.equal(process.env.PATH.split(path.delimiter).filter((d) => d === path.join(PLUGIN, 'scripts')).length, 1);
  process.env.OTHER = 'x';
  assert.equal((await runHook('Stop', input, { plugin: dir })).context, 'theirs,,x');
  delete globalThis[Symbol.for('sutarta.startedWith')];
}));

test("the package's pi key names this extension and its skill, and nothing made for another agent", async () => {
  const { pi } = JSON.parse(fs.readFileSync(path.join(PLUGIN, 'package.json'), 'utf8'));
  assert.deepEqual(pi, { extensions: ['./adapters/pi/extension.js'], skills: ['./adapters/pi/skills'] });
  const events = [];
  sutarta({ on: (e) => { events.push(e); }, sendMessage() {} });
  assert.deepEqual(events.sort(), ['agent_settled', 'before_agent_start', 'input', 'session_compact', 'session_start', 'tool_call', 'tool_result', 'turn_end']);
  const skill = fs.readFileSync(path.join(PLUGIN, 'adapters/pi/skills/remember/SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: remember\n/);
  assert.doesNotMatch(skill, /codex|apply_patch|sandbox/i);
});
