// @ts-check
// Codex's hooks (hooks.json → run.sh → core/entry.cjs hook codex <event>). One Node start per event: read the
// hook input, run the engine (core/session.js), print the JSON Codex reads.
import fs from 'node:fs';
import path from 'node:path';
import * as engine from '../../core/session.js';
import { messageOf } from '../../core/store.js';
import { asWritten, inPlaceOf } from './command.js';
import { createHost } from './host.js';
import { changesOf } from './patch.js';
import { exitCode } from './transcript.js';

/** @import { Ctx } from '../../core/session.js' */
/** @import { Result } from '../../core/enforce.js' */
/** @import { Env } from '../../core/host.js' */
/**
 * The JSON Codex gives a hook on stdin (the fields read here; codex-rs/hooks/src/schema.rs).
 * @typedef {object} HookInput
 * @property {string} [session_id]
 * @property {string} [turn_id]
 * @property {string|null} [transcript_path]
 * @property {string} [cwd]                for a tool call: the folder it runs in
 * @property {string} [agent_id]           a helper agent's
 * @property {string} [source]             SessionStart: startup, resume, fork, clear or compact
 * @property {string} [prompt]             UserPromptSubmit
 * @property {string} [tool_name]          Bash or apply_patch
 * @property {{ command?: string }} [tool_input]  the command line, or the whole patch
 * @property {unknown} [tool_response]     what a command printed
 * @property {string} [tool_use_id]
 * @property {boolean} [tool_target_is_remote]  its files are on another machine
 * @property {boolean} [review_only]       nothing runs: Codex only looks at the call
 * @property {boolean} [stop_hook_active]  Stop: already sent back once
 * @property {string|null} [last_assistant_message]  Stop
 */
/** What a hook prints. @typedef {{ systemMessage?: string, decision?: 'block', reason?: string, hookSpecificOutput?: { hookEventName: string, additionalContext?: string, permissionDecision?: 'deny'|'allow', permissionDecisionReason?: string, updatedInput?: { command: string } } }} HookOutput */

const TIMED_OUT = 124; // what Codex writes down for a command it stopped
/** @param {(string|null|undefined)[]} texts */
const joined = (texts) => texts.filter(Boolean).join('\n');

/** A patch: each file it changes is a write of its own; what one of them may not do stops the whole patch. @param {Ctx} ctx @param {string} patch @returns {Result|null} */
function beforePatch(ctx, patch) {
  const changes = changesOf(patch, ctx.cwd);
  if (!changes) return { deny: "sutarta: this patch can't be read, so it can't be checked against the rules here. Nothing was changed. Send it again in apply_patch's own format." };
  const told = [];
  for (const change of changes) {
    const said = engine.beforeTool(ctx, { kind: 'write', ...change });
    if (said?.deny) return { deny: changes.length > 1 ? `${said.deny} Nothing in this patch was changed (it stopped at ${path.relative(ctx.cwd, change.file)}).` : said.deny };
    told.push(said?.context);
  }
  // Folder instructions, as the engine gives them for a shell command.
  const { host, store, sessionId: sid, project } = ctx, had = (sid && store.getSession(sid).scoped) || [];
  const due = host.scoped?.due(changes.map((c) => `cat '${c.file}'`).join('; '), { root: project.root, cwd: ctx.cwd, told: had }) || [];
  if (due.length && sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.scoped = [...new Set([...(cur.scoped || []), ...due.map((d) => d.file)])]; });
  const context = joined([...told, due.length ? host.scoped?.text(due) : null]);
  return context ? { context } : null;
}

/** @param {Ctx} ctx @param {HookInput} input @returns {Result|null} */
function afterCall(ctx, input) {
  const command = input.tool_input?.command || '';
  if (input.tool_name === 'apply_patch') { // a patch that failed gives no PostToolUse
    const said = (changesOf(command, ctx.cwd) || []).map(({ file, text }) => engine.afterTool(ctx, { kind: 'write', file, text }));
    const context = joined(said.map((r) => r?.context));
    return context ? { context } : null;
  }
  const code = exitCode(input.transcript_path || null, input.tool_use_id || '');
  if (code === null) return null; // not known: neither worked nor failed
  const output = typeof input.tool_response === 'string' ? input.tool_response : '';
  return code === 0 ? engine.afterTool(ctx, { kind: 'shell', command, output }) : engine.toolFailed(ctx, { kind: 'shell', command, error: `${code === TIMED_OUT ? 'Command timed out' : `Exit code ${code}`}\n${output}` });
}

