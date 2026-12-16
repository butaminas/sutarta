// The end-of-turn question: shown as feedback ("Stop hook says: …"), never as an error, short, once
// per turn; and never about sutarta's own commands or a turn that set up a shared space.
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, session, nudgeOf, asked } from './flow.mjs';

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
  assert.equal(text, 'sutarta: before you finish, decide: save or skip. A command failed, then worked once run differently: a lesson for the next session?\nSave it with the sutarta:remember skill, or say in one line "Not saved: <why>".');
  assert.ok(text.split('\n').length <= 3);
  assert.equal(s.stop(), null, 'asked once per turn');
});

test("sutarta's own commands are neither a failure nor a fix", () => {
  const s = session(project());
  s.prompt('Do it.');
  // A line with a sutarta command in it fails, and the project command alone then works: no lesson.
  s.fail('sutarta shared status && git push origin main', 'Exit code 1');
  s.post('Bash', { command: 'git push origin main' });
  assert.equal(s.stop(), null);
  // A sutarta command fails, and a different sutarta line works: no lesson either.
  s.prompt('Go on.');
  s.fail('sutarta stats > /tmp/stats.txt', 'Exit code 2');
  s.post('Bash', { command: 'mkdir -p /tmp/out && sutarta stats --all > /tmp/out/stats.txt' });
  assert.equal(s.stop(), null);
  // The same failure and fix without sutarta still asks.
  s.prompt('And now the build.');
  s.fail('npm test', 'Exit code 1');
  s.post('Bash', { command: 'npm run build && npm test' });
  assert.ok(asked(s.stop()));
});

test('a turn that set up or joined a shared space asks nothing about lessons', () => {
  for (const setup of ['sutarta shared use git@github.com:acme/rules.git', 'sutarta shared connect', 'sutarta team connect --team git@github.com:acme/rules.git', 'sutarta shared cover github.com/acme/*']) {
    const s = session(project());
    s.prompt('Set up the shared space in a new private GitHub repo.');
    s.fail('gh repo create acme/rules --private --source .', 'Exit code 1');
    s.post('Bash', { command: 'gh repo create acme/rules --private' });
    s.fail('git ls-remote git@github.com:acme/rules.git', 'Exit code 128');
    s.post('Bash', { command: setup });
    s.post('Bash', { command: 'git -C ../rules push -u origin main' });
    assert.equal(s.stop(), null, setup);
  }
  // Also when the setup command itself is the one that failed first.
  const s = session(project());
  s.prompt('Set up the shared space.');
  s.fail('sutarta shared use git@github.com:acme/rules.git', 'Exit code 1');
  s.post('Bash', { command: 'gh repo create acme/rules --private' });
  s.post('Bash', { command: 'sutarta shared use git@github.com:acme/rules.git' });
  assert.equal(s.stop(), null);
});

test('a turn with only sutarta commands, failing and working, never asks', () => {
  const s = session(project());
  s.prompt('Check what is kept.');
  for (const [cmd, ok] of [['sutarta list > /tmp/kept.txt', false], ['sutarta list --all > /tmp/kept.txt', true], ['sutarta shared status', false], ['sutarta why ui/footer.html', true], ['sutarta stats', true]]) {
    if (ok) s.post('Bash', { command: cmd }); else s.fail(cmd, 'Exit code 2');
  }
  assert.equal(s.stop(), null);
});
