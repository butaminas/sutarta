// The hook runner and the sutarta wrapper, run the way Claude Code runs them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { PLUGIN, tmpdir, gitRepo } from '../../helpers.mjs';
import { createHost } from '../../../adapters/claude-code/host.js';

function runHook(event, input, env) {
  return spawnSync('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), event], {
    input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, ...env },
  });
}

test('SessionStart writes the env file and the project record', () => {
  const proj = tmpdir(); gitRepo(proj);
  const data = tmpdir(), envFile = path.join(tmpdir(), 'env');
  const r = runHook('SessionStart', { session_id: 's1', cwd: proj, source: 'startup', hook_event_name: 'SessionStart' },
    { CLAUDE_PLUGIN_DATA: data, CLAUDE_ENV_FILE: envFile, CLAUDE_PROJECT_DIR: proj });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
  const env = fs.readFileSync(envFile, 'utf8');
  assert.match(env, new RegExp(`SUTARTA_DATA='${data}'`));
  assert.match(env, /SUTARTA_SESSION='s1'/);
  const projects = fs.readdirSync(path.join(data, 'projects'));
  assert.equal(projects.length, 1);
  assert.equal(fs.readFileSync(path.join(data, 'node-path'), 'utf8').trim(), fs.realpathSync(process.execPath));
});

test('the data folder is CLAUDE_PLUGIN_DATA by default, and SUTARTA_DATA overrides it', () => {
  assert.equal(createHost({ env: { CLAUDE_PLUGIN_DATA: '/p' } }).dataRoot, '/p');
  assert.equal(createHost({ env: { SUTARTA_DATA: '/s' } }).dataRoot, '/s');
  assert.equal(createHost({ env: { CLAUDE_PLUGIN_DATA: '/p', SUTARTA_DATA: '/s' } }).dataRoot, '/s');
  assert.equal(createHost({ env: {} }).dataRoot, null);
  // End to end: the hooks keep the store in SUTARTA_DATA, hand it on to the command, and leave the
  // plugin's own folder alone.
  const proj = tmpdir(); gitRepo(proj);
  const plugin = tmpdir(), mine = tmpdir(), envFile = path.join(tmpdir(), 'env');
  const r = runHook('SessionStart', { session_id: 's1', cwd: proj, source: 'startup', hook_event_name: 'SessionStart' },
    { CLAUDE_PLUGIN_DATA: plugin, SUTARTA_DATA: mine, CLAUDE_ENV_FILE: envFile, CLAUDE_PROJECT_DIR: proj });
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(envFile, 'utf8'), new RegExp(`SUTARTA_DATA='${mine}'`));
  assert.equal(fs.readdirSync(path.join(mine, 'projects')).length, 1);
  assert.deepEqual(fs.readdirSync(plugin), []);
});

test('a too-old Node is skipped for the next candidate', () => {
  const proj = tmpdir(); gitRepo(proj);
  const data = tmpdir(), bin = tmpdir();
  const old = path.join(bin, 'old-node');
  fs.writeFileSync(old, '#!/bin/sh\nexit 86\n'); fs.chmodSync(old, 0o755);
  const r = runHook('SessionStart', { session_id: 's2', cwd: proj, source: 'startup' },
    { CLAUDE_PLUGIN_DATA: data, SUTARTA_NODE: old, CLAUDE_PROJECT_DIR: proj });
  assert.equal(r.status, 0);
  assert.ok(fs.existsSync(path.join(data, 'projects')), 'a working Node ran the hook');
});

test('a broken shim (exit 126) is skipped for the next candidate', () => {
  const proj = tmpdir(); gitRepo(proj);
  const data = tmpdir(), bin = tmpdir();
  const shim = path.join(bin, 'node');
  fs.writeFileSync(shim, '#!/bin/sh\necho "No version is set" >&2\nexit 126\n'); fs.chmodSync(shim, 0o755);
  const r = runHook('SessionStart', { session_id: 's3', cwd: proj, source: 'startup' },
    { CLAUDE_PLUGIN_DATA: data, SUTARTA_NODE: shim, CLAUDE_PROJECT_DIR: proj });
  assert.equal(r.status, 0);
  assert.ok(fs.existsSync(path.join(data, 'projects')), 'a working Node ran the hook');
  const out = execFileSync(path.join(PLUGIN, 'scripts/sutarta'), ['status'], { cwd: proj, encoding: 'utf8', env: { ...process.env, SUTARTA_DATA: data, SUTARTA_NODE: shim } });
  assert.match(out, /memories: 0 active/);
});

test('a Read needs no Node at all', () => {
  const r = spawnSync('/bin/sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), 'PreToolUse'], {
    input: '{"session_id":"s","tool_name":"Read","tool_input":{"file_path":"/x"}}', encoding: 'utf8',
    env: { ...process.env, CLAUDE_PLUGIN_DATA: tmpdir(), SUTARTA_NODE: '/nonexistent', PATH: '/nonexistent' },
  });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('bad input never fails a hook', () => {
  const r = spawnSync('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), 'PreToolUse'], {
    input: 'not json', encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_DATA: tmpdir() },
  });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('sutarta status and list work from the project folder', () => {
  const proj = tmpdir(); gitRepo(proj);
  const data = tmpdir();
  const out = execFileSync(path.join(PLUGIN, 'scripts/sutarta'), ['status'], { cwd: proj, encoding: 'utf8', env: { ...process.env, SUTARTA_DATA: data } });
  assert.match(out, /memories: 0 active/);
  const list = execFileSync(path.join(PLUGIN, 'scripts/sutarta'), ['list'], { cwd: proj, encoding: 'utf8', env: { ...process.env, SUTARTA_DATA: data } });
  assert.match(list, /No memories/);
});

test('sutarta without the data folder explains itself', () => {
  const env = { ...process.env }; delete env.SUTARTA_DATA; delete env.CLAUDE_PLUGIN_DATA;
  const r = spawnSync(path.join(PLUGIN, 'scripts/sutarta'), ['list'], { encoding: 'utf8', env });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /data folder is unknown/);
});
