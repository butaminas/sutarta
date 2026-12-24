// The list of remarks not recorded (core/remarks.js): what is kept when it is full, and what goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../../core/store.js';
import { known, keepRemark, skipRemark } from '../../core/remarks.js';
import { tmpdir } from '../helpers.mjs';

const open = () => new Store({ data: tmpdir(), project: { key: 'abcdef0123456789', root: '/x', git: true } });
const draft = (id, text) => ({ id, text, at: new Date().toISOString(), s: 'draft', asked: false, sid: 'another' });

test('a full list pushes out a skipped remark before an undecided one', () => {
  const s = open();
  const drafts = Array.from({ length: 19 }, (_, i) => draft(`d${String(i).padStart(7, '0')}`, `Draft number ${i}.`));
  s.setState('remarks', drafts);
  skipRemark(s, keepRemark(s, { text: 'From now on we rebase first.' }), 'one-off');
  assert.equal(known(s).length, 20);
  keepRemark(s, { text: 'Rebase before anything, always.' });
  assert.deepEqual(known(s).map((r) => r.text), [...drafts.map((d) => d.text), 'Rebase before anything, always.']);
});

test('a draft an earlier version stored of a tool\'s message goes; one that may hold the person\'s words stays', () => {
  // 0.3.2 kept both. Their line breaks are lost: what follows the timer's tag may be the person's.
  const s = open(), kept = '[Solo timer #12] done Never commit generated files.';
  s.setState('remarks', [draft('aaaaaaaa', '<paseo-system> Agent worker-3 is idle. Never close it. </paseo-system>'), draft('bbbbbbbb', kept)]);
  assert.deepEqual(known(s).map((r) => r.text), [kept]);
});

test('a remark is kept for 90 days', () => {
  const s = open();
  const ago = (n) => new Date(Date.now() - n * 864e5).toISOString();
  s.setState('remarks', [{ ...draft('aaaaaaaa', 'Always lint.'), at: ago(91) }, { ...draft('bbbbbbbb', 'Always format.'), at: ago(89) }]);
  assert.deepEqual(known(s).map((r) => r.text), ['Always format.']);
});

test('a password said in words is kept neither in a remark nor in the reason it was skipped for', () => {
  const s = open(), word = 'aB3dE5fG7hJ9kL2mN4pQ6rS8';
  keepRemark(s, { text: `Always use the new login. The deploy password is ${word}.` });
  skipRemark(s, keepRemark(s, { text: 'Always use the new login.' }), `the deploy password is ${word}`);
  assert.ok(known(s).some((r) => r.s === 'skipped'));
  assert.ok(!JSON.stringify(known(s)).includes(word));
});
