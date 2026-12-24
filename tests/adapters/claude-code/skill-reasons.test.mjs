// What the remember skill says about --why has to match what sutarta does: a rule from the person keeps
// "never invent a reason, --why none when none was given", and a lesson's reason is the cause the failure
// showed (core/place.js doesn't check it against the person's words). The skill and the end-of-turn question
// (core/learn.js) must not contradict each other.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import '../../helpers.mjs';
import { lessonLine } from '../../../core/learn.js';

const skill = fs.readFileSync(fileURLToPath(new URL('../../../adapters/claude-code/skills/remember/SKILL.md', import.meta.url)), 'utf8');
const lines = skill.split('\n');
const line = (start) => lines.find((l) => l.startsWith(start)) || '';

test('a rule from the person: the reason is theirs, none when they gave none, never invented', () => {
  const rule = line('`--why` is the reason the person gave');
  assert.equal(rule, "`--why` is the reason the person gave, in their words. If they gave none, `--why none`. Never supply one yourself, however obvious it seems: a guess comes back later as their reason. sutarta refuses a reason that isn't in what they said.");
  // The template for a decision still offers none, and never says a rule's reason may come from the agent.
  assert.match(skill, /--why '<the reason they said, or none>'/);
  assert.doesNotMatch(rule, /lesson/i, 'the rule for a person\'s reason is not weakened by the lesson case');
});

test('a lesson: the reason is the cause the failure showed, not none', () => {
  const exception = line('A lesson is the exception');
  assert.match(exception, /nobody said it/);
  assert.match(exception, /cause the failure showed/);
  assert.match(exception, /never a guess/);
  assert.match(line('- For a lesson, `--why`'), /cause the failure showed, not `none`/);
  const lesson = line('- **A lesson**');
  assert.match(lesson, /cause the failure showed as its reason \(not `none`\)/);
  assert.match(lesson, /sutarta place --kind lesson/, 'sutarta remember refuses a lesson: it goes through place');
  assert.doesNotMatch(skill, /sutarta remember --kind lesson/);
});

test('a lesson: a fix in the code or a script is not a record', () => {
  const skip = line('- **A lesson**');
  assert.match(line('- **Go on**'), /already recorded: in the project's instruction files or in sutarta/);
  assert.match(skip, /fix that sits in the code or a script/);
  assert.match(skip, /not a record/);
  // What would once have told Claude to skip a lesson because the code already shows the way round.
  assert.doesNotMatch(skill, /a fix that is now part of the code: skip/);
});

test('the skill and the note after a failure say the same about a lesson', () => {
  for (const sure of [true, false]) {
    const q = lessonLine({ remember: 'sutarta:remember skill' }, sure);
    assert.match(q, /with the sutarta:remember skill and the cause you saw as its reason/);
    assert.match(q, /instruction files or sutarta say it already/);
    assert.match(q, /the fix sitting in the code or a script is no record/);
  }
});
