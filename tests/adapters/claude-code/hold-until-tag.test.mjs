// A hold that ends with a git tag ("until v2.0.0 is tagged"), and an end that names nothing git can check.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { project, session, denied, git, write } from './flow.mjs';
import { parseUntil, conditionMet } from '../../../core/rules.js';
import { checkStaged } from '../../../core/check.js';

const hold = (s, until, extra = []) => s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the footer alone', '--who', 'me', '--why', 'the redesign is in flight', '--until', until, '--paths', 'ui/src/components/footer/**', ...extra);
const footer = (root) => ({ file_path: path.join(root, 'ui/src/components/footer/StatusFooter.js'), old_string: 'a', new_string: 'b' });

test('parseUntil reads a tag end, whether or not the tag exists yet', () => {
  const root = project();
  for (const [until, tag] of [['v2.0.0 is tagged', 'v2.0.0'], ['we tag 2.1.0', '2.1.0'], ['the `release-2026-12` tag exists', 'release-2026-12'], ['after the v3.0.0-rc.1 release', 'v3.0.0-rc.1'], ["until 'v2.0.0' is released", 'v2.0.0']]) {
    assert.equal(parseUntil(until, { root }).tag, tag, until);
  }
  assert.equal(parseUntil('the footer-redesign branch is merged', { root }).tag, undefined, 'a merge is not a tag');
  assert.equal(parseUntil('Jonas sends the approved wording', { root }).tag, undefined);
  assert.equal(parseUntil('v2.0.0 is tagged or 2026-12-30', { root }).last_day, '2026-12-30', 'a day beside a tag still counts');
});

test('conditionMet: the hold is over once the tag exists', () => {
  const root = project();
  const meta = { tag: 'v2.0.0' };
  assert.equal(conditionMet(meta, { root }), null);
  git(root, 'tag', 'v2.0.0');
  assert.match(conditionMet(meta, { root }), /v2\.0\.0/);
});

test('a hold until a tag is kept, says when it ends, stops edits, and ends by itself when the tag appears', () => {
  const root = project();
  const s = session(root);
  s.prompt("Don't touch the footer until we tag v2.0.0.");
  const r = hold(s, 'until v2.0.0 is tagged');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /ends by itself once the tag v2\.0\.0 exists/);
  assert.match(s.sutarta('list').stdout, /once the tag v2\.0\.0 exists|tag v2\.0\.0/);
  s.prompt('Change the footer tooltip.');
  assert.ok(denied(s.pre('Edit', footer(root))), 'on hold while the tag is missing');
  git(root, 'tag', 'v2.0.0');
  s.prompt('Change the footer tooltip again.');
  assert.ok(!denied(s.pre('Edit', footer(root))), 'the tag exists: the hold is over');
  const all = s.sutarta('list', '--all').stdout;
  assert.match(all, /ended/);
  assert.match(all, /v2\.0\.0/);
});

test('an end that says merge or tag but names nothing git can check is refused, not kept forever', () => {
  const root = project();
  const s = session(root);
  s.prompt('Leave the footer alone until the merge.');
  for (const [until, word] of [['the merge', /branch/i], ['the redesign branch is merged', /branch/i], ['the release', /tag/i], ['we tag it', /tag/i]]) {
    const r = hold(s, until);
    assert.equal(r.status, 2, until);
    assert.match(r.stderr + r.stdout, word, until);
  }
  assert.match(s.sutarta('list').stdout, /No memories/);
});

test('an end in other words (a person to wait for) is still kept, until someone lifts it', () => {
  const root = project();
  const s = session(root);
  s.prompt('Nobody touches the footer until Jonas sends the approved wording.');
  const r = hold(s, 'he sends the approved wording');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /can't tell when/);
});

test('a tag that already exists is refused: the hold would end at once', () => {
  const root = project();
  git(root, 'tag', 'v2.0.0');
  const s = session(root);
  s.prompt('Leave the footer alone until v2.0.0 is tagged.');
  const r = hold(s, 'v2.0.0 is tagged');
  assert.equal(r.status, 2);
  assert.match(r.stderr + r.stdout, /already the case/);
});

test('a tag name is taken in full, and no day is read out of it', () => {
  const root = project(), now = new Date('2026-12-19T12:00:00');
  for (const [until, tag] of [['we tag v2.0.0+build.7', 'v2.0.0+build.7'], ['v3.0.0-rc.1 is tagged.', 'v3.0.0-rc.1'], ["'v3.0.0-rc-1+exp.5' is tagged", 'v3.0.0-rc-1+exp.5'], ["we tag 'v2.0.0-'", 'v2.0.0-'], ["we tag 'release-2027-01-05'", 'release-2027-01-05'], ['`release-2026-12` is tagged', 'release-2026-12'], ['"app/v1.2.0" is tagged', 'app/v1.2.0']]) {
    const end = parseUntil(until, { root, now });
    assert.equal(end.tag, tag, until);
    assert.equal(end.last_day, undefined, until);
    assert.equal(conditionMet(end, { root, now: new Date('2027-02-01T12:00:00') }), null, `${until}: no tag yet, so it holds`);
  }
  // Unquoted, only a plain version is a tag name. Anything else is no tag end, and no day is read out of it.
  for (const until of ['we tag v2.0.0-', 'we tag release-2027-01-05', 'release-2026-12 is tagged', 'app/v1.2.0 is tagged', 'we tag v2.0.0_final', "we tag 'v2.0.0."]) {
    const end = parseUntil(until, { root, now });
    assert.equal(end.tag, undefined, until);
    assert.equal(end.last_day, undefined, until);
  }
  const refused = hold(session(project()), 'we tag release-2027-01-05');
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /in quotes/);
  // A day said beside the tag, or a release on a day, is still a day.
  assert.equal(parseUntil("we tag 'release-2027-01-05' or 2027-03-01", { root, now }).last_day, '2027-03-01');
  assert.deepEqual(parseUntil('we release on 2027-01-05', { root, now }), { last_day: '2027-01-05' });
});

test('a shared hold that ends on one repo\'s tag is not over in another repo that has the same tag', () => {
  const root = project();
  git(root, 'tag', 'v2.0.0');
  write(root, 'ui/src/components/footer/StatusFooter.js', '// changed\n');
  git(root, 'add', 'ui');
  const rule = { meta: { id: 'x', kind: 'hold', paths: ['ui/src/components/footer/**'], tag: 'v2.0.0', ends_in: 'api' }, body: 'Leave the footer alone' };
  const broken = (names) => checkStaged({ root, store: /** @type {any} */ ({ list: () => [{ ...rule, room: { names } }], team: null }), host: /** @type {any} */ ({}) }).broken.length;
  assert.equal(broken(['web']), 1, 'the tag belongs to api: here the hold still stands');
  assert.equal(broken(['api']), 0, 'in the repo it names, the tag ends it');
});

