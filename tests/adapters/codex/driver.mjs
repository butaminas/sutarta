// Drives the Codex adapter for the contract tests: hook JSON in and out, through run.sh, in the form Codex 0.179.0
// sent it in real sessions (docs/design/codex-adapter.md; the ids and paths here are made up), and calls as
// Codex runs them: a hook that says `ask`, or an `allow` without a changed command, is an error here, as Codex
// would run the call. The interface is described in ../../contract/drivers.mjs.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, tmpdir, inTerminal } from '../../helpers.mjs';

const RUN = path.join(PLUGIN, 'adapters/codex/run.sh');
const lines = (text) => text.replace(/\n$/, '').split('\n');

/** The patch Codex would send for a call. */
export function patchOf(root, c) {
  const file = path.resolve(root, c.file), was = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const wrap = (...body) => ['*** Begin Patch', ...body, '*** End Patch'].join('\n');
  if (c.content !== undefined && was === null) return wrap(`*** Add File: ${c.file}`, ...lines(c.content).map((l) => `+${l}`));
  const [from, to] = c.content !== undefined ? [was, c.content] : [c.from, c.to];
  // Codex names whole lines: those the changed text stands in.
  const at = (was || '').indexOf(from), start = at < 0 ? 0 : was.lastIndexOf('\n', at - 1) + 1, stop = at < 0 ? 0 : (was.indexOf('\n', at + from.length) + 1 || was.length);
  const old = at < 0 ? from : was.slice(start, stop), now = at < 0 ? to : old.replace(from, () => to);
  return wrap(`*** Update File: ${c.file}`, '@@', ...(old ? lines(old).map((l) => `-${l}`) : []), ...lines(now).map((l) => `+${l}`));
}

// A hook's JSON in the words the tests use. Anything the contract has no word for is an error, not silence.
function said(o) {
  const out = { refused: '', asks: '', allowed: '', context: '', notice: '', sentBack: '' };
  if (!o) return out;
  const { systemMessage = '', decision, reason = '', hookSpecificOutput: h = {}, ...rest } = o;
  assert.deepEqual(rest, {}, 'a hook output Codex has no word for');
  const { hookEventName, permissionDecision, permissionDecisionReason = '', additionalContext = '', updatedInput, ...more } = h;
  assert.deepEqual(more, {}, 'a hook output Codex has no word for');
  if (permissionDecision !== undefined) {
    assert.ok(['deny', 'allow'].includes(permissionDecision), `Codex doesn't know "${permissionDecision}", and runs the call`);
    assert.ok(permissionDecision === 'deny' ? permissionDecisionReason && !updatedInput : updatedInput, 'a refusal has a reason, and an allow a changed command');
    out.refused = permissionDecisionReason;
  }
  if (decision !== undefined) { assert.ok(decision === 'block' && reason && !hookEventName, 'only the end of a turn is sent back'); out.sentBack = reason; }
  return { ...out, notice: systemMessage, context: additionalContext };
}

