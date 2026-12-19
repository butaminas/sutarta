// @ts-check
// Claude Code's hooks (hooks.json → run.sh → core/entry.cjs hook claude-code <event>). One Node start
// per event: read the hook input, run the engine (core/session.js), print the JSON Claude Code reads.
// A handler error never reaches the session (entry.cjs exits 0 for hooks).
import path from 'node:path';
import * as engine from '../../core/session.js';
import { createHost, coreEnv } from './host.js';
import { beforeCall, afterCall, failedCall } from './tools.js';
import { appendTrace } from '../../core/store.js';
import { sayJson } from '../../core/out.js';
import { teamConfig } from '../../core/team.js';
import { noteTime } from '../../core/stats.js';

/** @import { Ctx } from '../../core/session.js' */
/** @import { Result } from '../../core/enforce.js' */
/** @import { Env } from '../../core/host.js' */
/** @import { ToolInput, ToolResponse } from './tools.js' */
/**
 * The JSON Claude Code gives a hook on stdin (the fields read here; each event has its own).
 * @typedef {object} HookInput
 * @property {string} [cwd]
 * @property {string} [session_id]
 * @property {string} [prompt_id]          the turn
 * @property {string} [transcript_path]
 * @property {string} [source]             SessionStart: startup, resume, clear or compact
 * @property {string} [prompt]             UserPromptSubmit
 * @property {string} [tool_name]
 * @property {string} [tool_use_id]
 * @property {ToolInput} [tool_input]
 * @property {ToolResponse|null} [tool_response]
 * @property {string} [error]              PostToolUseFailure
 * @property {boolean} [is_interrupt]
 * @property {boolean} [stop_hook_active]  Stop: already sent back once
 * @property {string} [permission_mode]
 * @property {string} [last_assistant_message]  Stop
 * @property {{ prompt?: string }[]} [session_crons]  Stop: what this session scheduled (a /loop too)
 * @property {string} [agent_type]         SubagentStart
 * @property {string} [agent_id]           the helper agent, on its start and its tool calls
 */
/** What a hook prints. @typedef {{ systemMessage?: string, decision?: 'block', reason?: string, hookSpecificOutput?: { hookEventName: string, additionalContext?: string, permissionDecision?: 'deny'|'allow'|'ask', permissionDecisionReason?: string, updatedInput?: ToolInput } }} HookOutput */

