// A hold that ends with a git tag ("until v2.0.0 is tagged"), and an end that names nothing git can check.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { project, session, denied, git } from './flow.mjs';
import { parseUntil, conditionMet } from '../../../core/rules.js';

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
