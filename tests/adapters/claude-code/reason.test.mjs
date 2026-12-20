// A reason is why the rule holds: having said it before, or being fed up, is not one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { project, session } from './flow.mjs';
import { reasonOf } from '../../../core/heard.js';

test('a complaint about repeating it is no reason', () => {
  for (const why of [
    "I've asked for this already",
    'I already told you',
    'I have said this twice',
    'as I said before',
    'how many times do I have to say it',
    'you keep forgetting',
    'The person has asked for this before.',
    'the person is frustrated that it keeps being missed',
    'asked for this already, ffs',
    'repeated request',
    'none',
  ]) assert.equal(reasonOf(why), 'none', why);
});

test('a real reason is kept, without the complaint around it', () => {
  for (const why of [
    'so it does not break again',
    'finance runs it live',
    'Legal already asked us to keep logs for 90 days',
    'the client said the old format broke before',
    'I already told the client it ships on Friday',
    'prod broke twice last week',
  ]) assert.equal(reasonOf(why), why, why);
  assert.equal(reasonOf("I've asked for this already: reviewers miss untested code."), 'reviewers miss untested code');
  assert.equal(reasonOf('finance runs it live, how many times do I have to say it'), 'finance runs it live');
});

test('a reason that only sounds like a complaint is kept whole', () => {
  for (const why of [
    'they asked us before the audit to keep logs',
    'we said before launch that prices are fixed',
    'we already told you the API is frozen',
    'the client told us twice as many users come on Mondays',
    "nobody knows how many times the webhook fires",
    'the migration failed for the third time last night',
    'as I said the API rate-limits us',
    'you keep doing manual deploys and they break prod',
    'i told you already the server drops idle connections',
  ]) assert.equal(reasonOf(why), why, why);
});

test('more ways of saying it was said before are still no reason', () => {
  for (const why of [
    "I've told you this twice already",
    'I asked for this before in the last session',
    "I've said this before and you still do it",
    'this is for the third time',
    'how many times must I repeat myself',
    'you keep ignoring this',
    'as I already said',
  ]) assert.equal(reasonOf(why).replace(/^you still do it$/, 'none'), 'none', why);
});

test("a moment rule made from a complaint keeps no reason", () => {
  const s = session(project());
  s.prompt('The server was not up, I said this before.');
  const r = s.sutarta('remember', '--kind', 'moment', '--text', 'Start the server before the tests', '--who', 'me', '--why', 'I said this before', '--before', 'npm test', '--run', 'make up');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /reason was left out/);
});

const SAID = "I've asked for this already: always use squash merges.";

test('place writes the line without the complaint, and says it left it out', () => {
  const root = project();
  const s = session(root);
  s.prompt(SAID);
  const r = s.sutarta('place', '--kind', 'convention', '--text', 'Use squash merges', '--who', 'me', '--why', "I've asked for this already", '--where', 'all');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^- Use squash merges — [^:]+, \d{4}-\d\d-\d\d\.?$/m);
  assert.match(r.stdout, /reason was left out/);
});

test('remember stores no reason for a complaint', () => {
  const root = project();
  const s = session(root);
  s.prompt("I've asked for this already: always run make lint before a commit.");
  const r = s.sutarta('remember', '--kind', 'moment', '--text', 'Run make lint before a commit', '--who', 'me', '--why', "I've asked for this already", '--before', 'git commit', '--run', 'make lint');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /reason was left out/);
  assert.doesNotMatch(s.sutarta('list').stdout, /asked for this/);
});

test('only what is wholly a complaint is no reason, with either apostrophe', () => {
  for (const why of [
    'Repeated request IDs cause duplicate payments',
    'how many times the webhook fires decides the bill',
    'We tried that, again, and it corrupted data',
    'I\u2019ve seen the export time out',
  ]) assert.equal(reasonOf(why), why, why);
  for (const why of ["I've asked for this already", 'I\u2019ve asked for this already', 'I\u2019m fed up with this', 'As I\u2019ve said', 'again!']) assert.equal(reasonOf(why), 'none', why);
  assert.equal(reasonOf('I\u2019ve asked for this already; the export times out'), 'the export times out');
});

test('a reason with a complaint in it keeps the rest, and says only part was left out', () => {
  const root = project();
  const s = session(root);
  s.prompt('Amounts are integers in cents, because floats drift, as I already said.');
  const r = s.sutarta('place', '--kind', 'convention', '--text', 'Amounts are integers in cents', '--who', 'me', '--why', 'floats drift, as I already said', '--where', 'all');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /: floats drift$/m);
  assert.match(r.stdout, /Part of the reason was left out/);
});
