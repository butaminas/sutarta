// A hold that ends with a git tag ("until v2.0.0 is tagged"), and an end that names nothing git can check.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { project, session, denied, git, write } from './flow.mjs';
import { parseUntil, conditionMet } from '../../../core/rules.js';
import { checkStaged } from '../../../core/check.js';

const hold = (s, until, extra = []) => s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the footer alone', '--who', 'me', '--why', 'the redesign is in flight', '--until', until, '--paths', 'ui/src/components/footer/**', ...extra);
const footer = (root) => ({ file_path: path.join(root, 'ui/src/components/footer/StatusFooter.js'), old_string: 'a', new_string: 'b' });

test('parseUntil reads a tag end in its exact forms, whether or not the tag exists yet', () => {
  const root = project();
  for (const [until, tag] of [['v2.0.0 is tagged', 'v2.0.0'], ['until 2.1.0 is tagged', '2.1.0'], ['until `release-2026-12` exists', 'release-2026-12'], ['after v3.0.0-rc.1 is released', 'v3.0.0-rc.1'], ["until 'v2.0.0' is released", 'v2.0.0'], ['when v2.0.0 is tagged.', 'v2.0.0'], ['v2.0.0 exists', 'v2.0.0']]) {
    assert.equal(parseUntil(until, { root }).tag, tag, until);
  }
  for (const until of ['QA approves the v2.0.0 release', 'until QA approves the v2.0.0 release', 'after the v3.0.0 release', 'we tag 2.1.0', "Rasa's team tags v2.0.0", 'when v2.0.0 is released', 'v2.0.0 is tagged and QA approves it', 'the footer-redesign branch is merged', 'Jonas sends the approved wording']) {
    assert.equal(parseUntil(until, { root }).tag, undefined, until);
  }
  assert.equal(parseUntil('v2.0.0 is tagged or 2026-12-30', { root }).last_day, '2026-12-30', 'a day said is still a day');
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

test('an end that says merge but names no branch is refused, not kept forever', () => {
  const root = project();
  const s = session(root);
  s.prompt('Leave the footer alone until the merge.');
  for (const until of ['the merge', 'the redesign branch is merged']) {
    const r = hold(s, until);
    assert.equal(r.status, 2, until);
    assert.match(r.stderr + r.stdout, /branch/i, until);
  }
  assert.match(s.sutarta('list').stdout, /No memories/);
});

test('a release or a tag said any other way stays until the person ends it: the tag alone ends nothing', () => {
  const root = project();
  const s = session(root);
  s.prompt("Don't touch the footer until QA approves the v2.0.0 release.");
  const r = hold(s, 'QA approves the v2.0.0 release');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /can't tell when/);
  git(root, 'tag', 'v2.0.0');
  s.prompt('Change the footer tooltip.');
  assert.ok(denied(s.pre('Edit', footer(root))), 'tagged, but QA has not approved it');
  for (const until of ['the release', 'we tag it']) assert.equal(hold(session(project()), until).status, 0, until);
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
  for (const [until, tag] of [['v2.0.0+build.7 is tagged', 'v2.0.0+build.7'], ['v3.0.0-rc.1 is tagged.', 'v3.0.0-rc.1'], ["'v3.0.0-rc-1+exp.5' is tagged", 'v3.0.0-rc-1+exp.5'], ["'v2.0.0-' is tagged", 'v2.0.0-'], ["'release-2027-01-05' is tagged", 'release-2027-01-05'], ['`release-2026-12` is tagged', 'release-2026-12'], ['"app/v1.2.0" is tagged', 'app/v1.2.0']]) {
    const end = parseUntil(until, { root, now });
    assert.equal(end.tag, tag, until);
    assert.equal(end.last_day, undefined, until);
    assert.equal(conditionMet(end, { root, now: new Date('2027-02-01T12:00:00') }), null, `${until}: no tag yet, so it holds`);
  }
  // Unquoted, only a plain version is a tag name. Anything else is no tag end, and no day is read out of it.
  for (const until of ['v2.0.0- is tagged', 'release-2027-01-05 is tagged', 'release-2026-12 is tagged', 'app/v1.2.0 is tagged', 'v2.0.0_final is tagged', '2027-01-05 is tagged']) {
    assert.equal(parseUntil(until, { root, now }).tag, undefined, until);
  }
  assert.equal(parseUntil('release-2027-01-05 is tagged', { root, now }).last_day, undefined);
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
