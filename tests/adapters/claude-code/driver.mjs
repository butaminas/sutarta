// Drives the Claude Code adapter for the contract tests: hook JSON in and out, through run.sh, and
// scripts/sutarta. The interface is described in ../../contract/drivers.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, tmpdir, inTerminal } from '../../helpers.mjs';
import { hook, session as claude } from './flow.mjs';

// A hook's JSON in the words the tests use. Anything the contract has no word for is an error, not silence.
function said(o) {
  const out = { refused: '', asks: '', allowed: '', context: '', notice: '', sentBack: '' };
  if (!o) return out;
  const { systemMessage = '', hookSpecificOutput: h = {}, ...rest } = o;
  assert.deepEqual(rest, {}, 'a hook output the contract has no word for');
  const { hookEventName, permissionDecision: decision, permissionDecisionReason: why = '', additionalContext = '', updatedInput, ...more } = h;
  assert.deepEqual(more, {}, 'a hook output the contract has no word for');
  out.notice = systemMessage;
  if (decision !== undefined) {
    const word = { deny: 'refused', ask: 'asks', allow: 'allowed' }[decision];
    assert.ok(word && why, `a decision the contract has no word for, or no reason: ${decision}`);
    out[word] = why;
  }
  assert.equal(updatedInput !== undefined, decision === 'ask', 'the call is changed only for the approval to go with it');
  out[hookEventName === 'Stop' ? 'sentBack' : 'context'] = additionalContext;
  return out;
}

const native = (root, c) => {
  if (c.shell !== undefined) return ['Bash', { command: c.shell }];
  const file_path = path.resolve(root, c.file);
  if (c.read) return ['Read', { file_path }];
  return c.content !== undefined ? ['Write', { file_path, content: c.content }] : ['Edit', { file_path, old_string: c.from, new_string: c.to }];
};

export default {
  name: 'claude-code',
  can: ['ask', 'allow', 'judge', 'sweep', 'helpers', 'read', 'heard'],
  remember: 'sutarta:remember skill',
  mainFile: 'CLAUDE.md',
  session(root, { data = tmpdir(), env = {}, judge = 'off', writes = false } = {}) { // writes: the messages stand in the transcript too
    const extra = { SUTARTA_JUDGE: judge, ...env };
    const s = claude(root, data, extra);
    let approval = null; // the command a yes to the last question runs
    const handed = () => Object.fromEntries([...fs.readFileSync(s.env.CLAUDE_ENV_FILE, 'utf8').matchAll(/^export (SUTARTA_\w+)='(.*)'$/gm)].map((m) => [m[1], m[2].replaceAll("'\\''", "'")]));
    const by = (helper) => (helper ? { agent_id: helper, agent_type: 'general-purpose' } : {});
    return {
      root, data, first: said(s.first),
      transcript: s.base.transcript_path, // where the hooks read the person's messages
      starts: (source = 'startup') => said(hook('SessionStart', { ...s.base, source }, s.env)),
      says(text) {
        if (writes) { fs.mkdirSync(path.dirname(s.base.transcript_path), { recursive: true }); fs.appendFileSync(s.base.transcript_path, `${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`); }
        return said(s.prompt(text));
      },
      tries(call, helper) {
        const o = s.pre(...native(root, call), by(helper));
        approval = o?.hookSpecificOutput?.permissionDecision === 'ask' ? o.hookSpecificOutput.updatedInput.command : null;
        return said(o);
      },
      did: (call, output = '', helper = null) => said(s.post(...native(root, call), call.shell === undefined ? {} : { stdout: output, stderr: '' }, by(helper))),
      failed: (command, error) => said(s.fail(command, error)),
      ends: ({ scheduled = [] } = {}) => said(s.stop(scheduled.length ? { session_crons: scheduled.map((prompt) => ({ prompt })) } : {})),
      approval: () => approval,
      // What Claude Code's Bash tool gets from the file the session start wrote.
      handed,
      agentShell: (line) => s.line(line, handed()),
      agentRuns: (args, approved) => (approved ? s.line(approval, handed()) : s.bare(args, handed())),
      personRuns: (...args) => spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...extra, SUTARTA_HOST: 'claude-code', SUTARTA_DATA: data, ...inTerminal() }, ...(args[0] === 'trust' ? { input: 'yes\n' } : {}) }),
    };
  },
};
