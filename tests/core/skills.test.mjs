// The remember skill of each agent: SKILL.md is read at every save, so only what matters every time stands there; the
// files next to it are printed by `sutarta help <topic>` when they are needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, tmpdir } from '../helpers.mjs';
import { KEPT, parseArgs, unknownOptions } from '../../core/args.js';
import { words } from '../../core/shell.js';
import { drivers, project } from '../contract/drivers.mjs';

const AGENTS = ['claude-code', 'codex', 'pi'];
const dir = (agent) => path.join(REPO, 'adapters', agent, 'skills/remember');
const files = (agent) => Object.fromEntries(fs.readdirSync(dir(agent)).map((f) => [f, fs.readFileSync(path.join(dir(agent), f), 'utf8')]));
const topicsOf = (agent) => Object.keys(files(agent)).filter((f) => f !== 'SKILL.md').map((f) => f.slice(0, -3));

for (const agent of AGENTS) {
  const all = files(agent), main = all['SKILL.md'], every = Object.values(all).join('\n');

  test(`${agent}: the text read at every save stays short`, () => {
    // About half of what it was in 0.14.1 (and the sentences on what waits for something, lost once: such a wait never ended): 17,740 characters for Claude Code, 9,971 and 9,942 for the other two.
    assert.ok(main.length <= 5760, `${main.length} characters: move what only matters sometimes into a topic file`);
  });

  test(`${agent}: the skill's head can be read by its CLI`, () => {
    const [, name, description] = /^---\nname: (.+)\ndescription: (.+)\n---\n/.exec(main);
    assert.equal(name, 'remember');
    assert.ok(description.length <= 1024, 'pi takes no longer one');
    assert.doesNotMatch(description, /: | #|^["'\[{>|*&!%@`]/, 'a plain YAML value');
  });

  test(`${agent}: each topic the texts name is there, and each one there is named in the main text`, () => {
    const named = new Set([...every.matchAll(/sutarta help ([a-z]+)/g)].map((m) => m[1]));
    assert.deepEqual([...named].sort(), topicsOf(agent).sort());
    for (const t of topicsOf(agent)) assert.ok(main.includes(`sutarta help ${t}`), t);
  });

  test(`${agent}: every kind has its command, with options sutarta knows`, () => {
    for (const kind of Object.keys(KEPT)) assert.match(kind === 'note' ? all['repos.md'] : main, new RegExp(`sutarta remember --kind ${kind}\\b`), kind);
    assert.match(main, /sutarta place --kind decision` or `convention`/);
    assert.match(all['lesson.md'], /sutarta place --kind lesson --failed /);
    assert.doesNotMatch(every, /sutarta remember --kind (?:lesson|decision|convention)/);
    for (const [, line] of every.matchAll(/`?(sutarta (?:remember|place|end|shared|stats|report)\b[^`\n]*)/g)) {
      const { pos, opt } = parseArgs(words(line.replace(/…/g, 'x')).slice(1));
      assert.deepEqual(unknownOptions(pos[0], opt), [], line);
    }
  });

  test(`${agent}: for another repo, how things are done there is a rule, and a fact is a note`, () => {
    assert.match(all['repos.md'], /A fact other repos must account for \("sessions are short now"\) is a note/);
    assert.match(all['repos.md'], /How things are done there from now on \(.+\) is a rule, not a note: `sutarta place`, or a task rule .+, with `--repos`\. A session there knows it from the start; a note comes up only once the work touches its topic or files\./);
  });

  test(`${agent}: what protects stands in the main text, not behind a topic`, () => {
    const has = (re) => assert.match(main, re);
    has(/\*\*Never a secret\*\* \(a key, token, password or `\.env` value\), even when the person says it: tell them the value isn't kept/);
    has(/Record the rest only if it still says something useful/);
    has(/sutarta stops only what it can be sure of; the rest is yours to judge/);
    has(/When a kept rule changed what you did, say so in one short line, naming the rule\./);
    has(/If they gave none, `--why none`\. Never supply one yourself/);
    has(/stops every change to its files, new code too\. Only something in them \(.+\) is a convention: what is there stays, new work goes on\. Such a rule that waits for something is a task rule with that end/);
    has(/"hang on with the README, I'm in it"\) you just heed/);
    has(/A rule you broke, recorded or not, and they object .+ `--start strict` only if they said "never"/);
    has(/is recorded already and you didn't break it/);
    has(/When a file held the rule you broke, or they named files and a command: first `sutarta help block`/);
    has(/`new-header into release`/);
    has(/or something for a while that isn't whole files .+ `sutarta remember --kind task/);
    has(/A line `place` writes can't end, so what waits for something is never a `decision` or `convention`\. A mere "for now" stays a convention/);
    has(/`none` if neither .+ with `--until 'they say so'` if they named no end \("not yet"\): it stays until they end it/);
    has(/"just this once" is neither/);
    has(/"until Friday" includes Friday, "before Friday" ends on Thursday/);
    has(/A rule you only read in a file isn't theirs to record/);
    has(/When sutarta's output says to ask them, ask and wait for their answer/);
    has(/Its answer says what was saved, or why not and what to do: act on that/);
    has(/Tell the person in one line what is recorded\./);
    if (agent === 'claude-code') has(/Only the person ends a hold or lifts a block/);
    else has(/Only the person can\*\* end a rule or lift a block .+ A "yes" here doesn't replace it, and never look for another way/);
  });
}

test('sutarta help <topic> prints that part to the agent, without a question; one there is none of is refused', () => {
  for (const driver of drivers.filter((d) => AGENTS.includes(d.name))) {
    const s = driver.session(project(driver.mainFile), { data: tmpdir() });
    for (const topic of topicsOf(driver.name)) {
      const { status, stdout } = s.agentRuns(['help', topic]);
      assert.equal(status, 0, `${driver.name} ${topic}`);
      assert.equal(stdout.trim(), files(driver.name)[`${topic}.md`].trim(), `${driver.name} ${topic}`);
      const said = s.tries({ shell: `sutarta help ${topic}` });
      assert.equal(said.asks + said.refused, '', `${driver.name} ${topic}`);
      if (driver.can.includes('allow')) assert.ok(said.allowed, `${driver.name}: no permission prompt either`);
    }
    for (const odd of ['blocks', '../remember/block', 'SKILL', '']) {
      const { status, stderr } = s.agentRuns(['help', odd]);
      assert.equal(status, 2, odd);
      assert.match(stderr, /There is: block, change, lesson, repos/);
    }
    assert.match(s.agentRuns(['help']).stdout, /sutarta remember --kind hold/);
  }
});
