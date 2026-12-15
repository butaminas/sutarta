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

test('a correction the judge flags is asked about; what it calls plain asks nothing', () => {
  const root = project();
  const s = session(root);
  s.prompt('No, it goes in the store.');
  s.post('Edit', edit(root));
  assert.match(s.stop()?.reason || '', /seems to hold after this task/);
  s.prompt('Add a tooltip to the header.');
  s.post('Edit', edit(root));
  assert.equal(s.stop(), null);
});

test('without a verdict only precise wording asks: the judge off, or its answer is no use', () => {
  const root = project();
  for (const env of [{ SUTARTA_JUDGE: 'off' }, { FAKE_VERDICT: 'I think so' }]) {
    const s = session(root, undefined, env);
    s.prompt('Rename the column. The export has to stay under 2 seconds.');
    assert.equal(s.stop(), null, JSON.stringify(env));
    s.prompt('From now on we squash merges.');
    assert.match(s.stop()?.reason || '', /meant to outlast this task/, JSON.stringify(env));
  }
});

test('a skipped remark said again is asked about again, quoting the first time', () => {
  const root = project();
  const s = session(root);
  s.prompt('The export has to stay under two seconds, finance runs it live.');
  assert.match(s.stop()?.reason || '', /save or skip/);
  s.stop(true, 'Not saved: it was about this change only.');
  s.prompt('Again: the export has to stay under two seconds for finance.');
  const r = s.stop()?.reason || '';
  assert.match(r, /said this before, and it was not saved then/);
  assert.match(r, /\d{4}-\d\d-\d\d: "The export has to stay under two seconds, finance runs it live\."/);
  assert.match(r, /the reason given: "it was about this change only\."/);
});

test('a remark flagged and never decided is a draft: asked once more, and listed', () => {
  const root = project();
  const s = session(root);
  s.prompt('Never edit the generated client by hand.');
  s.post('Edit', edit(root)); // the person stops the turn: no end of turn, nothing decided
  s.prompt('Carry on with the header.');
  s.stop(true); // a turn that ends without being asked leaves the draft
  s.prompt('Add a tooltip to the header.');
  const r = s.stop()?.reason || '';
  assert.match(r, /neither saved nor skipped .*Never edit the generated client by hand/);
  const list = s.sutarta('list');
  assert.match(list.stdout, /Drafts?[^\n]*\n[\s\S]*Never edit the generated client by hand/);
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
