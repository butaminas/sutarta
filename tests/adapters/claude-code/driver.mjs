// Drives the Claude Code adapter for the contract tests: hook JSON in and out, through run.sh, and
// scripts/sutarta. The interface is described in ../../contract/drivers.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, tmpdir } from '../../helpers.mjs';
import { hook, session as claude, tokenOf } from './flow.mjs';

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
  can: ['ask', 'allow'],
  remember: 'sutarta:remember skill',
  mainFile: 'CLAUDE.md',
  session(root, { data = tmpdir(), env = {} } = {}) {
    // The background judge is optional, so the contract is tested without it.
    const extra = { SUTARTA_JUDGE: 'off', ...env };
    const s = claude(root, data, extra);
    let approval; // what the last question to the person came with
    return {
      root, data, first: said(s.first),
      starts: (source = 'startup') => said(hook('SessionStart', { ...s.base, source }, s.env)),
      says: (text) => said(s.prompt(text)),
      tries(call) { const o = s.pre(...native(root, call)); approval = tokenOf(o?.hookSpecificOutput); return said(o); },
      did: (call, output = '') => said(s.post(...native(root, call), call.shell === undefined ? {} : { stdout: output, stderr: '' })),
      failed: (command, error) => said(s.fail(command, error)),
      ends: ({ again = false, reply } = {}) => said(s.stop(again, reply)),
      // What Claude Code's Bash tool gets from the file the session start wrote.
      handed: () => Object.fromEntries([...fs.readFileSync(s.env.CLAUDE_ENV_FILE, 'utf8').matchAll(/^export (SUTARTA_\w+)='(.*)'$/gm)].map((m) => [m[1], m[2]])),
      agentRuns: (args, approved) => s.bare(args, approved ? { SUTARTA_TOKEN: approval } : {}),
      personRuns: (...args) => spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...extra, SUTARTA_HOST: 'claude-code', SUTARTA_DATA: data } }),
    };
  },
};
