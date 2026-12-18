// Exercise the real CLI and hooks independently of the session fixture's default prompt.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gitRepo, PLUGIN, tmpdir } from '../../helpers.mjs';
import { identify } from '../../../core/project.js';
import { Store } from '../../../core/store.js';
import { hook } from './flow.mjs';

const script = path.join(PLUGIN, 'scripts/sutarta');
const hold = { kind: 'hold', repo: 'main', paths: ['backend/**'], until: 'review', decided_by: ['me'] };
const block = { kind: 'block', repo: 'main', run: ['npm run deploy'], decided_by: ['me'] };
const remember = ['remember', '--kind', 'hold', '--text', 'Leave backend alone', '--who', 'me', '--until', 'review', '--paths', 'backend/**', '--why', 'none'];

function fixture() {
  const root = tmpdir(), data = tmpdir(), dir = tmpdir(), transcript = path.join(tmpdir(), 'session.jsonl');
  gitRepo(root)('remote', 'add', 'origin', 'https://example.invalid/acme/main.git');
  fs.writeFileSync(path.join(dir, 'repos.json'), JSON.stringify({ version: 1, name: 'shared', repos: { main: { match: ['example.invalid/acme/main'] } } }));
  const env = { ...process.env, SUTARTA_DATA: data, SUTARTA_SHARED: dir, SUTARTA_PROJECT_ROOT: root, SUTARTA_JUDGE: 'off', SUTARTA_TRANSCRIPT: transcript };
  const room = new Store({ data, project: identify(root), memDir: path.join(dir, 'memories'), hostName: 'claude-code' });
  const base = { cwd: root, session_id: 's1', transcript_path: transcript };
  const start = () => hook('SessionStart', { ...base, source: 'startup' }, env);
  const append = (row) => fs.appendFileSync(transcript, JSON.stringify(row) + '\n');
  const user = (id, text, extra = {}) => append({ type: 'user', sessionId: 's1', promptId: id, message: { role: 'user', content: text }, ...extra });
  function prompt(id, text, extra) {
    user(id, text, extra);
    hook('UserPromptSubmit', { ...base, prompt_id: id, prompt: text }, env);
  }
  const pre = (id) => hook('PreToolUse', { ...base, prompt_id: id, tool_name: 'Bash', tool_input: { command: 'sutarta remember --kind hold' } }, env)?.hookSpecificOutput?.permissionDecision;
  const cli = (...args) => spawnSync(script, args, { cwd: root, env: { ...env, SUTARTA_SESSION: 's1' }, encoding: 'utf8' });
  return { root, dir, env, room, base, start, append, user, prompt, pre, cli };
}

test('session start propagates an ending only to siblings with the same host scope', () => {
  const { room, start, cli } = fixture();
  const part = (scope) => room.write({ ...hold, group: 'split', for: scope }, 'Leave backend alone').meta.id;
  const source = part(['claude-code', 'codex']), same = part(['codex', 'claude-code']), open = part(), narrower = part(['claude-code']);
  room.end(source, { by: 'backend', why: 'private review' });
  start();
  assert.equal(room.read(same).meta.status, 'ended');
  for (const id of [open, narrower]) {
    const m = room.read(id).meta;
    assert.equal(m.status, 'active');
    assert.equal(m.ended_why, undefined);
  }
  // With the restricted parts taken out of this fixture, only the public rule can explain the path.
  for (const id of [source, same, narrower]) room.remove(id);
  const why = cli('why', 'backend/index.js');
  assert.equal(why.status, 0, why.stderr);
  assert.match(why.stdout, /Leave backend alone/);
  assert.doesNotMatch(why.stdout, new RegExp(source + '|private review|ended by backend'));
});

test('ending by ID never passes a restricted reason to an unrestricted sibling', () => {
  const { start, prompt, cli, room } = fixture();
  const id = room.write({ ...hold, group: 'split', for: ['claude-code'] }, 'Private').meta.id;
  const open = room.write({ ...hold, group: 'split' }, 'Public').meta.id;
  start();
  prompt('p1', 'The review is done.');
  const r = cli('end', id, '--why', 'private review');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(room.read(id).meta.status, 'ended');
  assert.equal(room.read(open).meta.status, 'active');
  assert.equal(room.read(open).meta.ended_why, undefined);
});

test('shared remove leaves a mixed-host folder intact, even for an ended rule in another repo', () => {
  const { dir, room, start, prompt, cli } = fixture();
  const own = room.write(hold, 'Visible').meta.id;
  const other = room.write({ ...hold, repo: 'frontend', for: ['codex'] }, 'Private rule').meta.id;
  start();
  prompt('p1', 'Please remove the shared space.');
  for (const ended of [false, true]) {
    if (ended) new Store({ data: room.data, project: room.project, memDir: room.memDir, hostName: 'codex' }).end(other, {});
    const show = cli('shared', 'show');
    assert.match(show.stdout, /1 in force, 0 ended/);
    assert.doesNotMatch(show.stdout, new RegExp(other + '|Private rule'));
    const result = cli('shared', 'remove', 'shared');
    assert.equal(result.status, 4, result.stderr);
    assert.match(result.stderr, /another agent/);
    assert.doesNotMatch(result.stderr, new RegExp(other + '|Private rule'));
    for (const f of ['repos.json', 'memories/' + own + '.md', 'memories/' + other + '.md']) assert.ok(fs.existsSync(path.join(dir, f)));
  }
});

