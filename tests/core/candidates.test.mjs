// The wide net at the end of a turn (text.js candidate): what makes the agent decide, save or skip.
// A hit decides nothing; a miss means nobody asks. These sentences are not the blind set's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidate } from '../../core/text.js';

test('wording that may carry a rule is a candidate', () => {
  for (const p of [
    'Add a retry to the upload. We never log the file name, by the way.',
    'please always keep the header small',
    'fix the footer, dont touch the sidebar until mia is back',
    'Rename it. We agreed on kebab-case with Tom.',
    'from now on put the dates in UTC',
    'we decided to drop the old endpoint',
    'Make the button blue, all our primary buttons are blue because of the rebrand, that is the convention',
    'Leave the billing folder alone this week, please.',
    'Could you leave the header alone until Friday?',
    'The export has to stay under 2 seconds, finance runs it live.',
    'Use the helper for this, we moved off the old one.',
    'It should be tabs not spaces in this file',
    'no more inline styles',
    'the staging box is off limits till monday',
    "Don’t commit yet.", // a typographic apostrophe; the agent skips it
  ]) assert.equal(candidate(p), 'rule', p);
});

test('a plain task, a yes or a question is none', () => {
  for (const p of [
    'Fix the typo in the README heading.', 'Run the tests.', 'yes, go ahead', 'thanks!', 'Add a status indicator to the navigation bar.',
    'Why do we never use axios here?', 'Do we always squash?', 'What is the rule for migrations?', 'ok and what do we use for dates?',
    'Where is the footer rendered?', 'Show me the last three commits.', 'Commit this.',
  ]) assert.equal(candidate(p), null, p);
});

test('a correction counts only after something was done', () => {
  for (const p of [
    'No, the test goes next to the file.', 'that is wrong, the port comes from the config', 'you forgot the changelog', 'I said the list, not the table',
    'put that back', 'hmm this belongs in the store', 'Why did you add a dependency?', 'use fetch instead', "you shouldn't have changed the api",
  ]) assert.equal(candidate(p, { after: true }), 'correction', p);
  assert.equal(candidate('use fetch instead'), null);
  assert.equal(candidate('Now run the tests.', { after: true }), null);
});
