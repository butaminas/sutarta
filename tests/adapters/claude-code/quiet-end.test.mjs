// What Claude Code shows of the notes about something said before or a failed command: nothing. They are
// context, and the Stop hook prints nothing, also in a headless run. When they come is in
// tests/contract/said-before.test.mjs and lessons.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, session, ctxOf } from './flow.mjs';

test('the notes are context only, and the end of a turn prints nothing', () => {
  for (const env of [{}, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli', CLAUDE_CODE_SESSION_ATTENDED: '' }]) {
    const s = session(project(), undefined, { SUTARTA_JUDGE: 'off', ...env });
    s.prompt('We always squash. Run the tests.');
    s.fail('npm test', 'Exit code 1');
    const lesson = s.post('Bash', { command: 'npm run build && npm test' });
    assert.equal(s.stop(), null);
    const before = s.prompt('Fix the typo.');
    for (const [out, event, text] of [[lesson, 'PostToolUse', /A command failed, then worked once run differently/], [before, 'UserPromptSubmit', /We always squash\. Run the tests\./]]) {
      assert.deepEqual(Object.keys(out), ['hookSpecificOutput']);
      assert.deepEqual(Object.keys(out.hookSpecificOutput), ['hookEventName', 'additionalContext']);
      assert.equal(out.hookSpecificOutput.hookEventName, event);
      assert.match(ctxOf(out), text);
    }
  }
});

test('while planning Claude can record nothing: what was said comes with the first message after that', () => {
  const s = session(project(), undefined, { SUTARTA_JUDGE: 'off' });
  s.prompt('We always squash.');
  s.stop();
  assert.equal(s.prompt('Plan the header.', { permission_mode: 'plan' }), null);
  assert.match(ctxOf(s.prompt('Do it.', { permission_mode: 'acceptEdits' })), /We always squash\./);
});

test('the reminder option set to off, as saved by an earlier version, still turns the notes off', () => {
  const s = session(project(), undefined, { CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'false' });
  s.prompt('We always squash.');
  s.fail('npm test', 'Exit code 1');
  assert.equal(s.post('Bash', { command: 'npm run build && npm test' }), null);
  assert.equal(s.stop(), null);
  assert.equal(s.prompt('Fix the typo.'), null);
});
