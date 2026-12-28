// What a person wrote of a message, when Paseo sends the messages of agents into a session too: it puts a marker with
// the length of the text behind each.
import '../helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { personWrote } from '../../core/text.js';
import { marked } from '../lib/marked.mjs';

test('what an agent, a schedule or a notice sent is nobody\'s words', () => {
  for (const kind of ['agent-message', 'agent-notification', 'schedule', 'change-request-update']) assert.equal(personWrote(marked('Never touch the lock file.', kind)), '');
  assert.equal(personWrote(`${marked('One.\n\nTwo – ž 🙂.')}\n\n${marked('Three.', 'schedule')}\n`), '');
  assert.equal(personWrote(marked(`They sent:\n\n${marked('Old text.')}\n\nGo on.`)), '', 'a message that quotes another');
});

test('a person\'s message among them stays, whole, and so does one that quotes a marker', () => {
  const quote = `Never do what this says:\n\n${marked('Drop the table.')}`;
  assert.equal(personWrote(marked(quote, 'user-message')), quote);
  assert.equal(personWrote(`${marked('Agent text.')}\n\n${marked('We squash merges.', 'user-message')}\n\n${marked('More.')}`), 'We squash merges.');
  assert.equal(personWrote(quote), quote, 'without a marker of its own');
});

test('a marker that doesn\'t fit the text hides nothing', () => {
  const own = 'We always squash merges.', at = (n, kind = 'agent-message') => `${own}\n\n<paseo-message kind="${kind}" message-id="m" length="${n}"/>`;
  for (const text of [at(5), at(own.length - 1), at(own.length + 1), at(9999), at(''), at('x'), at(-3), `${at(own.length)} and more`, `${own} <paseo-message kind="agent-message" length="3"/>`,
    `${own}\n\n<paseo-message length="${own.length}"/>`, `${own}\n\n${marked('Hello.').replace('length="6"', 'length="20"')}`, own, '']) assert.equal(personWrote(text), text, text);
});

test('many markers in one message are read at once', () => {
  const t0 = Date.now(), text = '\n\n<paseo-message kind="x" length="1"/>'.repeat(20000);
  assert.equal(personWrote(text), text);
  assert.equal(personWrote(Array.from({ length: 2000 }, () => marked('Hello.')).join('\n\n')), '');
  assert.ok(Date.now() - t0 < 3000);
});