async function readStdin() {
  /** @type {Buffer[]} */
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

// The engine's context for one hook input.
/** @param {HookInput} input @param {Env} [env] */
export function context(input, env = process.env) {
  const cwd = input.cwd || env.CLAUDE_PROJECT_DIR || process.cwd();
  const dir = env.CLAUDE_PROJECT_DIR || cwd;
  const host = createHost({ env, transcriptPath: input.transcript_path || null, envFile: env.CLAUDE_ENV_FILE || null });
  return engine.context(host, { cwd, dir, sessionId: input.session_id || null, turnId: input.prompt_id || null, agentId: input.agent_id || null });
}

// The engine's results as hook output.
/** @param {string} event @param {string} text @returns {HookOutput} */
const extra = (event, text) => ({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });
/** @param {string} event @param {Result|null} r @returns {HookOutput|null} */
function render(event, r) {
  if (!r) return null;
  if (r.deny) return { hookSpecificOutput: { hookEventName: event, permissionDecision: 'deny', permissionDecisionReason: r.deny } };
  if (r.ask) return { hookSpecificOutput: { hookEventName: event, permissionDecision: 'ask', permissionDecisionReason: r.ask, additionalContext: r.context } };
  if (r.allow) return { hookSpecificOutput: { hookEventName: event, permissionDecision: 'allow', permissionDecisionReason: r.allow } };
  // Stop: non-error feedback ("Stop hook says: …"); Claude keeps working and gets the text. A
  // decision: "block" would show as "Stop hook reported a problem".
  if (r.block && event === 'Stop') return { ...extra(event, r.block), ...(r.notice ? { systemMessage: r.notice } : {}) };
  if (r.block) return { decision: 'block', reason: r.block, ...(r.notice ? { systemMessage: r.notice } : {}) };
  /** @type {HookOutput} */
  const out = {};
  if (r.notice) out.systemMessage = r.notice;
  if (r.context) Object.assign(out, extra(event, r.context));
  return Object.keys(out).length ? out : null;
}

/** @type {Record<string, (ctx: Ctx, input: HookInput) => Result|null>} */
export const handlers = {
  SessionStart: (ctx, input) => engine.sessionStart(ctx, { source: input.source || null, transcriptPath: input.transcript_path || null }),
  UserPromptSubmit: (ctx, input) => engine.prompt(ctx, input.prompt || ''),
  PreToolUse: (ctx, input) => engine.beforeTool(ctx, beforeCall(input.tool_name, input.tool_input || {}, (f) => path.resolve(ctx.cwd, f)), input.tool_use_id),
  PostToolUse: (ctx, input) => engine.afterTool(ctx, afterCall(input.tool_name, input.tool_input || {}, input.tool_response)),
  PostToolUseFailure: (ctx, input) => engine.toolFailed(ctx, failedCall(input.tool_name, input.tool_input || {}, input.error, input.is_interrupt)),
  Stop: (ctx, input) => engine.turnEnd(ctx, { quiet: input.stop_hook_active === true || input.permission_mode === 'plan', reply: input.last_assistant_message, scheduled: (input.session_crons || []).flatMap((c) => (c && c.prompt ? [c.prompt] : [])) }),
  // Explore and Plan agents start without CLAUDE.md (Claude Code's docs, sub-agents).
  SubagentStart: (ctx, input) => engine.helperStart(ctx, { loads: !/^(?:Explore|Plan)$/.test(input.agent_type || '') }),
};

// Run one event's handler on a parsed input; the hook JSON, or null.
/** @param {string} event @param {HookInput} input @param {Env} [env] */
export async function handle(event, input, env = process.env) {
  const handler = handlers[event];
  if (!handler || env.SUTARTA_JUDGING) return null; // inside the background check's own Claude: nothing to do
  const ctx = context(input, env);
  const result = await handler(ctx, input);
  engine.after(ctx);
  let out = render(event, result);
  if (result?.token && input.tool_input?.command) {
    // Claude shows the updated command for 'ask' and executes it only on
    // approval. Never put the token in the reason or additional context.
    out ??= {};
    const specific = out.hookSpecificOutput ??= { hookEventName: event };
    specific.updatedInput = { ...input.tool_input, command: `SUTARTA_TOKEN=${result.token} ${input.tool_input.command}` };
  }
  // With usage stats on: how long this hook has taken, from Node's start (stats.js).
  noteTime(ctx.host.dataRoot, event === 'PreToolUse' || event === 'PostToolUse' ? `${event}:${String(input.tool_name || '').replace(/[^A-Za-z]/g, '').slice(0, 20)}` : event, performance.now());
  return out;
}

/** @param {string[]} args */
export async function main([event, fast]) {
  const raw = await readStdin();
  /** @type {HookInput} */
  let input = {};
  try { input = raw.trim() ? JSON.parse(raw) : {}; } catch { return 0; }
  // run.sh answered this call without the engine and SUTARTA_TRACE is set: only its line is wanted.
  if (fast === 'fast') { trace(event, input, null, 0, true); return 0; }
  const t0 = process.hrtime.bigint();
  const out = await handle(event, input);
  if (out) sayJson(out, { echo: ['updatedInput'] });
  if (process.env.SUTARTA_TRACE) trace(event, input, out, Number(process.hrtime.bigint() - t0) / 1e6);
  return 0;
}

// SUTARTA_TRACE=<file>: one line per hook (event, tool, ms in the engine, the shared spaces set,
// the characters put into context, why an after-hook started Node, and the input, so a run can be
// replayed through run.sh). For
// measuring only; reads (Read) that run.sh answers without Node are traced there.
/** @param {string} event @param {HookInput} input @param {HookOutput|null} out @param {number} ms @param {boolean} [fast] */
function trace(event, input, out, ms, fast = false) {
  try {
    const env = process.env;
    const where = { data: env.SUTARTA_DATA || env.CLAUDE_PLUGIN_DATA || null, root: input.cwd || null };
    const own = { transcript: input.transcript_path || null, tool_use_id: input.tool_use_id || null };
    const sent = { ...input, transcript_path: undefined, tool_use_id: undefined };
    if (fast) { appendTrace(env.SUTARTA_TRACE || '', { event, tool: input.tool_name || null, fast: true, input: sent }, own, where); return; }
    let rooms = 0;
    try { const c = teamConfig(coreEnv(env, input.transcript_path || null)); rooms = c && c.error === undefined ? c.teams.length : 0; } catch { /* none */ }
    const ctx = (out?.hookSpecificOutput?.additionalContext || '').length + (out?.systemMessage || '').length + (out?.reason || '').length + (out?.hookSpecificOutput?.permissionDecisionReason || '').length;
    appendTrace(env.SUTARTA_TRACE || '', {
      at: new Date().toISOString(), event, tool: input.tool_name || null, source: input.source || null, session: input.session_id || null,
      ms: Math.round(ms * 10) / 10, rooms, ctx, decision: out?.hookSpecificOutput?.permissionDecision || (out?.decision === 'block' ? 'block' : null),
      // Why run.sh started Node after a tool call (it skips Node when nothing needs it).
      ...(event === 'PostToolUse' ? { why: env.SUTARTA_AFTER_WHY || null } : {}),
      cwd: input.cwd || null, input: sent,
    }, own, where);
  } catch { /* tracing never breaks a hook */ }
}
