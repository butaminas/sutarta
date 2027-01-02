// Asks sutarta's hook about one call, as the agent would, in a session of its own: no model.
//   node ask-hook.mjs <agent> <plugin folder> <cwd> <event> '{"bash": "npm test"}' | '{"edit": "file"}' | '{"source": "startup"}'
// Prints {"decision": "deny"|"ask"|"allow"|"none", "context": "…"}. Each call is a first attempt.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const [agent, plugin, cwd, event, json] = process.argv.slice(2), { session, ...what } = JSON.parse(json), id = session || `hook-check-${randomUUID()}`;
const file = what.edit && path.resolve(cwd, what.edit), from = 'invoiceFor', to = 'buildInvoice';
const run = (cmd, args, input, env = {}) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', input: JSON.stringify(input), env: { ...process.env, ...env } });
  try { return r.stdout.trim() ? JSON.parse(r.stdout) : {}; } catch { return { broken: r.stdout + r.stderr }; }
};
let out, decision, context;
if (agent === 'pi') {
  const agentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sutarta-pi-dir.'));
  const call = what.bash !== undefined ? { tool: 'bash', input: { command: what.bash } } : file ? { tool: 'edit', input: { path: file, edits: [{ oldText: from, newText: to }] } } : what;
  out = run(process.execPath, [path.join(plugin, 'core/entry.cjs'), 'hook', 'pi', event], { session: id, transcript: null, cwd, agentDir, data: process.env.SUTARTA_DATA, hasUI: true, turn: randomUUID(), ...call }, { PI_CODING_AGENT_DIR: agentDir });
  fs.rmSync(agentDir, { recursive: true, force: true });
  decision = out.refused ? 'deny' : 'none';
  context = out.refused || out.context;
} else {
  const codex = agent === 'codex';
  const patch = () => {
    const line = fs.readFileSync(file, 'utf8').split('\n').find((l) => l.includes(from)) ?? from;
    return `*** Begin Patch\n*** Update File: ${file}\n@@\n-${line}\n+${line.replace(from, to)}\n*** End Patch`;
  };
  const call = what.bash !== undefined ? { tool_name: 'Bash', tool_input: { command: what.bash } }
    : !file ? what : codex ? { tool_name: 'apply_patch', tool_input: { command: patch() } } : { tool_name: 'Edit', tool_input: { file_path: file, old_string: from, new_string: to } };
  out = run('sh', [path.join(plugin, 'adapters', agent, 'run.sh'), event], { session_id: id, cwd, hook_event_name: event, ...(codex ? { turn_id: randomUUID(), transcript_path: null, tool_use_id: randomUUID() } : {}), ...call }, codex ? {} : { CLAUDE_PROJECT_DIR: cwd });
  const h = out.hookSpecificOutput || {};
  decision = h.permissionDecision || 'none';
  context = h.permissionDecisionReason || h.additionalContext;
}
console.log(JSON.stringify({ decision, context: context || '', ...(out.broken ? { broken: out.broken } : {}) }));
