// @ts-check
// sutarta's extension for pi, which loads it into its own process. It only carries events: each one goes to a process
// of its own (hook.js), and the answer back to pi. A call that could not be checked doesn't run. When anything else
// fails, the person is told once and the session goes on.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @import { HookInput, HookOutput } from './hook.js' */
/**
 * What is used of pi's ExtensionContext and ExtensionAPI (docs/extensions.md in pi's package).
 * @typedef {object} PiContext
 * @property {string} cwd
 * @property {boolean} hasUI
 * @property {AbortSignal} [signal]
 * @property {{ notify: (text: string, type?: 'info'|'warning'|'error') => void }} ui
 * @property {{ getSessionId: () => string, getSessionFile: () => string|undefined, getEntries: () => { type: string }[] }} sessionManager
 */
/** @typedef {{ deliverAs?: 'steer'|'followUp' }} SendOptions */
/** @typedef {{ on: (event: string, handler: (event: any, ctx: PiContext) => any) => void, sendMessage: (message: { customType: string, content: string, display: boolean }, options?: SendOptions) => unknown }} PiApi */

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOOLS = ['bash', 'powershell', 'read', 'edit', 'write']; // the others tell core nothing once they ran
const LIMIT_MS = 60000; // pi sets none

/** pi's own folder, as its getAgentDir() finds it (--agent-dir sets the variable too). */
const agentDir = () => (process.env.PI_CODING_AGENT_DIR || path.join(os.homedir(), '.pi/agent')).replace(/^~(?=[\\/]|$)/, os.homedir());
/** @param {unknown} e */
const messageOf = (e) => (e instanceof Error ? e.message : String(e));
/** @param {(string|null|undefined)[]} texts */
const joined = (texts) => texts.filter(Boolean).join('\n');

// The environment pi was started with. What a session start hands the agent's shell goes into pi's own (below), and a
// hook must not take that for a setting; /reload loads this file again, so it is kept outside it.
/** @returns {NodeJS.ProcessEnv} */
function startedWith() {
  const kept = /** @type {Record<symbol, NodeJS.ProcessEnv>} */ (/** @type {unknown} */ (globalThis)), key = Symbol.for('sutarta.startedWith');
  kept[key] ??= Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('SUTARTA_')));
  return { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('SUTARTA_'))), ...kept[key] };
}

/** One event in a process of its own. It always answers with JSON: anything else is a failure. @param {string} event @param {HookInput} input @param {{ signal?: AbortSignal, limit?: number, plugin?: string }} [opts] @returns {Promise<HookOutput>} */
export function runHook(event, input, { signal, limit = LIMIT_MS, plugin = PLUGIN } = {}) {
  // pi also comes as a program without Node: then one is looked for.
  const [program, ...args] = process.versions.bun ? ['sh', path.join(plugin, 'adapters/pi/run.sh'), event] : [process.execPath, path.join(plugin, 'core/entry.cjs'), 'hook', 'pi', event];
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { cwd: input.cwd, env: startedWith(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '', err = '';
    const end = (/** @type {() => void} */ then) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); then(); };
    const fail = (/** @type {string} */ why) => end(() => { child.kill('SIGKILL'); reject(new Error(why)); });
    const stop = () => fail('it was stopped');
    const timer = setTimeout(() => fail(`no answer after ${limit / 1000} seconds`), limit);
    signal?.addEventListener('abort', stop);
    if (signal?.aborted) stop();
    child.stdout.setEncoding('utf8').on('data', (d) => { out += d; });
    child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
    child.stdin.on('error', () => { /* it ended before it read this: said below */ });
    child.on('error', (e) => fail(e.message));
    child.on('close', (code) => end(() => {
      /** @type {HookOutput|null} */
      let said = null;
      try { said = JSON.parse(out); } catch { /* below */ }
      if (code === 0 && said && typeof said === 'object') resolve(said);
      else reject(new Error(err.trim().split('\n')[0] || `it ended with code ${code} and no answer`));
    }));
    child.stdin.end(JSON.stringify(input));
  });
}

