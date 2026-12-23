// The end-of-turn question: shown as feedback ("Stop hook says: …"), never as an error, short, once
// per turn; and never about sutarta's own commands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, session, nudgeOf } from './flow.mjs';

test('the question is Stop feedback (additionalContext), not a block: short, and once per turn', () => {
  const s = session(project());
  s.prompt('Run the tests.');
  s.fail('npm test', 'Exit code 1');
  s.post('Bash', { command: 'npm run build && npm test' });
  const out = s.stop();
  assert.deepEqual(Object.keys(out), ['hookSpecificOutput']);
  assert.equal(out.hookSpecificOutput.hookEventName, 'Stop');
  assert.equal(out.decision, undefined);
  assert.equal(out.reason, undefined);
  const text = nudgeOf(out);
  assert.equal(text, 'sutarta: before you finish, decide: save or skip. A command failed, then worked once run differently: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project\'s instruction files or sutarta already say it; the fix sitting in the code or a script doesn\'t count.\nSave it with the sutarta:remember skill, or add one short line: "Not saved: <why>". Don\'t repeat your answer.');
  assert.ok(text.split('\n').length <= 3);
  assert.equal(s.stop(), null, 'asked once per turn');
});

test('a turn with only sutarta commands, failing and working, never asks', () => {
  const s = session(project());
  s.prompt('Check what is kept.');
  for (const [cmd, ok] of [['sutarta list > /tmp/kept.txt', false], ['sutarta list --all > /tmp/kept.txt', true], ['sutarta shared status', false], ['sutarta why ui/footer.html', true], ['sutarta stats', true]]) {
    if (ok) s.post('Bash', { command: cmd }); else s.fail(cmd, 'Exit code 2');
  }
  assert.equal(s.stop(), null);
});

// --- the question stays short ------------------------------------------------------------------------

const everyAsk = () => {
  // Each kind of question the end of a turn can put: a rule, a failure then a fix, an earlier draft.
  const out = [];
  const a = session(project());
  a.prompt('From now on every release gets a tag. Rename the column.');
  out.push(['a rule', nudgeOf(a.stop())]);
  const b = session(project());
  b.prompt('Run the tests.');
  b.fail('npm test', 'Exit code 1');
  b.post('Bash', { command: 'npm run build && npm test' });
  out.push(['a lesson', nudgeOf(b.stop())]);
  const c = session(project(), undefined, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli', CLAUDE_CODE_SESSION_ATTENDED: '' });
  c.prompt('From now on every release gets a tag.');
  out.push(['a headless run', nudgeOf(c.stop())]);
  return out;
};

test('the question never asks the agent to repeat or restate its answer', () => {
  for (const [what, text] of everyAsk()) {
    assert.notEqual(text, '', what);
    assert.doesNotMatch(text, /answer again|then give|restate|re-?send|say it again/i, what);
    assert.match(text, /don't repeat your answer/i, what);
  }
});

test('the question asks for one short line at most', () => {
  for (const [what, text] of everyAsk()) {
    assert.match(text, /one short line/i, what);
    assert.ok(text.split('\n').length <= 3, `${what}: ${text.split('\n').length} lines`);
    assert.ok(text.length < 420, `${what}: ${text.length} characters`);
  }
});
