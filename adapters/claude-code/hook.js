// Claude Code's hooks (hooks.json → run.sh → core/entry.cjs hook claude-code <event>). One Node start
// per event: read the hook input, run the engine (core/session.js), print the JSON Claude Code reads.
// A handler error never reaches the session (entry.cjs exits 0 for hooks).
import path from 'node:path';
import * as engine from '../../core/session.js';
import { createHost } from './host.js';
import { beforeCall, afterCall, failedCall } from './tools.js';

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

// The engine's context for one hook input.
export function context(input, env = process.env) {
  const cwd = input.cwd || env.CLAUDE_PROJECT_DIR || process.cwd();
  const dir = env.CLAUDE_PROJECT_DIR || cwd;
  const host = createHost({ env, transcriptPath: input.transcript_path || null, envFile: env.CLAUDE_ENV_FILE || null });
  return engine.context(host, { cwd, dir, sessionId: input.session_id || null, turnId: input.prompt_id || null });
}

// The engine's results as hook output.
const extra = (event, text) => ({ hookSpecificOutput: { hookEventName: event, additionalContext: text } });
function render(event, r) {
  if (!r) return null;
  if (r.deny) return { hookSpecificOutput: { hookEventName: event, permissionDecision: 'deny', permissionDecisionReason: r.deny } };
  if (r.allow) return { hookSpecificOutput: { hookEventName: event, permissionDecision: 'allow', permissionDecisionReason: r.allow } };
  if (r.block) return { decision: 'block', reason: r.block };
  const out = {};
  if (r.notice) out.systemMessage = r.notice;
  if (r.context) Object.assign(out, extra(event, r.context));
  return Object.keys(out).length ? out : null;
}

export const handlers = {
  SessionStart: (ctx, input) => engine.sessionStart(ctx, { source: input.source || null }),
  UserPromptSubmit: (ctx, input) => engine.prompt(ctx, input.prompt),
  PreToolUse: (ctx, input) => engine.beforeTool(ctx, beforeCall(input.tool_name, input.tool_input || {}, (f) => path.resolve(ctx.cwd, f))),
  PostToolUse: (ctx, input) => engine.afterTool(ctx, afterCall(input.tool_name, input.tool_input || {}, input.tool_response)),
  PostToolUseFailure: (ctx, input) => engine.toolFailed(ctx, failedCall(input.tool_name, input.tool_input || {}, input.error, input.is_interrupt)),
  Stop: (ctx, input) => engine.turnEnd(ctx, { quiet: input.stop_hook_active === true || input.permission_mode === 'plan' }),
};

// Run one event's handler on a parsed input; the hook JSON, or null.
export async function handle(event, input, env = process.env) {
  const handler = handlers[event];
  if (!handler) return null;
  return render(event, await handler(context(input, env), input));
}

export async function main([event]) {
  const raw = await readStdin();
  let input = {};
  try { input = raw.trim() ? JSON.parse(raw) : {}; } catch { return 0; }
  const out = await handle(event, input);
  if (out) process.stdout.write(JSON.stringify(out));
  return 0;
}
