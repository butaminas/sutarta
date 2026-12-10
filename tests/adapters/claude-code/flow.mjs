// Drive the plugin's hooks and sutarta the way Claude Code does, without a model.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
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

export function session(root, data = tmpdir(), extra = {}) {
  const env = { CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: root, CLAUDE_ENV_FILE: path.join(tmpdir(), 'env'), ...extra };
  const sid = crypto.randomUUID();
  const base = { session_id: sid, cwd: root, transcript_path: path.join(tmpdir(), 'projects/x', sid + '.jsonl') };
  const first = hook('SessionStart', { ...base, source: 'startup' }, env);
  let pid;
  return {
    data, env, base,
    prompt(text) { pid = crypto.randomUUID(); return hook('UserPromptSubmit', { ...base, prompt: text, prompt_id: pid }, env); },
    pre(tool, input) { return hook('PreToolUse', { ...base, prompt_id: pid, tool_name: tool, tool_input: input }, env); },
    post(tool, input, response = {}) { return hook('PostToolUse', { ...base, prompt_id: pid, tool_name: tool, tool_input: input, tool_response: response }, env); },
    fail(command, error) { return hook('PostToolUseFailure', { ...base, prompt_id: pid, tool_name: 'Bash', tool_input: { command }, error }, env); },
    first, // what the first SessionStart (made here) returned
    start() { return hook('SessionStart', { ...base, source: 'startup' }, env); },
    stop(active = false) { return hook('Stop', { ...base, prompt_id: pid, stop_hook_active: active }, env); },
    sutarta(...args) {
      const r = spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...extra, SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: sid } });
      return r;
    },
  };
}

export const denied = (o) => o?.hookSpecificOutput?.permissionDecision === 'deny';
export const write = (root, rel, content) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), content); };
export const ctxOf = (o) => o?.hookSpecificOutput?.additionalContext || '';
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
