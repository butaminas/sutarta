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

const read = (f) => fs.readFileSync(fileURLToPath(new URL(`../../../adapters/claude-code/skills/remember/${f}`, import.meta.url)), 'utf8');
const skill = read('SKILL.md'), lesson = read('lesson.md');

test('a rule from the person: the reason is theirs, none when they gave none, never invented', () => {
  assert.match(skill, /`--why '<why the rule exists, as they meant it>'`\. Praise or annoyance is no reason\. If they gave none, `--why none`\. Never supply one yourself: a guess comes back as their reason\./);
  // The rule for a person's reason is not weakened by the lesson case, which stands with the lessons.
  assert.doesNotMatch(skill, /cause the failure showed/);
});

test('a lesson: the reason is the cause the failure showed, not none', () => {
  assert.match(skill, /learned from a failure \| `sutarta help lesson`/);
  assert.match(lesson, /nobody said a lesson, so its reason is the cause the failure showed .+, never a guess\. `none` only if it showed no cause/);
  assert.match(lesson, /sutarta place --kind lesson --failed '<the command that failed>' .+ --why '<the cause the failure showed>'/, 'sutarta remember refuses a lesson: it goes through place');
  assert.doesNotMatch(skill + lesson, /sutarta remember --kind lesson/);
});

test('a lesson: a fix in the code or a script is not a record', () => {
  assert.match(lesson, /fix that sits in the code or a script .+ is not a record/);
  assert.match(lesson, /because of how this project works/);
  // What would once have told Claude to skip a lesson because the code already shows the way round.
  assert.doesNotMatch(lesson, /a fix that is now part of the code: skip/);
});

test('the skill and the note after a failure say the same about a lesson', () => {
  for (const sure of [true, false]) {
    const q = lessonLine(sure);
    assert.match(q, /sutarta place --kind lesson --failed '<that command>' .*--why '<the cause you saw>'/);
    assert.match(q, /instruction files or sutarta say it already/);
    assert.match(q, /The fix sitting in the code or a script is no record/);
  }
});
