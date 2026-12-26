// Which holds are asked about before they are saved: those that may stop more than the person meant.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../helpers.mjs';
import { holdUnsaid } from '../../core/heard.js';
import { wordsIn } from '../../adapters/claude-code/transcript.js';

const asked = ([said, paths, text, until = '', why = '']) => holdUnsaid(paths.split(','), text, [why], () => new Set(wordsIn(said)), { until });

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
    ['senų klaidų tekstų dabar neliesk', 'src/**', 'Senų klaidų tekstų nekeisti.'],
  ]) assert.equal(asked(c), true, c[2]);
});

// [the hold's text, its recorded end, its reason]: does the text only repeat the end?
const FOOTER = 'ui/src/components/footer/**', ends = (text, end, why = '') => holdUnsaid([FOOTER], `Hands off ui/src/components/footer/ ${text}`, [why],
  () => new Set(wordsIn('hands off ui/src/components/footer/')), { said: '2026-12-26', ...end });
const JONAS = 'jonas is redoing the whole footer on his own branch', SENDS = { until: 'Jonas sends the approved wording' };

test('a text that only repeats the recorded end: saved without a question', () => {
  for (const [text, end, why] of [
    ['until the user says Jonas has merged', { until: "I tell you he's merged" }, JONAS],
    ['until I say Jonas has merged.', { until: "until I tell you he's merged" }, JONAS],
    ['until the new footer is merged', { until: "it's merged" }, 'a new one is coming'],
    ['until the user says so', { until: 'I say so' }],
    ['until Ben says so', { until: 'Ben says so' }],
    ['until Jonas from legal sends the approved wording.', SENDS, 'Jonas from legal looks at it'],
    ['until January 8, 2027', { until: 'jan 8', last_day: '2027-01-08' }],
    ['until the end of 2026-12-26.', { until: 'today' }],
    ['until Friday', { until: 'the release', last_day: '2027-01-01' }],
    ['until v0.4.0 is tagged', { until: "we've tagged v0.4.0", tag: 'v0.4.0' }],
    ['until footer-redesign is merged', { until: 'it is merged', branch: 'footer-redesign' }],
  ]) assert.equal(ends(text, end, why), false, text);
});

test('a text with another end than the recorded one, or with more beside it: asked', () => {
  for (const [text, end, why] of [
    ['until Jan 9', { until: 'jan 8', last_day: '2027-01-08' }],
    ['until Friday', { until: 'tomorrow' }],
    ['until Friday', { until: "I tell you he's merged" }, JONAS],
    ['until Jonas is back', { until: "I tell you he's merged" }, JONAS],
    ['until Ana sends the approved wording', SENDS, 'Ana and Jonas work on it'],
    ['until the user says so', SENDS],
    ['until v0.5.0 is tagged', { until: "we've tagged v0.4.0", tag: 'v0.4.0' }],
    ['until Ben says so, or until Ana does', { until: 'Ben says so' }],
    ['until Jan 8 in the old texts', { until: 'jan 8', last_day: '2027-01-08' }],
    ['until Jan 8, but only its old texts', { until: 'jan 8', last_day: '2027-01-08' }],
    ['and leave the old texts until Jan 8', { until: 'jan 8', last_day: '2027-01-08' }],
  ]) assert.equal(ends(text, end, why), true, text);
});
