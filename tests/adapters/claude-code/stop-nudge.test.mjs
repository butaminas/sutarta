// The end-of-turn question: shown as feedback ("Stop hook says: …"), never as an error, short, once
// per turn; and never about sutarta's own commands or a turn that set up a shared space.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

// --- a failed probe is no failed command ------------------------------------------------------------

const after = (failed, error, worked = 'make build') => {
  const s = session(project());
  s.prompt('Look at the build.');
  s.fail(failed, error);
  s.post('Bash', { command: worked });
  return s.stop();
};

test('a failed read-only probe asks nothing', () => {
  const missing = 'Exit code 1\ncat: nope: No such file or directory';
  for (const probe of ['ls nope', 'test -e nope', '[ -e nope ]', '[[ -e nope && -d dist ]]', 'which nope', 'command -v nope', 'type nope', 'readlink nope', 'realpath nope', 'stat nope', 'basename', 'dirname', 'file -E nope', 'cat nope', ]) {
    assert.equal(after(probe, probe.startsWith('cat') ? missing : 'Exit code 1'), null, probe);
  }
});

test('anything more than a probe is a failed command, as before', () => {
  for (const [failed, error] of [['readlink nope && make build', 'Exit code 1'], ['readlink "$(make version)"', 'Exit code 1'], ['realpath nope > out.txt', 'Exit code 1'], ['realpath src>build/path.txt', 'Exit code 1'], ['realpath nope 2>/dev/null', 'Exit code 1'], ['readlink a || realpath b', 'Exit code 1'], ['readlink a; realpath b', 'Exit code 1'], ['readlink a | tee log', 'Exit code 1'], ['[[ -e a ]] && [[ -e b ]]', 'Exit code 1'], ['command make x', 'Exit code 2']]) {
    assert.ok(asked(after(failed, error, 'npm run other')), failed);
  }
});

test('a .env value that is one of the plugin\'s own words loses no ask', () => {
  for (const value of ['saved', 'strong', 'had']) {
    const root = project();
    fs.writeFileSync(path.join(root, '.env'), `DB_PASSWORD=${value}\n`);
    const s = session(root, undefined, { SUTARTA_JUDGE: 'off' });
    s.prompt('Always sign release tags.');
    assert.ok(asked(s.stop()), value);
  }
});