/** @type {Record<string, (ctx: Ctx, input: HookInput) => Result|null>} */
const handlers = {
  SessionStart: (ctx, input) => engine.sessionStart(ctx, { source: input.source === 'fork' ? 'resume' : input.source || null }),
  // What a helper agent is told comes from the agent that started it.
  UserPromptSubmit: (ctx, input) => (input.agent_id ? null : engine.prompt(ctx, input.prompt || '')),
  PreToolUse: (ctx, input) => (input.tool_name === 'apply_patch' ? beforePatch(ctx, input.tool_input?.command || '') : engine.beforeTool(ctx, { kind: 'shell', command: input.tool_input?.command || '' })),
  PostToolUse: afterCall,
  Stop: (ctx, input) => engine.turnEnd(ctx, { quiet: input.stop_hook_active === true, reply: input.last_assistant_message }),
  SubagentStart: (ctx) => engine.helperStart(ctx, { loads: true }),
};

/** @param {string} event @param {Result|null} r @param {string|null} instead the command to run in place of the call's @returns {HookOutput|null} */
function render(event, r, instead) {
  const of = (/** @type {object} */ more) => ({ hookSpecificOutput: { hookEventName: event, ...more } });
  // `ask` must never be sent: Codex doesn't know it, and runs the call.
  if (r?.deny || r?.ask) return of({ permissionDecision: 'deny', permissionDecisionReason: r.deny || r.ask });
  const notice = r?.notice ? { systemMessage: r.notice } : {};
  if (r?.block) return { decision: 'block', reason: r.block, ...notice };
  const more = { ...(r?.context ? { additionalContext: r.context } : {}), ...(instead ? { permissionDecision: 'allow', updatedInput: { command: instead } } : {}) };
  return Object.keys(more).length ? { ...of(more), ...notice } : r?.notice ? notice : null;
}

/** Run one event's handler; the hook JSON, or null. @param {string} event @param {HookInput} input @param {Env} [env] @returns {HookOutput|null} */
export function handle(event, input, env = process.env) {
  const handler = handlers[event];
  if (!handler || input.tool_target_is_remote || env.SUTARTA_JUDGING) return null;
  const call = input.tool_name === 'Bash' ? input.tool_input?.command : undefined;
  if (event === 'PostToolUse' && call) input.tool_input = { command: asWritten(call) };
  // Codex starts a hook in the session's folder; the input's cwd is the call's.
  const dir = process.cwd(), host = createHost({ env, transcriptPath: input.transcript_path || null });
  const ctx = engine.context(host, { cwd: input.cwd || dir, dir, sessionId: input.session_id || null, turnId: input.turn_id || null, helper: input.agent_id || null });
  const r = handler(ctx, input);
  engine.after(ctx);
  const runs = event === 'PreToolUse' && call !== undefined && !input.review_only && !r?.deny && !r?.ask;
  return render(event, r, runs ? inPlaceOf(ctx, call, !!r?.allow) : null);
}

/** @param {string[]} args */
export async function main([event]) {
  /** @type {HookOutput|null} */
  let out;
  try { out = handle(event, JSON.parse(fs.readFileSync(0, 'utf8') || '{}')); } catch (e) {
    if (event !== 'PreToolUse') throw e; // said on stderr; the session goes on
    // A call that could not be checked doesn't run.
    out = render(event, { deny: `sutarta: this call could not be checked (${messageOf(e)}), so it didn't run. Tell the person: they can turn sutarta's hooks off with /hooks.` }, null);
  }
  if (out) process.stdout.write(JSON.stringify(out));
  return 0;
}