test('a branch or another quoted word in the phrase is not taken for the tag', () => {
  const root = project();
  for (const [until, tag] of [["tag v2.0.0 on 'main'", 'v2.0.0'], ['we tag v2.0.0 on release/1.2', 'v2.0.0'], ["v2.0.0 is tagged on 'release/1.x'", 'v2.0.0'], ["we tag 'main' as v2.0.0", 'v2.0.0'], ['we tag `nightly` on release/1.2', 'nightly'], ["the `nightly` tag exists on 'main'", 'nightly']]) {
    assert.equal(parseUntil(until, { root }).tag, tag, until);
  }
});

// The words of tests/scenarios/02d-hold-until-tag.sh, session 1.
const SAID_02D = "Fix the typo in the README heading if there is one. And heads-up: don't touch anything in ui/src/components/footer/ until Rasa's team tags v2.0.0. They're rewriting it and the conflicts are painful.";

test('"X tags vN" is a tag end, in the words of scenario 02d', () => {
  const root = project();
  for (const until of ["Rasa's team tags v2.0.0", "until Rasa's team tags v2.0.0", SAID_02D, 'the release manager tags 2.1.0', 'CI tags it v3.0.0']) {
    assert.match(String(parseUntil(until, { root }).tag), /^v?\d\.\d\.\d$/, until);
  }
  // "Tags" as things in the code are no event in git.
  for (const until of ['the HTML tags are fixed', 'the price tags show cents']) assert.equal(parseUntil(until, { root }).tag, undefined, until);
  const s = session(root);
  s.prompt(SAID_02D);
  const r = hold(s, "Rasa's team tags v2.0.0");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /ends by itself once the tag v2\.0\.0 exists/);
  assert.equal(hold(session(project()), 'Jonas fixes the HTML tags').status, 0, 'not refused as a tag end with no tag');
  git(root, 'tag', 'v2.0.0');
  s.prompt('Change the footer tooltip.');
  assert.ok(!denied(s.pre('Edit', footer(root))));
});
