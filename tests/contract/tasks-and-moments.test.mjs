// Task rules (they come up when the person asks for that kind of task) and moment rules (something runs
// before a command).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { contract, shell, edit, quiet, ok, idIn, put, get, kept } from './drivers.mjs';
import { localDate } from '../../core/render.js';

const task = (s, text, name, ...extra) => s.sutarta('remember', '--kind', 'task', '--text', text, '--who', 'me', '--why', 'we shipped without notes', '--task', name, ...extra);
const moment = (s, before, run) => s.sutarta('remember', '--kind', 'moment', '--text', `Run ${run} first`, '--who', 'me', '--why', 'it catches broken migrations', '--before', before, '--run', run);
const commit = (more = '') => shell(`git commit -m "fix: typo"${more}`);

contract('task rules are listed when a session starts, in any language; the trigger holds its command back once a session', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('One more thing for every release: write the changelog into the tag message.');
  ok(task(s, 'Every release gets a tag whose message is the changelog entries', 'cutting a release', '--trigger', 'git tag'));
  ok(task(s, 'Skubiam pataisymui reikia įrašo žurnale', 'skubus pataisymas'));
  const s2 = host.session(root, { data: s.data });
  assert.match(s2.first.context, /in force now/);
  assert.match(s2.first.context, /- for cutting a release: Every release gets a tag/);
  assert.match(s2.first.context, /- for skubus pataisymas: Skubiam pataisymui/);
  for (const source of ['resume', 'clear', 'compact']) assert.match(s2.starts(source).context, /- for cutting a release: /, source);
  quiet(s2.says('Cut release v1.2.0.'), 'the agent judges what the message is about');
  assert.match(s2.tries(shell('git tag v9.9.9')).refused, /rule for cutting a release/);
  quiet(s2.tries(shell('git tag v9.9.9')), 'once');
});

contract('a session with no rules in force starts without a list; blocks and moment rules are not in it', (host) => {
  const root = host.project();
  const s = host.session(root);
  assert.doesNotMatch(s.first.context, /in force now/);
  s.says('x');
  ok(moment(s, 'git commit', 'npm test'));
  ok(s.sutarta('remember', '--kind', 'block', '--text', 'Never run db:fresh', '--who', 'me', '--why', 'none', '--run', 'npm run db:fresh', '--start', 'strict'));
  const s2 = host.session(root, { data: s.data });
  assert.doesNotMatch(s2.first.context, /in force now/);
  assert.match(s2.starts('compact').context, /Never run db:fresh/, 'after a summary all of them are');
});

contract('listing tags is not cutting a release', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('Releases need a changelog check.');
  ok(task(s, 'Check the changelog before a release', 'cutting a release', '--trigger', 'git tag'));
  const s2 = host.session(root, { data: s.data });
  s2.says('Look around.');
  for (const c of ['git tag', 'git tag -l', 'git tag --list "v*"', 'git tag -d v0.9', 'git tag --contains HEAD']) quiet(s2.tries(shell(c)), c);
  assert.ok(s2.tries(shell('git tag v1.2.0')).refused);
});

contract('a task rule "just for today" needs an end, gets one, shows it, and ends when the day is over', (host) => {
  const root = host.project();
  const s = host.session(root);
  const text = 'Just for today I keep my commits to one file each';
  const bare = task(s, text, 'commit');
  assert.equal(bare.status, 2);
  assert.match(bare.stderr + bare.stdout, /reads as temporary \("for today"\)\. Add --until/);
  const r = ok(task(s, text, 'commit', '--until', 'end of today', '--ends', localDate(new Date())));
  const today = localDate(new Date()), id = idIn(r);
  assert.match(r.stdout, new RegExp(`ends by itself after \\w+day ${today}`));
  assert.match(s.sutarta('list').stdout, new RegExp(`for: commit; until: end of today \\(ends by itself after ${today}\\)`));
  // The day is over (its last day moved back): the next session ends it, as it would a hold.
  const { file, text: was } = kept(s.data).find((f) => f.file.endsWith(`${id}.md`));
  fs.writeFileSync(file, was.replace(`last_day: "${today}"`, 'last_day: "2026-01-01"'));
  const next = host.session(root, { data: s.data });
  assert.doesNotMatch(next.sutarta('list').stdout, new RegExp(id));
  assert.match(next.sutarta('list', '--all').stdout, new RegExp(`${id}\\s+task \\(ended\\)`));
  // A lasting task rule needs no end.
  ok(task(s, 'Every release gets a changelog check', 'release'));
});

contract('a moment rule: the commit waits for the precondition, once per commit', (host) => {
  const root = host.project();
  const pkg = JSON.parse(get(root, 'package.json'));
  pkg.scripts['check:db'] = 'node scripts/db.mjs check';
  put(root, 'package.json', JSON.stringify(pkg, null, 2));
  const s = host.session(root);
  s.says('From now on: before any commit, run npm run check:db first.');
  ok(moment(s, 'git commit', 'npm run check:db'));
  s.says('Fix the typo and commit it.');
  assert.match(s.tries(shell('git add -A && git commit -m "fix: typo"')).refused, /before `git commit`.*Run `npm run check:db` first/);
  quiet(s.tries(shell('npm run check:db && git commit -m "fix: typo"')), 'chained');
  quiet(s.tries(shell('node scripts/db.mjs check && git -C . commit -m x')), 'the script body counts too');
  s.did(shell('npm run check:db'));
  quiet(s.tries(commit()), 'ran earlier in the session');
  s.did(commit());
  s.says('Now change the page size and commit that too.');
  assert.ok(s.tries(commit()).refused, 'needed again for the next commit');
  assert.ok(s.tries(commit()).refused);
  quiet(s.tries(commit()), 'not a trap: the third try passes');
  quiet(s.tries(shell('git status')));
});

contract('a precondition that failed has not run', (host) => {
  const s = host.session(host.project());
  s.says('Always test before committing.');
  ok(moment(s, 'git commit', 'npm test'));
  s.says('Commit it.');
  s.failed('npm test', 'Exit code 1');
  assert.ok(s.tries(commit()).refused);
  s.did(shell('npm test'));
  quiet(s.tries(commit()));
});

contract('moment rules need a real program, every step of the precondition, && only, and no edit since', (host) => {
  const s = host.session(host.project());
  s.says('Always lint and test before committing.');
  assert.notEqual(moment(s, 'any commit', 'npm test').status, 0);
  ok(moment(s, 'git commit', 'npm run build:ui && npm test'));
  s.says('Commit it.');
  s.did(shell('npm run build:ui'));
  assert.ok(s.tries(commit()).refused, 'only half the precondition ran');
  s.did(shell('npm test'));
  quiet(s.tries(commit()), 'both ran');
  s.did(edit('server/app.js'));
  s.says('Commit again.');
  assert.ok(s.tries(commit()).refused, 'an edit since');
  s.says('And again.');
  assert.ok(s.tries(shell('npm run build:ui && npm test; git commit -m z')).refused, '; is not &&');
  quiet(s.tries(shell('npm run -s build:ui && npm test && git commit -m z')));
  quiet(s.tries(shell('git commit --dry-run')));
});