export default {
  name: 'codex',
  can: ['helpers', 'heard'],
  remember: 'sutarta:remember skill',
  mainFile: 'AGENTS.md',
  cannot: {
    "a prompt the agent set for later is not the person's when it comes back; typed by them it is": "Codex doesn't tell a hook what the agent has set for later",
    'what the hook could not see is refused by the command itself, and it says what to run': "a script finds no sutarta at all: Codex gives the agent's shell nothing at the start. With the command's full path it is refused (codex.test.mjs)",
  },
  session(root, { data = tmpdir(), env = {}, writes = false } = {}) { // writes: the messages stand in the transcript too
    const id = crypto.randomUUID(), home = tmpdir();
    const transcript = path.join(home, `sessions/2026/12/24/rollout-2026-12-24T08-35-07-${id}.jsonl`);
    const codex = { ...process.env, ...env, CODEX_HOME: home };
    let turn = crypto.randomUUID(), runs = null;
    const write = (type, payload) => fs.appendFileSync(transcript, JSON.stringify({ timestamp: new Date().toISOString(), type, payload }) + '\n');
    const done = (item) => write('event_msg', { type: 'item_completed', thread_id: id, turn_id: turn, item });
    fs.mkdirSync(path.dirname(transcript), { recursive: true });
    write('session_meta', { session_id: id, id, cwd: root, originator: 'codex-tui', cli_version: '0.179.0', source: 'cli', thread_source: 'user' });

    const hook = (event, more = {}) => {
      const input = { session_id: id, ...(event === 'SessionStart' ? {} : { turn_id: turn }), transcript_path: transcript, cwd: root, hook_event_name: event, model: 'gpt-6-luna', permission_mode: 'bypassPermissions', ...more };
      const r = spawnSync('sh', [RUN, event], { cwd: root, encoding: 'utf8', input: JSON.stringify(input), env: { ...codex, PLUGIN_ROOT: PLUGIN, PLUGIN_DATA: data, CLAUDE_PLUGIN_ROOT: PLUGIN, CLAUDE_PLUGIN_DATA: data } });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '', event);
      return r.stdout ? JSON.parse(r.stdout) : null;
    };
    const by = (helper) => (helper ? { agent_id: helper, agent_type: 'default' } : {});
    const call = (c, helper) => ({ ...by(helper), ...(c.shell !== undefined ? { tool_name: 'Bash', tool_input: { command: c.shell } } : { tool_name: 'apply_patch', tool_input: { command: patchOf(root, c) } }), tool_use_id: `exec-${crypto.randomUUID()}` });
    // Codex has no read tool: the agent reads with its shell.
    const native = (c) => (c.read ? { shell: `cat '${c.file}'` } : c);
    const before = (c, helper) => {
      const o = hook('PreToolUse', call(native(c), helper));
      runs = o?.hookSpecificOutput?.updatedInput?.command ?? null;
      return said(o);
    };
    const after = (c, code, printed, helper) => {
      const input = { ...call(native(c), helper), tool_response: printed };
      if (input.tool_name === 'Bash') done({ type: 'CommandExecution', id: input.tool_use_id, process_id: '79238', command: ['/bin/zsh', '-lc', input.tool_input.command], cwd: `file://${root}`, status: code ? 'failed' : 'completed', aggregated_output: printed, exit_code: code });
      return said(hook('PostToolUse', input));
    };
    // The agent's shell: its commands go through the hook first, and run as the hook changed them.
    const shell = (line) => spawnSync('sh', ['-c', line], { cwd: root, encoding: 'utf8', env: { ...codex, CODEX_SESSION_ID: id, CODEX_TOOL_CALL_ID: 'call_1' } });
    // One the hook refused runs all the same here, as if it had not been seen: the command itself has to refuse it.
    const agentShell = (line) => {
      const { refused } = before({ shell: line });
      return shell(refused ? `${inFront()}\n${line}` : runs ?? line);
    };
    const inFront = () => { before({ shell: 'true && sutarta list' }); return runs.split('\n').slice(1, -1).join('\n'); };
    const words = (args) => args.map((a) => `'${a.replaceAll("'", "'\\''")}'`).join(' ');
    const first = said(hook('SessionStart', { source: 'startup' }));
    return {
      root, data, first, transcript, agentShell, hook, before, after,
      starts: (source = 'startup') => said(hook('SessionStart', { source })),
      says(text) {
        turn = crypto.randomUUID();
        const o = said(hook('UserPromptSubmit', { prompt: text }));
        if (writes) done({ type: 'UserMessage', id: crypto.randomUUID(), content: [{ type: 'text', text, text_elements: [] }] });
        return o;
      },
      tries: before,
      did: (c, printed = '', helper = null) => after(c, 0, printed, helper),
      failed: (command, error) => after({ shell: command }, /^Command timed out/.test(error) ? 124 : Number(/^Exit code (\d+)/.exec(error)?.[1] || 1), error.replace(/^Exit code \d+\n?/, '')),
      ends: () => said(hook('Stop', { stop_hook_active: false, last_assistant_message: null })),
      approval: () => null,
      handed() {
        return Object.fromEntries([...inFront().matchAll(/\b(SUTARTA_\w+)='([^']*)'/g)].map((m) => [m[1], m[2]]));
      },
      agentRuns: (args) => agentShell(`sutarta ${words(args)}`),
      personRuns: (...args) => spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env, SUTARTA_HOST: 'codex', SUTARTA_DATA: data, ...inTerminal() }, ...(args[0] === 'trust' ? { input: 'yes\n' } : {}) }),
    };
  },
};
