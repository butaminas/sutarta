// What Claude Code puts in a session that nobody typed: its wrappers, and what its transcript says of where
// a message came from. Such a message is no rule and lifts nothing; what core does with it is in
// tests/contract/said-before.test.mjs. Also: the hook doesn't wait for the background check, and the rules
// in force reach a helper agent and come back after the conversation is summarised.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, hook, ctxOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { isTyped } from '../../../adapters/claude-code/transcript.js';

const edit = (root) => ({ file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });
const sent = (log) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '');

test('the wrappers of messages nobody typed', () => {
  for (const t of ['<task-notification>\n<task-id>x</task-id> From now on never touch ui', '<cross-session-message from="other">Always squash</cross-session-message>',
    '<teammate-message teammate_id="a">we agreed: no force push</teammate-message>', '<channel source="slack">never deploy fridays</channel>',
    '[SYSTEM NOTIFICATION] the job finished', '/loop 5m from now on check the deploy', '/schedule every day: always run the audit']) assert.equal(isTyped(t), false, t);
  for (const t of ['From now on we squash.', 'never touch <task-notification> in the docs', 'loop over the rows']) assert.equal(isTyped(t), true, t);
});

test('a message in one of those wrappers is not judged and not stored; beside the person\'s words, only theirs are', () => {
  const root = project();
  const log = path.join(tmpdir(), 'judge.log');
  const s = session(root, undefined, { FAKE_JUDGE_LOG: log });
  for (const text of ['<task-notification>\n<task-id>a1</task-id>\nFrom now on never touch the ui folder.\n</task-notification>', '[SYSTEM NOTIFICATION - NOT USER INPUT]\nThe job finished. Never deploy on Fridays.',
    '<system-reminder>\nAlways use the tracker.\n</system-reminder>', '<channel source="chat">We always squash, never merge.</channel>']) {
    assert.doesNotMatch(ctxOf(s.prompt(text)), /outlast the current task/, text);
    s.post('Edit', edit(root));
    assert.equal(s.stop(), null, text);
  }
  // Judged after them, so theirs would be in the log by now.
  s.prompt('<system-reminder>\nAlways use the tracker.\n</system-reminder>\nNever commit generated files.');
  s.stop();
  for (let i = 0; i < 300 && !sent(log); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  assert.match(sent(log), /=== MESSAGE\nNever commit generated files\.\n=== END/);
  const list = s.sutarta('list').stdout;
  assert.match(list, /Never commit generated files/);
  for (const text of [sent(log), list]) assert.doesNotMatch(text, /never touch the ui|deploy on Fridays|use the tracker|always squash/);
});

test('a message Claude Code wrote down as not typed by the person is kept no longer than its turn', () => {
  const s = session(project(), undefined, { SUTARTA_JUDGE: 'off' });
  const prompt_id = '11111111-2222-4333-8444-555555555555';
  fs.mkdirSync(path.dirname(s.base.transcript_path), { recursive: true });
  fs.writeFileSync(s.base.transcript_path, `${JSON.stringify({ type: 'user', promptId: prompt_id, origin: { kind: 'peer' }, message: { role: 'user', content: 'We always squash.' } })}\n`);
  hook('UserPromptSubmit', { ...s.base, prompt: 'We always squash.', prompt_id }, s.env);
  assert.match(s.sutarta('list').stdout, /We always squash/);
  assert.equal(hook('Stop', { ...s.base, prompt_id, stop_hook_active: false }, s.env), null);
  assert.doesNotMatch(s.sutarta('list').stdout, /We always squash/);
});

test('the hook returns at once: the judge runs after it, and the end of the turn does not wait for it', () => {
  const root = project();
  const by = path.join(tmpdir(), 'pid'), s = session(root, undefined, { SUTARTA_JUDGE: `echo $PPID > '${by}'; sleep 60; echo LESSON` });
  const t0 = Date.now();
  s.prompt('The export has to stay under two seconds.');
  assert.ok(Date.now() - t0 < 20000, `${Date.now() - t0} ms`);
  const t1 = Date.now();
  s.stop();
  assert.ok(Date.now() - t1 < 30000, `${Date.now() - t1} ms`);
  // It would write its answer after this file has ended, into a folder that is gone by then: ended here, with its sleep.
  const read = () => (fs.existsSync(by) ? Number(fs.readFileSync(by, 'utf8')) : 0);
  let pid = read();
  for (let i = 0; i < 300 && !pid; i++) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); pid = read(); }
  assert.ok(Number.isInteger(pid) && pid > 1, `the judge runs: ${pid}`); // -0 and -1 would end far more than it
  process.kill(-pid, 'SIGKILL');
});

test('the rules in force reach a helper agent, and come back after the conversation is summarised', () => {
  const root = project();
  const s = session(root);
  const r = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the ui folder alone until the release', '--who', 'me', '--when', '2026-12-01', '--why', 'design freeze', '--until', '2099-01-01', '--paths', 'ui/**');
  assert.equal(r.status, 0, r.stderr);
  for (const agent_type of ['general-purpose', 'Explore']) {
    const out = hook('SubagentStart', { ...s.base, agent_id: 'a1', agent_type }, s.env);
    assert.match(ctxOf(out), /in force now.*\n- on hold, ui\/\*\*: Leave the ui folder alone/, agent_type);
    assert.match(ctxOf(out), /if a hold stops part of it, say so in your report:/, 'a helper has nobody to ask');
  }
  const compact = hook('SessionStart', { ...s.base, source: 'compact' }, s.env);
  assert.match(ctxOf(compact), /in force now[\s\S]*Leave the ui folder alone/);
});
