// End to end, without a model: sutarta place, then the hooks in the order Claude Code runs them.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { REPO, PLUGIN, tmpdir } from '../../helpers.mjs';
import { place, resolveWhen, resolveWho } from '../../../core/place.js';
import { createHost } from '../../../adapters/claude-code/host.js';

const host = createHost({ env: {} });

function project() {
  const d = tmpdir();
  fs.cpSync(path.join(REPO, 'tests/fixtures/shared-app'), d, { recursive: true });
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Dev One', GIT_AUTHOR_EMAIL: 'd@x.invalid', GIT_COMMITTER_NAME: 'Dev One', GIT_COMMITTER_EMAIL: 'd@x.invalid' };
  const g = (...a) => execFileSync('git', a, { cwd: d, env, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  g('init', '-q', '-b', 'main'); g('config', 'user.name', 'Dev One'); g('add', '-A'); g('commit', '-qm', 'init');
  return d;
}

function hook(event, input, env) {
  const r = spawnSync('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), event], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout) : null;
}

function session(root) {
  const data = tmpdir();
  const env = { CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: root, CLAUDE_ENV_FILE: path.join(tmpdir(), 'env') };
  const sid = crypto.randomUUID();
  const base = { session_id: sid, cwd: root, transcript_path: path.join(tmpdir(), 'projects/x', sid + '.jsonl') };
  hook('SessionStart', { ...base, source: 'startup' }, env);
  let pid;
  return {
    data, env, base,
    prompt(text) { pid = crypto.randomUUID(); return hook('UserPromptSubmit', { ...base, prompt: text, prompt_id: pid }, env); },
    pre(tool, input) { return hook('PreToolUse', { ...base, prompt_id: pid, tool_name: tool, tool_input: input }, env); },
    post(tool, input) { return hook('PostToolUse', { ...base, prompt_id: pid, tool_name: tool, tool_input: input, tool_response: {} }, env); },
    stop(active = false) { return hook('Stop', { ...base, prompt_id: pid, stop_hook_active: active }, env); },
    sutarta(...args) {
      const r = spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: sid } });
      return r;
    },
  };
}

const denied = (o) => o?.hookSpecificOutput?.permissionDecision === 'deny';
const write = (root, rel, content) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), content); };

test('when and who', () => {
  const now = new Date(2026, 11, 5, 15, 0); // a Saturday
  assert.equal(resolveWhen('yesterday', now), '2026-12-04');
  assert.equal(resolveWhen('3 days ago', now), '2026-12-02');
  assert.equal(resolveWhen('monday', now), '2026-11-30');
  assert.equal(resolveWhen('last saturday', now), '2026-11-28');
  assert.equal(resolveWhen('2026-12-24', now), null);
  assert.equal(resolveWhen('recently', now), null);
  const root = project();
  assert.equal(resolveWho('Ana, me', root), 'Ana and Dev One');
  assert.equal(resolveWho('Ana & Ben and I', root), 'Ana, Ben and Dev One');
});

test('place: a folder rule gets its own scoped file; the same rule again is a replace', () => {
  const root = project();
  const opt = { kind: 'decision', text: 'No new axios calls in the UI: use fetch with authHeaders()', who: 'Ana, me', when: 'yesterday', why: 'dependency audit' };
  assert.throws(() => place(opt, { root, host }), /names the folder ui\//);
  const r = place({ ...opt, where: 'ui' }, { root, host });
  assert.equal(r.target, '.claude/rules/ui.md');
  assert.match(r.text, /paths:\n {2}- "ui\/\*\*"/);
  assert.match(r.line, /^- No new axios calls in the UI: use fetch with authHeaders\(\) — Ana and Dev One, \d{4}-\d{2}-\d{2}: dependency audit$/);
  write(root, '.claude/rules/ui.md', `---\npaths:\n  - "ui/**"\n---\n\n${r.line}\n`);
  const again = place({ ...opt, text: 'No new axios calls in the UI: use plain fetch with authHeaders() instead', where: 'ui' }, { root, host });
  assert.match(again.text, /Line 6 is an earlier version/);
});

test('place: a project-wide convention goes under the conventions heading; a reversal replaces it', () => {
  const root = project();
  const first = place({ kind: 'convention', text: 'Commit messages are Conventional Commits without a scope, like fix: ...', who: 'me', why: 'none', where: 'all' }, { root, host });
  assert.match(first.text, /after line 18, the last bullet under "## Conventions"/);
  assert.match(first.line, /like fix: \.\.\. — Dev One, \d{4}-\d{2}-\d{2}$/);
  const lines = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8').split('\n');
  lines.splice(18, 0, first.line);
  fs.writeFileSync(path.join(root, 'CLAUDE.md'), lines.join('\n'));
  const second = place({ kind: 'convention', text: 'Commit messages are Conventional Commits with a scope, like fix(api): ...', who: 'Ana', why: 'the release tool groups by scope', where: 'all' }, { root, host });
  assert.match(second.text, /Line 19 is an earlier version/);
});

test('place refuses a temporary rule, a task rule and a secret', () => {
  const root = project();
  const base = { kind: 'convention', who: 'me', why: 'none', where: 'all' };
  assert.throws(() => place({ ...base, text: "Don't touch the footer until the redesign is merged" }, { root, host }), (e) => e.code === 4);
  assert.throws(() => place({ ...base, text: 'For every release, create an annotated tag' }, { root, host }), (e) => e.code === 4);
  assert.ok(place({ ...base, text: 'For every release, create an annotated tag', 'as-is': true }, { root, host }));
  assert.throws(() => place({ ...base, text: 'Use the token ghp_' + 'a'.repeat(10) + '1234567890ABCDEFGHIJ' }, { root, host }), (e) => e.code === 3);
});

test('guards: auto memory twin is refused once after a strong cue, firmly after recording', () => {
  const root = project();
  const s = session(root);
  const mem = path.join(path.dirname(s.base.transcript_path), 'memory', 'axios.md');
  s.prompt('We agreed: no new axios calls in the UI.');
  const w = { file_path: mem, content: '---\nname: no-axios\n---\nNo new axios calls in the UI.\n' };
  assert.ok(denied(s.pre('Write', w)));
  assert.equal(s.pre('Write', w), null);
  s.post('Write', { file_path: path.join(root, '.claude/rules/ui.md') });
  assert.match(s.pre('Write', w).hookSpecificOutput.permissionDecisionReason, /already recorded in this turn/);
});

test('sutarta commands are approved without a prompt; anything with a pipe or substitution is not', () => {
  const root = project();
  const s = session(root);
  assert.equal(s.pre('Bash', { command: "sutarta place --kind decision --text 'Use fetch' --who me --why none --where ui" }).hookSpecificOutput.permissionDecision, 'allow');
  assert.equal(s.pre('Bash', { command: 'sutarta list; rm -rf /' }), null);
  assert.equal(s.pre('Bash', { command: 'sutarta list $(whoami)' }), null);
});
