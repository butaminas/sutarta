// Drive the plugin's hooks and sutarta the way Claude Code does, without a model.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { needsPerson, parseArgs } from '../../../core/args.js';
import { REPO, PLUGIN, tmpdir } from '../../helpers.mjs';

export function project() {
  const d = tmpdir();
  fs.cpSync(path.join(REPO, 'tests/fixtures/shared-app'), d, { recursive: true });
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Dev One', GIT_AUTHOR_EMAIL: 'd@x.invalid', GIT_COMMITTER_NAME: 'Dev One', GIT_COMMITTER_EMAIL: 'd@x.invalid' };
  const g = (...a) => execFileSync('git', a, { cwd: d, env, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  g('init', '-q', '-b', 'main'); g('config', 'user.name', 'Dev One'); g('add', '-A'); g('commit', '-qm', 'init');
  return d;
}

export function hook(event, input, env) {
  const r = spawnSync('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), event], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

// Simulate the person approving an ask. Pass the updated command's
// assignment to the real CLI. A refused or missing
// hook result leaves the CLI to enforce the boundary independently.
export function toolEnv(base, pid, args, env) {
  const { pos } = parseArgs(args);
  if (!needsPerson(pos[0], pos[1])) return {};
  const quote = (arg) => "'" + arg.replaceAll("'", "'\\''") + "'";
  const command = ['sutarta', args[0], ...args.slice(1).map(quote)].join(' ');
  const out = hook('PreToolUse', { ...base, prompt_id: pid, tool_name: 'Bash', tool_use_id: crypto.randomUUID(), tool_input: { command } }, env);
  const token = /^SUTARTA_TOKEN=(\S+) /.exec(out?.hookSpecificOutput?.updatedInput?.command)?.[1];
  return { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: base.session_id, SUTARTA_TOKEN: token };
}

export function session(root, data = tmpdir(), extra = {}) {
  const env = { CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: root, CLAUDE_ENV_FILE: path.join(tmpdir(), 'env'), ...extra };
  const sid = crypto.randomUUID();
  // The transcript sits in Claude Code's config folder (a test may give one: CLAUDE_CONFIG_DIR).
  const base = { session_id: sid, cwd: root, transcript_path: path.join(extra.CLAUDE_CONFIG_DIR || tmpdir(), 'projects/x', sid + '.jsonl') };
  if (extra.SUTARTA_TRANSCRIPT) base.transcript_path = extra.SUTARTA_TRANSCRIPT;
  const first = hook('SessionStart', { ...base, source: 'startup' }, env);
  let pid;
  function user(text) {
    fs.mkdirSync(path.dirname(base.transcript_path), { recursive: true });
    fs.appendFileSync(base.transcript_path, JSON.stringify({ type: 'user', sessionId: sid, promptId: pid, message: { role: 'user', content: text } }) + '\n');
  }
  function prompt(text) {
    pid = crypto.randomUUID();
    user(text);
    return hook('UserPromptSubmit', { ...base, prompt: text, prompt_id: pid }, env);
  }
  return {
    data, env, base, prompt, say: prompt,
    toolEnv: (args) => toolEnv(base, pid, args, env),
    pre(tool, input) { return hook('PreToolUse', { ...base, prompt_id: pid, tool_use_id: crypto.randomUUID(), tool_name: tool, tool_input: input }, env); },
    post(tool, input, response = {}) { return hook('PostToolUse', { ...base, prompt_id: pid, tool_name: tool, tool_input: input, tool_response: response }, env); },
    fail(command, error) { return hook('PostToolUseFailure', { ...base, prompt_id: pid, tool_name: 'Bash', tool_input: { command }, error }, env); },
    first, // what the first SessionStart (made here) returned
    start() { return hook('SessionStart', { ...base, source: 'startup' }, env); },
    stop(active = false, reply = undefined) { return hook('Stop', { ...base, prompt_id: pid, stop_hook_active: active, ...(reply ? { last_assistant_message: reply } : {}) }, env); },
    unapproved(...args) {
      return spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8',
        env: { ...process.env, ...extra, CLAUDECODE: '1', SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: sid } });
    },
    sutarta(...args) {
      // Supply the fixture's stated reason. Tests of what was actually said provide
      // their own transcript (including an explicitly missing one), which we never supplement.
      const fixture = !Object.hasOwn(extra, 'SUTARTA_TRANSCRIPT');
      const reason = fixture && ['remember', 'place'].includes(args[0]) && args.includes('--why') && args[args.indexOf('--why') + 1];
      if (fixture && !pid && ['place', 'remember', 'end', 'move', 'shared', 'team'].includes(args[0])) prompt('Continue.');
      if (reason && reason !== 'none') user(reason);
      const r = spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...extra, ...toolEnv(base, pid, args, env), SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: sid, SUTARTA_TRANSCRIPT: base.transcript_path } });
      return r;
    },
  };
}