/** @param {PiApi} pi @param {typeof runHook} [run] */
export function connect(pi, run = runHook) {
  let turn = randomUUID(), told = false;
  /** Text for the agent that came with a message, until its turn begins. @type {string[]} */
  let waiting = [];
  /** Text for the agent that came with its calls, until they have all run. @type {string[]} */
  let due = [];
  // Calls that run at the same time can bring the same text.
  const add = (/** @type {string|undefined} */ text) => { if (text && !due.includes(text)) due.push(text); };

  /** @param {string} event @param {Partial<HookInput>} more @param {PiContext} ctx */
  const ask = async (event, more, ctx) => {
    const own = agentDir();
    const said = await run(event, { session: ctx.sessionManager.getSessionId(), transcript: ctx.sessionManager.getSessionFile() || null, cwd: ctx.cwd, agentDir: own, data: path.join(own, 'sutarta'), hasUI: ctx.hasUI, turn, ...more }, { signal: event === 'PreToolUse' ? ctx.signal : undefined });
    if (said.notice) ctx.ui.notify(said.notice, 'info');
    return said;
  };
  const send = (/** @type {string|undefined} */ content, /** @type {SendOptions} */ options = {}) => { if (content) pi.sendMessage({ customType: 'sutarta', content, display: false }, options); };
  /** Handles an event that must not break the session. @param {string} event @param {(event: any, ctx: PiContext) => Promise<any>} handler */
  const on = (event, handler) => pi.on(event, async (e, ctx) => {
    try { return await handler(e, ctx); } catch (why) {
      if (told) return;
      told = true;
      try { ctx.ui.notify(`sutarta didn't work (${event}): ${messageOf(why)}`, 'warning'); } catch { /* the session is gone */ }
    }
  });

  /** @param {'startup'|'resume'|'compact'} source @param {PiContext} ctx */
  const start = async (source, ctx) => {
    const { context, env } = await ask('SessionStart', { source }, ctx);
    if (env) {
      Object.assign(process.env, env);
      const scripts = path.join(PLUGIN, 'scripts'), dirs = (process.env.PATH || '').split(path.delimiter);
      if (!dirs.includes(scripts)) process.env.PATH = [scripts, ...dirs].join(path.delimiter);
    }
    send(context);
  };
  on('session_start', async ({ reason }, ctx) => {
    waiting = []; due = [];
    // `pi --session <file>` and `pi -c` say startup too.
    const goesOn = reason === 'startup' ? ctx.sessionManager.getEntries().some((e) => e.type === 'message') : reason !== 'new';
    await start(goesOn ? 'resume' : 'startup', ctx);
  });
  on('session_compact', (e, ctx) => start('compact', ctx));

  on('input', async ({ text, source, streamingBehavior }, ctx) => {
    turn = randomUUID();
    const { context } = await ask('UserPromptSubmit', { prompt: text, typed: ctx.hasUI && source !== 'extension' }, ctx);
    if (streamingBehavior) send(context, { deliverAs: streamingBehavior }); // before_agent_start doesn't come then
    else if (context) waiting.push(context);
  });
  on('before_agent_start', async () => {
    const content = joined([...due, ...waiting]); // due: only when the calls' turn didn't end
    waiting = []; due = [];
    return content ? { message: { customType: 'sutarta', content, display: false } } : undefined;
  });

  pi.on('tool_call', async ({ toolName: tool, input }, ctx) => {
    try {
      const { refused, context } = await ask('PreToolUse', { tool, input }, ctx);
      if (refused) return { block: true, reason: refused };
      add(context);
    } catch (e) {
      return { block: true, reason: `sutarta: this call could not be checked (${messageOf(e)}), so it didn't run. Tell the person: sutarta needs Node.js 22 or newer, and they can turn it off with "pi config" in their own terminal.` };
    }
  });
  on('tool_result', async ({ toolName: tool, input, content, structuredContent, isError }, ctx) => {
    if (!TOOLS.includes(tool)) return;
    const printed = content.flatMap((/** @type {{ type: string, text?: string }} */ c) => (c.type === 'text' ? [c.text] : [])).join('\n');
    add((await ask('PostToolUse', { tool, input, printed, isError, code: structuredContent?.exit_code }, ctx)).context);
  });
  // A message of its own after the calls' results, in the next request: inside a result the agent takes it for what the
  // file says. Not a "steer" message: pi hands those over one a request, and starts a request for each.
  on('turn_end', async ({ entries }) => {
    if (!due.length) return;
    const content = joined(due);
    due = [];
    return { entries: [...entries, { type: 'custom_message', customType: 'sutarta', content, display: false }] };
  });
  on('agent_settled', async (e, ctx) => { await ask('Stop', {}, ctx); });
}

/** @param {PiApi} pi */
export default function sutarta(pi) { connect(pi); }
