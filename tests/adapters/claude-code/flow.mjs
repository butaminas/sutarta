// Drive the plugin's hooks and sutarta the way Claude Code does, without a model.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { REPO, PLUGIN, tmpdir } from '../../helpers.mjs';
import { sensitive } from '../../../core/approval.js';

// As in a session: the plugin's scripts folder is on PATH for what Claude runs.
const onSessionPath = (plugin) => path.join(plugin, 'scripts') + path.delimiter + process.env.PATH;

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
  // The transcript sits in Claude Code's config folder (a test may give one: CLAUDE_CONFIG_DIR).
  const base = { session_id: sid, cwd: root, transcript_path: path.join(extra.CLAUDE_CONFIG_DIR || tmpdir(), 'projects/x', sid + '.jsonl') };
  // The person's messages, as the CLI reads them (a test may give its own transcript instead).
  const said = extra.SUTARTA_TRANSCRIPT || path.join(tmpdir(), 'said.jsonl');
  const say = (text) => fs.appendFileSync(said, JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n');
  const first = hook('SessionStart', { ...base, source: 'startup' }, env);
  let pid;
  const inShell = () => ({ ...process.env, PATH: onSessionPath(PLUGIN), ...extra, SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: sid, CLAUDECODE: '1' });
  return {
    data, env, base,
    prompt(text) { pid = crypto.randomUUID(); return hook('UserPromptSubmit', { ...base, prompt: text, prompt_id: pid }, env); },
    say,
    pre(tool, input, more = {}) { return hook('PreToolUse', { ...base, prompt_id: pid, tool_name: tool, tool_input: input, ...more }, env); },
    post(tool, input, response = {}, more = {}) { return hook('PostToolUse', { ...base, prompt_id: pid, tool_name: tool, tool_input: input, tool_response: response, ...more }, env); },
    fail(command, error) { return hook('PostToolUseFailure', { ...base, prompt_id: pid, tool_name: 'Bash', tool_input: { command }, error }, env); },
    first, // what the first SessionStart (made here) returned
    start() { return hook('SessionStart', { ...base, source: 'startup' }, env); },
    stop(active = false, reply = undefined, more = {}) { return hook('Stop', { ...base, prompt_id: pid, stop_hook_active: active, ...(reply ? { last_assistant_message: reply } : {}), ...more }, env); },
    // A sutarta call of Claude's. One that waits for the person goes through the hook first, and they approve it.
    sutarta(...args) {
      if (!sensitive(args)) return this.bare(args);
      const o = this.pre('Bash', { command: commandOf(args) })?.hookSpecificOutput;
      if (o?.permissionDecision === 'deny') return { status: 4, stdout: '', stderr: o.permissionDecisionReason };
      return this.bare(args, { SUTARTA_TOKEN: tokenOf(o) });
    },
    // The command alone: what runs when the hook didn't see it.
    bare(args, more = {}) {
      // Sharing needs the place in the person's own messages: named here, unless the test gives its own transcript.
      // (Only there: other commands read the transcript only when a test gives one.)
      const connecting = args[0] === 'team' && args[1] === 'connect' && !extra.SUTARTA_TRANSCRIPT;
      if (connecting) say(`Share it with the team in ${extra.SUTARTA_SHARED}`);
      const r = spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...inShell(), ...(connecting ? { SUTARTA_TRANSCRIPT: said } : {}), ...more } });
      return r;
    },
    // A line as Claude's shell runs it.
    line: (command, more = {}) => spawnSync('sh', ['-c', command], { cwd: root, encoding: 'utf8', env: { ...inShell(), ...more } }),
  };
}

export const commandOf = (args) => ['sutarta', ...args.map((a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`))].join(' ');
export const tokenOf = (o) => /^SUTARTA_TOKEN=(\S+) /.exec(o?.updatedInput?.command || '')?.[1];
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
