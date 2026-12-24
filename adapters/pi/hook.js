// @ts-check
// pi's events, each in a process of its own (extension.js → core/entry.cjs hook pi <event>): read what the extension
// sent, run the engine (core/session.js), print the answer as JSON. {}: nothing to say. No answer is a failure.
import fs from 'node:fs';
import * as engine from '../../core/session.js';
import { createHost } from './host.js';
import { callOf } from './tools.js';

/** @import { Ctx } from '../../core/session.js' */
/** @import { Result } from '../../core/enforce.js' */
/** @import { Env } from '../../core/host.js' */
/** @import { ToolInput } from './tools.js' */
/**
 * What the extension sends.
 * @typedef {object} HookInput
 * @property {string} session
 * @property {string|null} transcript   the session's file; not there before the first answer
 * @property {string} cwd
 * @property {string} agentDir          pi's own folder
 * @property {string} data              sutarta's folder in it
 * @property {boolean} hasUI            a person can be shown something
 * @property {string} turn              made by the extension for each message
 * @property {'startup'|'resume'|'compact'} [source]  SessionStart
 * @property {string} [prompt]          UserPromptSubmit
 * @property {boolean} [typed]          UserPromptSubmit: not another extension's, and not a run without a person
 * @property {string} [tool]            a call's
 * @property {ToolInput} [input]
 * @property {string} [printed]         PostToolUse
 * @property {boolean} [isError]
 * @property {number|null} [code]       a shell command's exit code; none after a timeout or Esc
 */
/** @typedef {{ refused?: string, context?: string, notice?: string, env?: Record<string, string> }} HookOutput */

/** @param {Ctx} ctx @param {HookInput} input @returns {Result|null} */
function before(ctx, input) {
  const call = callOf(input.tool, input.input, ctx.cwd), said = engine.beforeTool(ctx, call);
  if (said?.deny || said?.ask || !call.file) return said;
  // Folder instructions, as the engine gives them for a shell command.
  const { host, store, sessionId: sid, project } = ctx, had = (sid && store.getSession(sid).scoped) || [];
  const due = host.scoped?.due(`cat '${call.file}'`, { root: project.root, cwd: ctx.cwd, told: had }) || [];
  if (!due.length) return said;
  if (sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.scoped = [...new Set([...(cur.scoped || []), ...due.map((d) => d.file)])]; });
  return { ...said, context: [said?.context, host.scoped?.text(due)].filter(Boolean).join('\n') };
}

/** @param {Ctx} ctx @param {HookInput} input @returns {Result|null} */
function after(ctx, { tool, input, printed = '', isError, code }) {
  const call = callOf(tool, input, ctx.cwd);
  if (call.kind !== 'shell') return isError ? null : engine.afterTool(ctx, { kind: call.kind, file: call.file, text: call.text });
  if (!isError) return engine.afterTool(ctx, { ...call, output: printed });
  const known = typeof code === 'number', timedOut = !known && /(?:^|\n)Command timed out after [\d.]+ seconds?\s*$/.test(printed);
  if (!known && !timedOut) return engine.toolFailed(ctx, { ...call, error: printed, interrupted: true });
  return engine.toolFailed(ctx, { ...call, error: `${timedOut ? 'Command timed out' : `Exit code ${code}`}\n${printed}` });
}

/** @type {Record<string, (ctx: Ctx, input: HookInput) => Result|null>} */
const handlers = {
  SessionStart: (ctx, input) => engine.sessionStart(ctx, { source: input.source || null }),
  UserPromptSubmit: (ctx, input) => engine.prompt(ctx, input.prompt || ''),
  PreToolUse: before,
  PostToolUse: after,
  Stop: (ctx) => engine.turnEnd(ctx),
};

/** Run one event's handler. @param {string} event @param {HookInput} input @param {Env} [env] @returns {HookOutput} */
export function handle(event, input, env = process.env) {
  const handler = handlers[event];
  if (!handler) throw new Error(`unknown event ${event}`);
  /** @type {Record<string, string>|undefined} */
  let handed;
  const host = createHost({ env, transcriptPath: input.transcript, agentDir: input.agentDir, given: input.data, hasUI: input.hasUI, typed: input.typed, hand: (vars) => { handed = vars; } });
  const ctx = engine.context(host, { cwd: input.cwd, dir: input.cwd, sessionId: input.session, turnId: input.turn });
  const r = handler(ctx, input);
  engine.after(ctx);
  // A question can't be put here (host.asks is not set): should one come all the same, the call doesn't run.
  const refused = r?.deny || r?.ask;
  return { ...(refused ? { refused } : {}), ...(!refused && r?.context ? { context: r.context } : {}), ...(r?.notice ? { notice: r.notice } : {}), ...(handed ? { env: handed } : {}) };
}

/** @param {string[]} args */
export async function main([event]) {
  process.stdout.write(JSON.stringify(handle(event, JSON.parse(fs.readFileSync(0, 'utf8')))));
  return 0;
}
