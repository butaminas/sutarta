// How the end-of-turn question reaches Claude Code: shown as feedback ("Stop hook says: …"), never as an
// error, also in a headless run, and turned off by the plugin's option. What it asks about, and when, is in
// tests/contract/save-or-skip.test.mjs.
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

test('a headless run is asked the same; the option turns the question off', () => {
  const root = project();
  const ends = (env) => { const s = session(root, undefined, env); s.prompt('We always squash.'); return s.stop(); };
  assert.match(nudgeOf(ends({ CLAUDE_CODE_ENTRYPOINT: 'sdk-cli', CLAUDE_CODE_SESSION_ATTENDED: '' })), /save or skip.*\n.*Don't repeat your answer\.$/);
  assert.equal(ends({ CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'false' }), null);
});
