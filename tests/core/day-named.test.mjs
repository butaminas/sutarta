// The day that words name exactly, and nothing for words that name none.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../helpers.mjs';
import { dayAbout, dayNamed } from '../../core/rules.js';

const WED = '2026-12-23', FRI = '2026-12-25';
test('the last day, counted from the day it was said', () => {
  for (const [words, day, said = WED] of [
    ['today', WED], ['Just for today.', WED], ['until the end of today', WED], ['the end of the day', WED], ['the rest of the day', WED], ['today ends', WED], ['tonight', WED], ['only for today', WED],
    ['tomorrow', '2026-12-24'], ['until end of tomorrow', '2026-12-24'], ['before tomorrow', WED],
    ['Friday', FRI], ['till fri', FRI], ['this Friday', FRI], ['until Friday is over', FRI], ['before Friday', '2026-12-24'], ['before Friday', '2026-12-31', FRI], ['Monday', '2026-12-28'], ['next Friday', '2027-01-01', FRI],
    ['the end of the week', '2026-12-27'], ['for this week', '2026-12-27'], ['end of this week', '2026-12-27'], ['the end of the week', '2026-12-27', '2026-12-27'],
    ['2027-02-01', '2027-02-01'], ['until 2027-02-01', '2027-02-01'], ['Friday 2027-01-01', '2027-01-01'], ['31 December', '2026-12-31'], ['December 31st', '2026-12-31'], ['the 3rd of January', '2027-01-03'], ['Jan 3, 2028', '2028-01-03'], ['before 1 January', '2026-12-31'],
  ]) { const d = dayNamed(words, said); assert.equal(d?.day, day, words); assert.equal(d.or, undefined, words); }
});
test('the day before is another one: until Friday includes Friday', () => {
  for (const [words, day, early] of [['Friday', FRI, '2026-12-24'], ['jan 8', '2027-01-08', '2027-01-07'], ['until 31 December', '2026-12-31', '2026-12-30'], ['before Friday', '2026-12-24', WED]]) {
    assert.deepEqual([day, early].map(dayNamed(words, WED).fits), [true, false], words);
  }
});
test('with more said around the day it is only read to compare a given one', () => {
  for (const w of ['by Friday', 'Friday evening', 'Friday (sales demo)', 'Friday, Ana is away', 'up to Friday', 'Friday - then we ship']) { assert.equal(dayNamed(w, WED), null, w); assert.equal(dayAbout(w, WED)?.day, FRI, w); }
  for (const w of ['Friday, or when Ana says so', 'Friday, if the audit is done', 'the audit is done', 'Ana says so (she knows)', 'after the demo', '']) assert.equal(dayAbout(w, WED), null, w);
  // What stands around the day may change it: then it isn't read, as a wrong day would be offered instead of the right one.
  for (const w of ['before Friday evening', 'before Friday noon', 'before jan 8 in the evening', 'Friday (Jan 8)', 'Friday (2027-01-08)', 'Friday (next week)', 'Friday, next week', 'Friday, a week later', 'Monday (4 January)',
    'the end of the week (Friday)', 'Friday (or Monday)', 'Friday (or when Ana says so)', 'Friday, but not in the evening', 'Friday (two days more)']) assert.equal(dayAbout(w, '2026-12-26'), null, w);
  for (const [w, day] of [['Friday, Jan 8 (sales demo)', '2027-01-08'], ['next Friday, sales shows it', '2027-01-01'], ['jan 8: sales', '2027-01-08'], ['the end of Friday', '2027-01-01'], ['before Friday (sales demo)', '2026-12-31'], ['Jan 3, 2028 (demo)', '2028-01-03']]) assert.ok(dayAbout(w, '2026-12-26')?.fits(day), w);
  assert.equal(dayNamed('Jan. 8', WED).day, '2027-01-08');
  assert.equal(dayAbout('Jan 3, 2028', WED).day, '2028-01-03');
});
test('two days where the words can mean two', () => {
  assert.deepEqual([dayNamed('Friday', FRI).day, dayNamed('Friday', FRI).or], [FRI, '2027-01-01']);
  assert.deepEqual([dayNamed('next Friday', WED).day, dayNamed('next Friday', WED).or], [FRI, '2027-01-01']);
});
test('a weekday and a date that disagree: the date, or that weekday next to it', () => {
  for (const [words, day, or, said = WED] of [['Friday 31 December', '2026-12-31', '2027-01-01'], ['Tuesday, 31 December', '2026-12-29', '2026-12-31'], ['Friday 2027-01-02', '2027-01-01', '2027-01-02'], ['Tuesday 24 December', '2026-12-24', '2026-12-29']]) { const d = dayNamed(words, said); assert.deepEqual([d.day, d.or], [day, or], words); }
  assert.equal(dayNamed('Thursday 31 December', WED).or, undefined);
});
test('none where they name none', () => {
  for (const w of [undefined, '', 'the audit is done', 'Ana says so', 'after the demo', 'the Friday release', 'next week', 'the end of the month', 'two weeks', 'before today', 'Friday or Monday', 'the week', 'the day', 'may', 'march is merged', 'sun-theme', 'monitoring', '30 February', '2026-02-30', '12/31', 'redesign branch merged', '1.4 is tagged', 'end']) assert.equal(dayNamed(w, WED), null, String(w));
});
