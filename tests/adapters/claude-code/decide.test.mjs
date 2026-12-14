// The end of a turn with a likely candidate: the agent is sent back once, to save or to skip.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { project, session } from './flow.mjs';

const edit = (root) => ({ file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });

test('a likely rule: asked once per turn, save or skip, never twice', () => {
  const root = project();
  const s = session(root);
  s.prompt('Rename the column. The export has to stay under 2 seconds, finance runs it live.');
  s.post('Edit', edit(root));
  const r = s.stop();
  assert.equal(r?.decision, 'block');
  assert.match(r.reason, /save or skip/);
  assert.match(r.reason, /Not saved: <why>/);
  assert.equal(s.stop(true), null, 'the host says it was sent back already');
  assert.equal(s.stop(), null, 'asked once per turn, whatever the host says');
  s.prompt('Run the tests.');
  assert.equal(s.stop(), null, 'a plain task asks nothing');
});

test('nothing to ask once it was recorded; a failure of the same turn still has its own question', () => {
  const root = project();
  const s = session(root);
  const remember = { command: "sutarta remember --kind hold --text 'x' --until 'friday' --paths 'ui/**'" };
  s.prompt("Don't touch the ui until Friday.");
  s.post('Bash', remember);
  assert.equal(s.stop(), null);

  s.prompt("Run the tests. Don't touch the ui until Friday.");
  s.fail('npm test', 'Exit code 1');
  s.post('Bash', { command: 'npm run build:ui && npm test' });
  s.post('Bash', remember);
  const r = s.stop();
  assert.match(r?.reason || '', /record it as a lesson/);
  assert.doesNotMatch(r.reason, /last message/);

  // Both open: one question, both parts.
  s.prompt('Run the tests. We always run them twice.');
  s.fail('npm test', 'Exit code 1');
  s.post('Bash', { command: 'npm run build:ui && npm test' });
  const both = s.stop()?.reason || '';
  assert.match(both, /last message/);
  assert.match(both, /record it as a lesson/);
  assert.equal(s.stop(), null);
});

test('a correction: by its words after some work, or a new message after the person stopped a turn', () => {
  const root = project();
  const s = session(root);
  s.prompt('Use fetch instead.');
  assert.equal(s.stop(), null, 'nothing was done yet: nothing to correct');
  s.stop(true);
  s.prompt('No, it goes in the store.');
  assert.match(s.stop()?.reason || '', /the person corrected something/i);
  s.prompt('Add a tooltip.');
  s.post('Edit', edit(root)); // stopped by the person: no end of turn
  s.prompt('In the header, please.');
  assert.match(s.stop()?.reason || '', /the person corrected something/i);
});

test('the option and the variable switch it off; a planning turn is never sent back', () => {
  const root = project();
  for (const env of [{ CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'false' }, { SUTARTA_STOP_NUDGE: 'off' }]) {
    const s = session(root, undefined, env);
    s.prompt('We always squash.');
    assert.equal(s.stop(), null);
  }
});

test('a headless run shows only the last message: the answer is asked for again', () => {
  const root = project();
  for (const [entry, again] of [['sdk-cli', true], ['cli', false]]) {
    const s = session(root, undefined, { CLAUDE_CODE_ENTRYPOINT: entry, CLAUDE_CODE_SESSION_ATTENDED: '' });
    s.prompt('We always squash.');
    assert.equal(/give your answer to the person again/.test(s.stop()?.reason || ''), again, entry);
  }
});
