// SUTARTA_TRACE: one line per hook, with what a replay through run.sh needs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { project, session, write } from './flow.mjs';
import { tmpdir, REPO } from '../../helpers.mjs';

test('trace: every hook is traced (reads answered without Node too), and the trace replays through run.sh', () => {
  const root = project();
  const trace = path.join(tmpdir(), 'trace.jsonl');
  const s = session(root, tmpdir(), { SUTARTA_TRACE: trace });
  s.prompt('Fix the logout button.');
  s.pre('Read', { file_path: path.join(root, 'README.md') });
  s.pre('Edit', { file_path: path.join(root, 'server/api/checks.js'), old_string: 'a', new_string: 'b' });
  const lines = fs.readFileSync(trace, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => [l.event, l.tool || null, !!l.fast]), [['SessionStart', null, false], ['UserPromptSubmit', null, false], ['PreToolUse', 'Read', true], ['PreToolUse', 'Edit', false]]);
  const start = lines[0];
  assert.equal(start.source, 'startup');
  assert.ok(start.ms > 0 && start.input && start.ctx >= 0);
  const r = spawnSync(process.execPath, [path.join(REPO, 'tests/bench/replay.mjs'), trace, '--data', s.data, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(r.stdout);
  assert.ok(rows.find((x) => x.hook === 'PreToolUse Edit')['wall p50 ms'] > 0);
  const fast = rows.find((x) => x.hook === 'PreToolUse Read (no Node)');
  assert.equal(fast.calls, 1);
  assert.ok(fast['wall p50 ms'] > 0, 'a read answered without Node is replayed and timed too');
  assert.ok(lines[2].input?.tool_input?.file_path, 'the fast path traces its input');
});

test('trace: a replay takes the run\'s path for each call, though the run ended with a failure noted', () => {
  const root = project();
  const trace = path.join(tmpdir(), 'trace.jsonl');
  const s = session(root, tmpdir(), { SUTARTA_TRACE: trace });
  s.prompt('Change the 404 response.');
  s.post('Edit', { file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });
  s.fail('npm test', 'Exit code 1');
  assert.ok(fs.existsSync(path.join(s.data, 'after', s.base.session_id)), 'the run ends with the failure flag set');
  const r = spawnSync(process.execPath, [path.join(REPO, 'tests/bench/replay.mjs'), trace, '--data', s.data, '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(r.stdout);
  const edit = rows.find((x) => x.hook === 'PostToolUse Edit (no Node)');
  assert.ok(edit && edit['wall p50 ms'] > 0, JSON.stringify(rows));
  assert.deepEqual(rows.filter((x) => x['path differs']), [], 'every call replayed on the path it took in the run');
  // And a call said to have started Node in the run, which replays without it, is reported.
  const lines = fs.readFileSync(trace, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const forged = path.join(tmpdir(), 'forged.jsonl');
  fs.writeFileSync(forged, lines.map((l) => JSON.stringify(l.event === 'PostToolUse' ? { ...l, fast: false } : l)).join('\n') + '\n');
  const f = JSON.parse(spawnSync(process.execPath, [path.join(REPO, 'tests/bench/replay.mjs'), forged, '--data', s.data, '--json'], { encoding: 'utf8' }).stdout);
  assert.equal(f.find((x) => x.hook === 'PostToolUse Edit')['path differs'], 1, JSON.stringify(f));
});

test('trace: a transcript path and a tool call id in their real shapes (random-looking) keep the input, so it can be replayed', async () => {
  const { appendTrace } = await import('../../../core/store.js');
  const file = path.join(tmpdir(), 'trace.jsonl');
  const sid = '85e4a1b5-e614-4283-ba0b-13c14b9a05ce';
  const transcript = `/Users/someone/.claude/projects/-private-var-folders-h8-T-sutarta-p4/${sid}.jsonl`;
  const input = { session_id: sid, cwd: '/tmp/p', hook_event_name: 'SessionStart', source: 'startup' };
  appendTrace(file, { event: 'SessionStart', input }, { transcript, tool_use_id: 'toolu_01XojRDDrbPLceNxRMxveoTN' });
  appendTrace(file, { event: 'UserPromptSubmit', input: { ...input, prompt: 'the key is sk-ant-api03-' + 'x'.repeat(90) } }, { transcript });
  const [a, b] = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(a.input, input);
  assert.equal(a.transcript, transcript);
  assert.equal(a.tool_use_id, 'toolu_01XojRDDrbPLceNxRMxveoTN');
  assert.equal(b.input, null, 'an input holding a secret is still left out');
});

test('trace: a known .env value is never written, on the paths through Node and the ones answered without it', () => {
  const other = project(), root = project();
  write(other, '.env', 'STAGING_PASSWORD=bluefish43\n');
  const data = tmpdir();
  session(other, data); // the repo that holds it, known on this machine
  const trace = path.join(tmpdir(), 'trace.jsonl');
  const s = session(root, data, { SUTARTA_TRACE: trace });
  s.prompt('Set up staging with bluefish43.');
  s.pre('Read', { file_path: path.join(root, 'bluefish43.txt') });
  s.post('Bash', { command: 'cat notes.txt' }, { stdout: 'it takes bluefish43' });
  const text = fs.readFileSync(trace, 'utf8');
  assert.doesNotMatch(text, /bluefish43/);
  const last = text.trim().split('\n').slice(-2).map((l) => JSON.parse(l));
  assert.deepEqual(last.map((l) => [l.tool, l.fast, !!l.input, !!l.transcript]), [['Read', true, true, true], ['Bash', true, true, true]], 'still replayable');
});