test('only an interactive terminal on both streams can mutate without a session', () => {
  const { root, env, room } = fixture();
  const { id } = room.write(block, 'Never deploy').meta;
  // A real pseudo-terminal, with each end independently replaceable by a pipe.
  const run = (streams) => spawnSync('python3', ['-I', '-B', '-c', `
import os, pty, subprocess, sys
master, slave = pty.openpty()
r = subprocess.run(sys.argv[2:], stdin=slave if 'i' in sys.argv[1] else subprocess.PIPE,
                   stdout=slave if 'o' in sys.argv[1] else subprocess.PIPE)
sys.exit(r.returncode)
`, streams, script, 'end', id, '--why', 'done'], { cwd: root, env, encoding: 'utf8' });
  for (const streams of ['', 'i', 'o']) {
    const r = run(streams);
    assert.equal(r.status, 4, r.stderr);
    assert.match(r.stderr, /session/);
    assert.equal(room.read(id).meta.status, 'active');
  }
  const r = run('io');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(room.read(id).meta.status, 'ended');
});

test('a human ! command authorizes only the command entered, never output or a subsequent tool call', () => {
  const { start, prompt, cli, room, append, base, env } = fixture();
  const id = room.write(block, 'Never deploy').meta.id;
  start();
  const end = ['end', id, '--why', 'done'];
  prompt('p1', '<bash-input>sutarta end ' + id + ' --why done</bash-input>');
  const pre = hook('PreToolUse', { ...base, prompt_id: 'p1', tool_name: 'Bash', tool_input: { command: 'sutarta end ' + id + ' --why done' } }, env);
  assert.equal(pre?.hookSpecificOutput?.permissionDecision, 'allow');
  assert.equal(cli(...remember).status, 4);
  const r = cli(...end);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(room.read(id).meta.status, 'ended');
  prompt('p2', '<bash-input>sutarta shared remove shared</bash-input>');
  append({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash' }] } });
  assert.equal(cli('shared', 'remove', 'shared').status, 4);
  prompt('p3', '<bash-stdout>sutarta shared remove shared</bash-stdout>');
  assert.equal(cli('shared', 'remove', 'shared').status, 4);
  prompt('p4', '<bash-input>sutarta shared remove shared</bash-input>');
  const remove = cli('shared', 'remove', 'shared');
  assert.equal(remove.status, 0, remove.stderr);
});

test('a later agent command cannot reuse consent from a human ! action', () => {
  const { start, prompt, cli } = fixture();
  start();
  prompt('p1', '<bash-input>sutarta hook install</bash-input>');
  const install = cli('hook', 'install');
  assert.equal(install.status, 0, install.stderr);
  prompt('p2', 'Run the tests.');
  assert.equal(cli('hook', 'remove').status, 4);
});

test('stale prompt IDs fail independently at the hook and CLI', () => {
  const { start, prompt, user, pre, cli } = fixture();
  start();
  prompt('p1', 'Leave backend alone.');
  assert.equal(pre('p1'), 'allow');
  assert.notEqual(pre('different'), 'allow');
  assert.notEqual(pre(undefined), 'allow');
  user('p2', 'Another turn.');
  assert.notEqual(pre('p1'), 'allow');
  assert.equal(cli(...remember).status, 4);
});

test('missing, non-human and stopped turns cannot approve or mutate', () => {
  const { start, pre, prompt, cli, env, base, room, append } = fixture();
  start();
  const refuse = (id) => {
    assert.notEqual(pre(id), 'allow');
    const r = cli(...remember);
    assert.equal(r.status, 4, r.stderr);
    assert.match(r.stderr, /turn/);
    assert.equal(room.listOwn().length, 0);
  };
  refuse('missing');
  prompt('p3', 'Leave backend alone.', { origin: { kind: 'agent' } });
  refuse('p3');
  prompt('p4', 'Leave backend alone.');
  hook('Stop', { ...base, prompt_id: 'p4', stop_hook_active: true }, env);
  refuse('p4');
  prompt('old', 'Leave backend alone.');
  hook('UserPromptSubmit', { ...base, prompt: 'A new prompt without an ID.' }, env);
  refuse('old');
  prompt('interrupted', 'Leave backend alone.');
  hook('SessionStart', { ...base, source: 'resume' }, env);
  refuse('interrupted');
  prompt('p5', 'Leave backend alone.');
  append({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'output' }] } });
  assert.equal(cli(...remember).status, 0);
});