export const denied = (o) => o?.hookSpecificOutput?.permissionDecision === 'deny';
export const write = (root, rel, content) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), content); };
export const ctxOf = (o) => o?.hookSpecificOutput?.additionalContext || '';
// The end-of-turn question: Stop's non-error feedback (additionalContext), never a decision "block".
export const nudgeOf = (o) => (o && o.decision === undefined && o.hookSpecificOutput?.hookEventName === 'Stop' ? o.hookSpecificOutput.additionalContext || '' : '');
export const asked = (o) => nudgeOf(o) !== '';
export const reasonOf = (o) => o?.hookSpecificOutput?.permissionDecisionReason || '';
export const git = (root, ...a) => execFileSync('git', a, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_AUTHOR_NAME: 'Dev One', GIT_AUTHOR_EMAIL: 'd@x.invalid', GIT_COMMITTER_NAME: 'Dev One', GIT_COMMITTER_EMAIL: 'd@x.invalid' } }).toString();

// As at a later session start: every git room's last fetch and last sync attempt look eleven minutes
// old (a start within 90 s of the last attempt doesn't sync).
export function later(data) {
  const root = path.join(data, 'shared');
  if (!fs.existsSync(root)) return;
  const old = new Date(Date.now() - 11 * 60 * 1000);
  for (const id of fs.readdirSync(root)) for (const f of [path.join(root, id, 'repo/.git/FETCH_HEAD'), path.join(root, id, 'attempt')]) if (fs.existsSync(f)) fs.utimesSync(f, old, old);
}

// Wait until the background judge has answered for this session's current turn (its verdict is in the
// session file), so a test never races a detached process. The judge counts before it writes the verdict.
export function judged(s, ms = 10000) {
  const find = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { const r = find(p); if (r) return r; } else if (e.name === `${s.base.session_id}.json`) return p; } return null; };
  const until = Date.now() + ms;
  for (;;) {
    const f = find(s.data);
    if (f && fs.readFileSync(f, 'utf8').includes('"verdict"')) return true;
    if (Date.now() > until) return false;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
}

// A `claude` on PATH that saves options as `claude plugin configure <id> --values-stdin` does (mode
// 'old': a version without that command).
export function fakeClaude(mode = 'new') {
  const bin = tmpdir();
  const js = path.join(bin, 'claude.mjs');
  fs.writeFileSync(js, `import fs from 'node:fs'; import path from 'node:path';
const [p, sub, id, flag] = process.argv.slice(2);
if (${JSON.stringify(mode)} === 'old') { console.error("error: unknown command 'configure'"); process.exit(1); }
if (p !== 'plugin' || sub !== 'configure' || flag !== '--values-stdin') process.exit(9);
const f = path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json');
let s = {}; try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
s.pluginConfigs = s.pluginConfigs || {}; const e = s.pluginConfigs[id] = s.pluginConfigs[id] || {};
e.options = { ...e.options, ...JSON.parse(fs.readFileSync(0, 'utf8')) };
fs.writeFileSync(f, JSON.stringify(s));
`);
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`, { mode: 0o755 });
  return bin;
}
