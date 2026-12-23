// Drives the fake agent CLI (host.mjs, run.mjs). The interface is described in ../drivers.mjs.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO, tmpdir } from '../../helpers.mjs';

const RUN = path.join(REPO, 'tests/contract/fake/run.mjs');
const node = (args, opts) => spawnSync(process.execPath, [RUN, ...args], { encoding: 'utf8', ...opts });

// The engine's own answer, in the words the tests use. One they have no word for is an error, not silence.
function said({ deny = '', ask = '', allow = '', context = '', notice = '', block = '', ...rest }) {
  assert.deepEqual(rest, {}, 'an answer the contract has no word for');
  return { refused: deny, asks: ask, allowed: allow, context, notice, sentBack: block };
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

export default {
  name: 'fake',
  can: ['allow'],
  remember: 'remember command',
  mainFile: 'AGENTS.md',
  session(root, { data = tmpdir(), env = {}, noBefore = false } = {}) {
    const id = crypto.randomUUID(), handOff = path.join(tmpdir(), 'handoff.json');
    const all = { ...process.env, ...env, SUTARTA_DATA: data, FAKE_HANDOFF: handOff };
    let turn = null;
    const send = (event, more = {}) => {
      const r = node(['event'], { cwd: root, env: all, input: JSON.stringify({ event, cwd: root, session: id, turn, ...more }) });
      assert.equal(r.status, 0, r.stderr);
      return said(JSON.parse(r.stdout));
    };
    const first = send('start', { source: 'startup' });
    return {
      root, data, first,
      starts: (source = 'startup') => send('start', { source }),
      says(text) { turn = crypto.randomUUID(); return send('message', { text }); },
      tries: (call) => send('before', { call: native(root, call, noBefore) }),
      did: (call, output = '') => send('after', { call: { ...native(root, call, noBefore), output } }),
      failed: (command, error) => send('failed', { call: { kind: 'shell', command, error } }),
      ends: ({ again = false, reply = null } = {}) => send('end', { again, reply }),
      handed: () => JSON.parse(fs.readFileSync(handOff, 'utf8')),
      agentRuns(args) { return node(['cli', ...args], { cwd: root, env: { ...process.env, ...env, ...this.handed() } }); },
      personRuns: (...args) => node(['cli', ...args], { cwd: root, env: { ...process.env, ...env, SUTARTA_HOST: 'fake', SUTARTA_DATA: data } }),
    };
  },
};
