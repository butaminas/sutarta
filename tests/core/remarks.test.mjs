// The list of remarks not recorded (core/remarks.js): what is kept when it is full, and what goes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../../core/store.js';
import { known, keepRemark, takeRemarks } from '../../core/remarks.js';
import { tmpdir } from '../helpers.mjs';

const open = () => new Store({ data: tmpdir(), project: { key: 'abcdef0123456789', root: '/x', git: true } });
const draft = (id, text) => ({ id, text, at: new Date().toISOString(), s: 'draft', asked: false, sid: 'another' });

test('a full list pushes out one the agent has judged before one it has not', () => {
  const s = open();
  const drafts = Array.from({ length: 20 }, (_, i) => ({ ...draft(`d${String(i).padStart(7, '0')}`, `Draft number ${i}.`), asked: i === 7 }));
  s.setState('remarks', drafts);
  keepRemark(s, 'Rebase before anything, always.', 'sid');
  assert.deepEqual(known(s).map((r) => r.text), [...drafts.filter((d) => !d.asked).map((d) => d.text), 'Rebase before anything, always.']);
});

test('a long message keeps its end, and many long ones are given a few at a time, each once', () => {
  const s = open();
  for (let i = 0; i < 6; i++) keepRemark(s, `Task ${i}. ${'word '.repeat(600)} By the way, prices are in cents.`, 'sid');
  const rounds = [1, 2, 3].map(() => takeRemarks(s, () => true));
  assert.deepEqual(rounds.map((x) => x.length), [3, 3, 0]);
  assert.equal(new Set(rounds.flat().map((x) => x.id)).size, 6);
  for (const { text } of rounds.flat()) assert.match(text, /^Task \d.*prices are in cents\.$/);
  assert.equal(takeRemarks(s, () => true, { again: true }).length, 3, 'after a summary: again');
  assert.equal(takeRemarks(s, () => true).length, 3, 'and the rest with the next message');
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

test('a password said in words is not kept', () => {
  const s = open(), word = 'aB3dE5fG7hJ9kL2mN4pQ6rS8';
  keepRemark(s, `Always use the new login. The deploy password is ${word}.`, 'sid');
  assert.ok(!JSON.stringify(known(s)).includes(word));
});
