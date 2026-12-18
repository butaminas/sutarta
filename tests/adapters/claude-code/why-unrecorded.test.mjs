// "Why do we do this?" with no recorded rule that holds the reason: the agent is sent to the project's own
// history and docs, told to say where the reason came from, and never to invent one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, ctxOf } from './flow.mjs';

const HISTORY = /git log -S|git blame/;

test('a why question about the project, with nothing recorded, points at git history and the docs', () => {
  const s = session(project());
  for (const q of ['Why do we pin axios to 0.27?', 'Why do we even do this?', "Why don't we use fetch here?", 'How come we keep the page size at 20?', "What's the reason we poll every 30 seconds?"]) {
    const out = ctxOf(s.prompt(q));
    assert.match(out, HISTORY, q);
    assert.match(out, /README|docs\//, q);
    assert.match(out, /say where/i, q);
    assert.match(out, /no reason is recorded/i, q);
    assert.match(out, /never invent/i, q);
  }
});

test('the line never tells the agent to record what it found as a person\'s reason', () => {
  const out = ctxOf(session(project()).prompt('Why do we even do this?'));
  assert.doesNotMatch(out, /sutarta remember|sutarta place|--why/);
  assert.match(out, /never credit it to a person|not to a person/i);
});

test('with a recorded rule on the topic, both lines come: the rule first, the history as the fallback', () => {
  const root = project();
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), '- Use fetch, not axios — Ana, 2026-12-01: the audit flagged the supply chain.\n');
  const out = ctxOf(session(root).prompt('Why do we use fetch instead of axios?'));
  assert.match(out, /carry who decided them/);
  assert.match(out, HISTORY);
  assert.ok(out.indexOf('carry who decided them') < out.search(HISTORY), 'the recorded rule is read first');
});

test('other why questions (a failure, a bug) are not sent to the history', () => {
  const s = session(project());
  for (const q of ['Why did the test fail?', 'Why is the build slow today?', 'Why is it returning 500?']) assert.doesNotMatch(ctxOf(s.prompt(q)), HISTORY, q);
});

test('sutarta why on a path nothing is recorded about says where else to look', () => {
  const s = session(project());
  s.prompt('Why is the footer like this?');
  const r = s.sutarta('why', 'ui/src/components/footer');
  assert.match(r.stdout + r.stderr, /No rule sutarta knows[^\n]*/);
  assert.match(r.stdout + r.stderr, /git log --follow/);
});
