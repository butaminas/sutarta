// A task rule's trigger: the command that does the task is held back once, also when it has no further
// arguments, and also when the rule was only mentioned at an earlier prompt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, session, denied, ctxOf, reasonOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const rule = (s, task, trigger) => assert.equal(s.sutarta('remember', '--kind', 'task', '--text', `Do the checks first (${task})`, '--who', 'me', '--why', 'none', '--task', task, '--trigger', trigger).status, 0);
const bash = (s, command) => s.pre('Bash', { command });

test('task trigger: the trigger command is held back once, also bare; a listing form is not', () => {
  const data = tmpdir();
  const root = project();
  const a = session(root, data);
  rule(a, 'marking the request ready', 'gh pr ready');
  rule(a, 'publishing', 'npm publish');
  rule(a, 'tagging', 'git tag');
  rule(a, 'branching', 'git branch');
  rule(a, 'versioning', 'npm version');
  const s = session(root, data);
  s.prompt('Carry on.');
  for (const command of ['gh pr ready', 'npm publish']) {
    assert.ok(denied(bash(s, command)), command);
    assert.ok(!denied(bash(s, command)), `${command}: only once`);
  }
  for (const command of ['git tag -l', 'git branch --list', 'gh pr ready --help']) assert.ok(!denied(bash(s, command)), command);
  for (const command of ['git tag', 'git branch', 'npm version']) assert.ok(denied(bash(s, command)), `${command}: the trigger itself`);
});

test('task trigger: a rule mentioned at an earlier prompt is still held back once at the command', () => {
  const data = tmpdir();
  const root = project();
  rule(session(root, data), 'marking the request ready', 'gh pr ready');
  const s = session(root, data);
  assert.match(ctxOf(s.prompt('Open the request, we are marking the request ready later.')), /Do the checks first/);
  s.prompt('Now do it.');
  const first = bash(s, 'gh pr ready');
  assert.ok(denied(first));
  assert.match(reasonOf(first), /Do the checks first/);
  assert.ok(!denied(bash(s, 'gh pr ready')), 'the second run passes');
});
