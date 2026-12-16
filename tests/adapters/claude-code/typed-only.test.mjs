// Only what a person typed teaches, and the rules in force reach a helper agent and come back after
// the conversation is summarised. The judge here is the stand-in (tests/fake-judge.mjs) or a shell line.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, hook, ctxOf, nudgeOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { isTyped } from '../../../adapters/claude-code/transcript.js';

const edit = (root) => ({ file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });
const asked = (log) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '');
// The judge runs in the background: give it a moment to write.
const settle = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);

test('the wrappers of messages nobody typed', () => {
  for (const t of ['<task-notification>\n<task-id>x</task-id> From now on never touch ui', '<cross-session-message from="other">Always squash</cross-session-message>',
    '<teammate-message teammate_id="a">we agreed: no force push</teammate-message>', '<channel source="slack">never deploy fridays</channel>',
    '[SYSTEM NOTIFICATION] the job finished', '/loop 5m from now on check the deploy', '/schedule every day: always run the audit']) assert.equal(isTyped(t), false, t);
  for (const t of ['From now on we squash.', 'never touch <task-notification> in the docs', 'loop over the rows']) assert.equal(isTyped(t), true, t);
});

test('a background agent\'s report, a channel or a scheduled prompt is never judged, flagged or asked about', () => {
  const root = project();
  const log = path.join(tmpdir(), 'judge.log');
  const s = session(root, undefined, { FAKE_JUDGE_LOG: log });
  for (const msg of ['<task-notification>\nThe agent finished. From now on never touch the ui folder.\n</task-notification>', '<channel source="chat">We always squash, never merge.</channel>']) {
    assert.doesNotMatch(ctxOf(s.prompt(msg)), /outlast the current task/, msg);
    s.post('Edit', edit(root));
    assert.equal(s.stop(), null, msg);
  }
  // A prompt the session scheduled comes back without a wrapper: known by its text.
  const cron = 'Check the deploy. We always roll back on a red check.';
  s.prompt('Set up the check.');
  hook('Stop', { ...s.base, prompt_id: 'x', stop_hook_active: true, session_crons: [{ prompt: cron }] }, s.env);
  s.prompt(cron);
  s.post('Edit', edit(root));
  assert.equal(s.stop(), null);
  settle();
  assert.doesNotMatch(asked(log), /never touch the ui|We always squash|roll back/, 'none of them was sent to the judge');
  // A typed message after them is judged, and asked about.
  s.prompt('We always roll back on a red check.');
  s.post('Edit', edit(root));
  assert.match(nudgeOf(s.stop()), /save or skip/);
  assert.match(asked(log), /We always roll back on a red check\./);
});

test('the hook returns at once: the judge runs after it, and a slow one is not waited for past its limit', () => {
  const root = project();
  const s = session(root, undefined, { SUTARTA_JUDGE: 'sleep 8; echo LESSON' });
  const t0 = Date.now();
  s.prompt('The export has to stay under two seconds.');
  assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
  const t1 = Date.now();
  s.stop(); // no verdict yet: waits at most a few seconds, then precise wording decides (none here)
  assert.ok(Date.now() - t1 < 7500, `${Date.now() - t1} ms`);
});

test('a message that still looks like it holds a secret is not sent to the judge', () => {
  const root = project();
  const log = path.join(tmpdir(), 'judge.log');
  const s = session(root, undefined, { FAKE_JUDGE_LOG: log });
  s.prompt('From now on use this key for staging: AKIA' + 'IOSFODNN7EXAMPLE plus wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY');
  settle();
  assert.doesNotMatch(asked(log), /AKIAIOSFODNN7EXAMPLE|wJalrXUtnFEMI/);
});

test('the rules in force reach a helper agent, and come back after the conversation is summarised', () => {
  const root = project();
  const s = session(root);
  const r = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the ui folder alone until the release', '--who', 'me', '--when', '2026-12-01', '--why', 'design freeze', '--until', '2099-01-01', '--paths', 'ui/**');
  assert.equal(r.status, 0, r.stderr);
  for (const agent_type of ['general-purpose', 'Explore']) {
    const out = hook('SubagentStart', { ...s.base, agent_id: 'a1', agent_type }, s.env);
    assert.match(ctxOf(out), /in force now:\n- ui\/\*\*: Leave the ui folder alone/, agent_type);
  }
  const compact = hook('SessionStart', { ...s.base, source: 'compact' }, s.env);
  assert.match(ctxOf(compact), /in force now:[\s\S]*Leave the ui folder alone/);
});
