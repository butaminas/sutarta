// Drives the fake agent CLI (host.mjs, run.mjs). The interface is described in ../drivers.mjs.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO, tmpdir, inTerminal } from '../../helpers.mjs';

const RUN = path.join(REPO, 'tests/contract/fake/run.mjs');
const BIN = path.join(REPO, 'tests/contract/fake/bin'); // where the agent's shell finds the sutarta command
const node = (args, opts) => spawnSync(process.execPath, [RUN, ...args], { encoding: 'utf8', ...opts });

// The engine's own answer, in the words the tests use. One they have no word for is an error, not silence.
function said({ deny = '', ask = '', command, allow = '', context = '', notice = '', ...rest }) {
  assert.deepEqual(rest, {}, 'an answer the contract has no word for');
  assert.equal(command !== undefined, !!ask, 'the call is changed only for the approval to go with it');
  return { refused: deny, asks: ask, allowed: allow, context, notice, sentBack: '' };
}

// What this CLI's tools would report for a call. (noBefore: a CLI that doesn't give a file's text before and after.)
function native(root, c, noBefore) {
  if (c.shell !== undefined) return { kind: 'shell', command: c.shell };
  const file = path.resolve(root, c.file);
  if (c.read) return { kind: 'read', file };
  if (noBefore) return { kind: 'write', file, text: c.content ?? c.to };
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (c.content !== undefined) return { kind: 'write', file, edit: { before, after: c.content }, text: c.content };
  return { kind: 'write', file, edit: before.includes(c.from) ? { before, after: before.replace(c.from, () => c.to) } : null, text: c.to };
}

const fake = {
  name: 'fake',
  can: ['allow', 'judge', 'helpers', 'read'],
  remember: 'remember command',
  mainFile: 'AGENTS.md',
  session(root, { data = tmpdir(), env = {}, judge = '', noBefore = false } = {}) {
    const id = crypto.randomUUID(), handOff = path.join(tmpdir(), 'handoff.json');
    const asks = this.can.includes('ask') ? '1' : '';
    const all = { ...process.env, ...env, FAKE_DATA: data, FAKE_HANDOFF: handOff, FAKE_JUDGE: judge, FAKE_ASKS: asks };
    let turn = null, approval = null;
    const send = (event, more = {}) => {
      const r = node(['event'], { cwd: root, env: all, input: JSON.stringify({ event, cwd: root, session: id, turn, ...more }) });
      assert.equal(r.status, 0, r.stderr);
      const answer = JSON.parse(r.stdout);
      if (event === 'before') approval = answer.ask ? answer.command : null;
      return said(answer);
    };
    const handed = () => JSON.parse(fs.readFileSync(handOff, 'utf8'));
    const inShell = () => ({ ...process.env, ...env, FAKE_ASKS: asks, PATH: BIN + path.delimiter + process.env.PATH, ...handed() });
    const agentShell = (line) => spawnSync('sh', ['-c', line], { cwd: root, encoding: 'utf8', env: inShell() });
    const first = send('start', { source: 'startup' });
    return {
      root, data, first, agentShell,
      starts: (source = 'startup') => send('start', { source }),
      says(text) { turn = crypto.randomUUID(); return send('message', { text }); },
      tries: (call, helper = null) => send('before', { call: native(root, call, noBefore), helper }),
      did: (call, output = '', helper = null) => send('after', { call: { ...native(root, call, noBefore), output }, helper }),
      failed: (command, error) => send('failed', { call: { kind: 'shell', command, error } }),
      ends: ({ scheduled = [] } = {}) => send('end', { scheduled }),
      approval: () => approval,
      handed,
      agentRuns: (args, approved) => (approved ? agentShell(approval) : node(['cli', ...args], { cwd: root, env: inShell() })),
      personRuns: (...args) => node(['cli', ...args], { cwd: root, env: { ...process.env, ...env, FAKE_ASKS: asks, SUTARTA_HOST: 'fake', SUTARTA_DATA: data, ...inTerminal() }, ...(args[0] === 'trust' ? { input: 'yes\n' } : {}) }),
    };
  },
};
export default fake;
/** The same CLI, able to put a question to the person: for the tests about their approval. */
export const asking = { ...fake, name: 'fake, asking', can: [...fake.can, 'ask'] };
