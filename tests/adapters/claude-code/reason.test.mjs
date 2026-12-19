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
