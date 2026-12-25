// The contract itself: docs/adapters.md, the fake host and the list of adapters say the same.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from '../helpers.mjs';
import { HOSTS, KNOWN_HOSTS, loadHost } from '../../adapters/index.js';
import { drivers } from './drivers.mjs';
import { createHost } from './fake/host.mjs';

const read = (f) => fs.readFileSync(path.join(REPO, f), 'utf8');
// The members of the Host type in core/host.js: `name`, or `[name]` when optional.
const host = read('core/host.js').split('@typedef {object} Host\n')[1].split('*/')[0];
const members = [...host.matchAll(/^ \* @property \{.*\} +(\[?)(\w+)\]?(?= |$)/gm)].map((m) => ({ name: m[2], optional: !!m[1] }));
const required = members.filter((m) => !m.optional).map((m) => m.name).sort();
const optional = members.filter((m) => m.optional).map((m) => m.name).sort();

test('the fake host has every required member and no optional one', () => {
  assert.equal(members.length, host.match(/@property/g).length, 'every member was read');
  assert.deepEqual(Object.keys(createHost({ env: {} })).sort(), required);
});

test('docs/adapters.md names every member, each under its own heading', () => {
  const doc = read('docs/adapters.md');
  const named = (heading) => new Set([...doc.split(`## ${heading}\n`)[1].split('\n## ')[0].matchAll(/`(\w+)`/g)].map((m) => m[1]));
  const must = named('What `createHost` must give'), may = named('What it may leave out');
  assert.deepEqual(required.filter((m) => !must.has(m)), []);
  assert.deepEqual(optional.filter((m) => !may.has(m)), []);
  assert.deepEqual(optional.filter((m) => must.has(m)), [], 'optional, but listed as required');
});

test('a host that is no adapter is said to be unknown, also one with the name of something every object has', async () => {
  for (const name of ['nobody', '__proto__', 'constructor', 'toString']) await assert.rejects(loadHost(name), /unknown host .*known: claude-code, codex, pi/, name);
});

test('every registered adapter has a hook, a host by its own name, and a driver the contract tests run on', async () => {
  for (const name of Object.keys(HOSTS)) {
    assert.ok(fs.existsSync(path.join(REPO, 'adapters', name, 'hook.js')), `adapters/${name}/hook.js`);
    const made = (await loadHost(name)).createHost({ env: {} });
    assert.equal(made.name, name);
    assert.match(HOSTS[name].mark, /^[A-Z_]+$/, `${name}: the variable its agent's commands have`);
    assert.deepEqual(made.knownHosts, KNOWN_HOSTS, `${name}: --for takes every known agent`);
    assert.ok(drivers.some((d) => d.name === name), `tests/adapters/${name}/driver.mjs`);
  }
  const ci = fs.readFileSync(path.join(REPO, '.github/workflows/test.yml'), 'utf8');
  for (const { name } of drivers) assert.match(ci, new RegExp(`tests: \\[.*contract ${name}\\b`), `CI runs them on ${name}`);
});
