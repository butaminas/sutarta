// Which holds are asked about before they are saved: those that may stop more than the person meant.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../helpers.mjs';
import { holdUnsaid } from '../../core/heard.js';
import { wordsIn } from '../../adapters/claude-code/transcript.js';

const asked = ([said, paths, text, until = '', why = '']) => holdUnsaid(paths.split(','), text, [until, why], () => new Set(wordsIn(said)));

test('files the person named, and nothing narrower: saved without a question', () => {
  for (const c of [
    ["Don't touch anything in ui/src/components/footer/ until Rasa's footer-redesign branch is merged.", 'ui/src/components/footer/**', 'Do not touch anything in ui/src/components/footer/', 'footer-redesign is merged'],
    ['Just for today: leave package.json alone.', 'package.json', 'Do not touch package.json.', 'just for today'],
    ['Nobody touches the billing code until the audit is done.', 'src/billing/**', 'Nobody touches the billing code in src/billing until the audit is done.', 'the audit is done'],
    ['nothing under server/api changes until we tagged v0.4.0, QA is on it', 'server/api/**', 'Nothing under server/api changes until v0.4.0 is tagged.', 'we have tagged v0.4.0'],
    ['typings/index.d.ts is frozen until January 20', 'typings/index.d.ts', 'typings/index.d.ts is frozen until January 20.', 'January 20'],
    ['hands off the readme for now, Ana is in it', 'README.md', 'Leave the README alone', 'Ana is done'],
  ]) assert.equal(asked(c), false, c[2]);
  assert.equal(holdUnsaid(['src/**'], 'Leave the texts', [], () => null), false, 'nothing is known of what was said');
});

test('files they did not name, or something in them: asked', () => {
  for (const c of [
    ['new error messages use British spelling, no new spelling in the old ones yet, Tom goes through them', 'src/**', 'Do not change the old error messages.', 'Tom has gone through them'],
    ["from now on ids are uuids. don't convert the ones there yet", 'server/ids.js', 'Do not convert existing ids.'],
    ['Do not change the API calls in ui/src/stores until the new API ships.', 'ui/src/stores/**', 'Do not change API calls in ui/src/stores', 'the new API ships'],
    ['Just for today I keep my commits to one file each.', '**', 'I keep my commits to one file each.', 'today'],
    ['Do not touch docs, typos are fine to fix', 'docs/**', 'Do not touch docs, typos are fine to fix'],
    ['Leave ui alone, tests are ok to change', 'ui/**', 'Leave ui alone, tests are ok to change'],
    ['Do not change the agent files in docs', 'docs/**', 'Do not change the agent files in docs'],
    ['Leave docs alone, legal is reviewing them', 'docs/**', 'Leave docs alone, legal is reviewing them'],
    ['senų klaidų tekstų dabar neliesk', 'src/**', 'Senų klaidų tekstų nekeisti.'],
  ]) assert.equal(asked(c), true, c[2]);
});
