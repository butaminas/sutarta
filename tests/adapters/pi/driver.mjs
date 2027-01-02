// Drives the pi adapter for the contract tests: events as extension.js sends them, each to a process of its own, and the
// JSON it answers with. What the extension does with them inside pi is tested in extension.test.mjs. The interface is
// described in ../../contract/drivers.mjs.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, tmpdir, inTerminal } from '../../helpers.mjs';

const ENTRY = path.join(PLUGIN, 'core/entry.cjs');
/** Without the variables of a pi these tests are run in. */
const clean = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('PI_'))); // read each time: a test may change it

/** The call as pi's own tools take it. */
export const native = (c) => {
  if (c.shell !== undefined) return { tool: 'bash', input: { command: c.shell } };
  if (c.read) return { tool: 'read', input: { path: c.file } };
  return c.content !== undefined ? { tool: 'write', input: { path: c.file, content: c.content } } : { tool: 'edit', input: { path: c.file, edits: [{ oldText: c.from, newText: c.to }] } };
};

// Anything the contract has no word for is an error, not silence.
function said({ refused = '', context = '', notice = '', env, ...rest }) {
  assert.deepEqual(rest, {}, 'an answer the extension has no use for');
  return { refused, asks: '', allowed: '', context, notice, sentBack: '' };
}

export default {
  name: 'pi',
  can: ['read', 'heard'],
  remember: 'remember skill',
  mainFile: 'AGENTS.md',
  cannot: {
    "a prompt the agent set for later is not the person's when it comes back; typed by them it is": 'pi has no prompts for later: its agent can set none',
  },
  session(root, { data = tmpdir(), env = {}, writes = false } = {}) { // writes: the messages stand in the session file too
    const id = crypto.randomUUID(), agentDir = tmpdir();
    const transcript = path.join(agentDir, `sessions/--project--/2026-12-25T01-20-07-123Z_${id}.jsonl`);
    const outer = { ...clean(), ...env, PI_CODING_AGENT_DIR: agentDir };
    let turn = crypto.randomUUID(), handed = {};
    const line = (o) => fs.appendFileSync(transcript, JSON.stringify({ id: crypto.randomUUID().slice(0, 8), parentId: null, timestamp: new Date().toISOString(), ...o }) + '\n');
    fs.mkdirSync(path.dirname(transcript), { recursive: true });
    fs.writeFileSync(transcript, JSON.stringify({ type: 'session', version: 3, id, timestamp: new Date().toISOString(), cwd: root }) + '\n');

    const hook = (event, more = {}) => {
      const input = { session: id, transcript, cwd: root, agentDir, data, hasUI: true, turn, ...more };
      const r = spawnSync(process.execPath, [ENTRY, 'hook', 'pi', event], { cwd: root, encoding: 'utf8', input: JSON.stringify(input), env: outer });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stderr, '', event);
      return JSON.parse(r.stdout); // always an answer: none is a failure to the extension
    };
    const after = (c, isError, printed, code) => said(hook('PostToolUse', { ...native(c), printed, isError, code }));
    const starts = (source = 'startup') => { const o = hook('SessionStart', { source: source === 'clear' ? 'startup' : source }); handed = o.env || {}; return said(o); };
    // Its shell has what the extension put into pi's environment, and pi's own variables.
    const agentShell = (command) => spawnSync('sh', ['-c', command], { cwd: root, encoding: 'utf8', env: { ...outer, ...handed, PATH: `${path.join(PLUGIN, 'scripts')}:${outer.PATH}`, PI_SESSION_ID: id, PI_SESSION_FILE: transcript } });
    const words = (args) => args.map((a) => `'${a.replaceAll("'", "'\\''")}'`).join(' ');
    const first = starts();
    return {
      root, data, agentDir, first, transcript, agentShell, hook, starts,
      says(text) {
        turn = crypto.randomUUID();
        const o = said(hook('UserPromptSubmit', { prompt: text, typed: true }));
        if (writes) line({ type: 'message', message: { role: 'user', content: [{ type: 'text', text }], timestamp: Date.now() } });
        return o;
      },
      tries: (c) => said(hook('PreToolUse', native(c))),
      did: (c, printed = '') => after(c, false, printed, c.shell === undefined ? undefined : 0),
      failed(command, error) {
        const code = /^Exit code (\d+)/.exec(error)?.[1], printed = error.replace(/^Exit code \d+\n?/, '');
        // As pi's bash says it.
        return code ? after({ shell: command }, true, `${printed}\n\nCommand exited with code ${code}`, Number(code)) : after({ shell: command }, true, 'Command timed out after 120 seconds');
      },
      ends: () => said(hook('Stop')),
      approval: () => null,
      handed: () => handed,
      agentRuns: (args) => agentShell(`sutarta ${words(args)}`),
      personRuns: (...args) => spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...clean(), ...env, SUTARTA_HOST: 'pi', SUTARTA_DATA: data, ...inTerminal() }, ...(args[0] === 'trust' ? { input: 'yes\n' } : {}) }),
    };
  },
};
