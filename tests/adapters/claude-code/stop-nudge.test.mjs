// The end-of-turn question: shown as feedback ("Stop hook says: …"), never as an error, short, once
// per turn; and never about sutarta's own commands or a turn that set up a shared space.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { project, session, nudgeOf, asked, write } from './flow.mjs';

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
  assert.equal(text, 'sutarta: before you finish, decide: save or skip. A command failed, then worked once run differently: a lesson for the next session?\nSave it with the sutarta:remember skill, or add one short line: "Not saved: <why>". Don\'t repeat your answer.');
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

// --- the question stays short, and is not asked of a turn that changed nothing ---------------------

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

test('a read-only turn with a task brief ("never write X", "do not edit") is not asked about', () => {
  const brief = 'Read-only task in this repo. Do not edit or commit anything. Never write a real company name anywhere. Explain how the hooks decide.';
  // With no judge, or a judge that says these are only the task's terms.
  for (const env of [{ SUTARTA_JUDGE: 'off' }, { FAKE_VERDICT: 'NONE' }]) {
    const s = session(project(), undefined, env);
    s.prompt(brief);
    s.post('Read', { file_path: '/x/y.js' });
    s.post('Bash', { command: 'grep -rn "hook" core' });
    assert.equal(s.stop(), null);
    // Not even with the host's own end-of-turn call coming twice, or no tool call at all.
    const t = session(project(), undefined, env);
    t.prompt(brief);
    assert.equal(t.stop(), null);
  }
});

test('a turn that changed nothing is still asked about when the person decided, corrected or gave a failure', () => {
  for (const said of ['We agreed on that: every release gets a tag.', 'From now on, squash every merge.', 'You missed the changelog line: it must always be added.', 'Remember that the export has to stay under 2 seconds.']) {
    const s = session(project());
    s.prompt(said);
    assert.ok(asked(s.stop()), said);
  }
  const f = session(project());
  f.prompt('Check the build.');
  f.fail('npm test', 'Exit code 1');
  f.post('Bash', { command: 'npm run build && npm test' });
  assert.ok(asked(f.stop()), 'a failure then a fix');
});

test('the same bare "always/never" with a change in the turn is still asked about', () => {
  const root = project();
  const s = session(root);
  s.prompt('Never edit the generated client by hand. Rename the column.');
  write(root, 'server/app.js', '// the column is renamed\n');
  s.post('Edit', { file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });
  assert.ok(asked(s.stop()));
});

test('one message is asked about once: its own late draft is not "an earlier message"', () => {
  for (const said of ['From now on every release gets a tag. Rename the column.', 'We agreed on that: every release gets a tag.']) {
    const s = session(project());
    s.prompt(said);
    const text = nudgeOf(s.stop());
    assert.notEqual(text, '');
    assert.doesNotMatch(text, /earlier message/i, said);
  }
});

test('a rule stated bare, in a turn that changed nothing, is still asked about (only a task brief is quiet)', () => {
  const s = session(project());
  s.prompt('Never edit the generated client by hand.');
  assert.ok(asked(s.stop()));
});

test('a judge that says it is a rule is heard, even when the message reads like a task brief', () => {
  const s = session(project(), undefined, { FAKE_VERDICT: 'LESSON' });
  s.prompt('Read-only task: do not edit anything. We deploy on Thursdays only.');
  assert.ok(asked(s.stop()));
});

test('"read-only" naming a thing is no task brief: asked with a judge and without', () => {
  for (const env of [{}, { SUTARTA_JUDGE: 'off' }]) {
    const s = session(project(), undefined, env);
    s.prompt('Always use the read-only replica for analytics.');
    assert.ok(asked(s.stop()), JSON.stringify(env));
  }
});

test('a correction, or a standing "never", is not taken for a task brief', () => {
  for (const said of ['I told you before: never edit the generated client, do not modify it.', 'Never push to main. Do not commit secrets.']) {
    const s = session(project(), undefined, { SUTARTA_JUDGE: 'off' });
    s.prompt(said);
    assert.ok(asked(s.stop()), said);
  }
});

// The question sends the agent back into the same turn: what it records then must still be taken.
test('what is saved after the question, in the same turn, is kept', () => {
  const s = session(project());
  s.prompt('Nobody touches the footer until Friday, the redesign is in flight.');
  assert.ok(asked(s.stop()));
  const r = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the footer alone', '--who', 'me', '--why', 'the redesign is in flight', '--until', 'friday', '--paths', 'ui/src/components/footer/**');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(s.stop(true), null);
  assert.match(s.sutarta('list').stdout, /Leave the footer alone/);
});
