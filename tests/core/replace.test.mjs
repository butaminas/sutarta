// When may a new rule take the place of another without the person's approval? Only when it does as much for as
// long, exactly, whatever the kind; what can't be told is asked. Also what counts as a path covered. In one process.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmpdir } from '../helpers.mjs';
import { already, doublesLine, lessens, pathsCover } from '../../core/replace.js';
import { endsOn } from '../../core/rules.js';
import { identify } from '../../core/project.js';
import { openStore } from '../../core/store.js';
import { splitGlobs } from '../../core/glob.js';
import { KEPT, list } from '../../core/args.js';
import { spelled } from '../../core/shell.js';

const root = tmpdir(), git = (...a) => execFileSync('git', ['-c', 'user.name=Dev One', '-c', 'user.email=d@x.invalid', ...a], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
git('init', '-q', '-b', 'main'); git('commit', '-q', '--allow-empty', '-m', 'init');
for (const b of ['new-login', 'release']) { git('switch', '-q', '-c', b, 'main'); fs.writeFileSync(path.join(root, b), 'x'); git('add', '-A'); git('commit', '-qm', b); }
git('switch', '-q', 'main');
const project = identify(root), data = tmpdir(), store = openStore(project, { data, env: {}, hostName: 'one' });
const at = () => ({ store, project, dataRoot: data, env: {} });
const DAY = '2099-06-24';
const HOLD = { kind: 'hold', paths: 'docs/**,server/api/**', until: 'the docs are out', ends: DAY };
const BLOCK = { kind: 'block', run: 'npm run db:fresh, npm run wipe', paths: 'db/**', start: 'strict' };
/** The old rule as the command would have kept it. */
function keep({ kind, paths = '', run, until, ends, start, for: hosts, task, trigger, before, about, files }) {
  const end = until === undefined || ends === 'none' ? {} : endsOn(ends ?? until, { root }) || {};
  return store.write({ kind, decided_by: ['Ana'], ...(kind === 'hold' || kind === 'block' ? { paths: splitGlobs(paths) } : {}), ...JSON.parse(JSON.stringify({ task, trigger, before, about })), ...(files ? { files: splitGlobs(files) } : {}), ...(kind === 'moment' ? { run } : {}), ...(kind === 'block' ? { run: list(run || ''), state: start === 'strict' ? 'active' : 'watch' } : {}), ...(until ? { until, ...end } : {}), ...(hosts ? { for: hosts.split(',') } : {}) }, 'The old one').meta.id;
}
const COVER = 'may not cover all that the old one covers', SOONER = 'may end sooner', ONCE = 'only reminds the first time', AGENTS = "doesn't apply everywhere the old one does";

for (const [title, old, change, asked] of [
  ['the same again', HOLD, {}, ''],
  ['wider folders', HOLD, { paths: 'server/**,docs' }, ''],
  ['more folders, in another order', HOLD, { paths: 'ui/**, server/api/**, ./docs/**' }, ''],
  ['a later day', HOLD, { ends: '2099-06-25' }, ''],
  ['until the person ends it', HOLD, { ends: 'none' }, ''],
  ['until words nobody can check', HOLD, { ends: undefined }, ''],
  ['a day given as --until alone', HOLD, { until: '2099-07-01', ends: undefined }, ''],
  ['one folder less', HOLD, { paths: 'docs/**' }, COVER],
  ['only the files right in it', HOLD, { paths: 'docs/*,server/api/**' }, COVER],
  ['a folder whose name starts the same', HOLD, { paths: 'docs2/**,server/api/**' }, COVER],
  ['a pattern that may or may not hold it', HOLD, { paths: '{docs,server}/**/*,x' }, COVER],
  ['a day before', HOLD, { ends: '2099-06-23' }, SOONER],
  ['a day before, as --until alone', HOLD, { until: '2099-06-23', ends: undefined }, SOONER],
  ['a branch for a day', HOLD, { ends: 'new-login' }, SOONER],
  ['a branch beside the day', HOLD, { ends: `${DAY}, new-login` }, SOONER],
  ['the same branch', { ...HOLD, ends: 'new-login' }, {}, ''],
  ['another branch', { ...HOLD, ends: 'new-login' }, { ends: 'release' }, SOONER],
  ['the same branch into another one', { ...HOLD, ends: 'new-login' }, { ends: 'new-login into release' }, SOONER],
  ['a day beside the branch', { ...HOLD, ends: 'new-login' }, { ends: `${DAY}, new-login` }, SOONER],
  ['only the branch of a branch and a day', { ...HOLD, ends: `${DAY}, new-login` }, { ends: 'new-login' }, ''],
  ['only the day of a branch and a day', { ...HOLD, ends: `${DAY}, new-login` }, { ends: DAY }, ''],
  ['the same tag', { ...HOLD, ends: 'tag v1.4.0' }, {}, ''],
  ['another tag', { ...HOLD, ends: 'tag v1.4.0' }, { ends: 'tag v1.3.9' }, SOONER],
  ['a tag for a day', HOLD, { ends: 'tag v1.4.0' }, SOONER],
  ['a tag beside the day', HOLD, { ends: `${DAY}, tag v1.4.0` }, SOONER],
  ['a tag for a branch', { ...HOLD, ends: 'new-login' }, { ends: 'tag new-login' }, SOONER],
  ['a branch for a tag', { ...HOLD, ends: 'tag new-login' }, { ends: 'new-login' }, SOONER],
  ['a day beside the tag', { ...HOLD, ends: 'tag v1.4.0' }, { ends: `tag v1.4.0, ${DAY}` }, SOONER],
  ['only the day of a tag and a day', { ...HOLD, ends: `${DAY}, tag v1.4.0` }, { ends: DAY }, ''],
  ['a tag where there was no end', { ...HOLD, ends: 'none' }, { ends: 'tag v1.4.0' }, SOONER],
  ['a day where there was none', { ...HOLD, ends: 'none' }, { ends: DAY }, SOONER],
  ['for one agent only', HOLD, { for: 'one' }, AGENTS],
  ['for the agent it was for', { ...HOLD, for: 'one' }, { for: 'one,two' }, ''],
  ['for all agents', { ...HOLD, for: 'one' }, {}, ''],
  ['a task rule for it', HOLD, { kind: 'task', task: 'write docs', paths: undefined, until: undefined, ends: undefined }, 'is of another kind'],
  ['a block, the same again', BLOCK, {}, ''],
  ['a block that says no --start', BLOCK, { start: undefined }, ''],
  ['more commands, in another order', BLOCK, { run: 'npm run wipe,  npm run other, npm run db:fresh' }, ''],
  ['a watched block, again a watched one', { ...BLOCK, start: undefined }, { start: 'watch' }, ''],
  ['a block that starts as a reminder', BLOCK, { start: 'watch' }, ONCE],
  ['one command less', BLOCK, { run: 'npm run wipe' }, COVER],
  ['a command spelled otherwise', BLOCK, { run: 'npm run db:fresh, pnpm wipe' }, COVER],
  ['no files', BLOCK, { paths: undefined }, COVER],
  ['no commands', BLOCK, { run: undefined }, COVER],
  ['an end for a block without one', BLOCK, { until: 'June', ends: DAY }, SOONER],
  ['a block without the end it had', { ...BLOCK, until: 'June', ends: DAY }, { until: undefined, ends: undefined }, ''],
]) test(`${title}: ${asked ? `asked, it ${asked}` : 'nobody is asked'}`, () => {
  const opt = Object.fromEntries(Object.entries({ text: 'The new one', who: 'Ana', why: 'none', ...old, ...change, replaces: keep(old) }).filter(([, v]) => v !== undefined));
  assert.equal(lessens(opt, at)?.does || '', asked && `replaces a rule with one that ${asked}`);
});

// Every kind by every way to change it. narrower, wider: what the kind is about; the end and the reach are the same for all.
const RUN = 'may not have the same command run first', WORDS = 'says something else', JUNE = { until: 'June', ends: DAY };
const EVERY = {
  hold: { base: { paths: 'docs/**,ui/**', until: 'June', ends: DAY }, narrower: [[{ paths: 'docs/**' }, COVER], [{ paths: 'docs/a.md,ui/**' }, COVER]], wider: [{ paths: 'docs/**,ui/**,db/**' }] },
  block: { base: { run: 'npm run wipe, npm run drop', start: 'strict', ...JUNE }, narrower: [[{ run: 'npm run wipe' }, COVER], [{ run: 'npm "run wipe", npm run drop' }, COVER], [{ run: '"npm run wipe", npm run drop' }, COVER], [{ run: 'A=1 npm run wipe, npm run drop' }, COVER], [{ run: '! npm run wipe, npm run drop' }, COVER], [{ start: 'watch' }, ONCE]], wider: [{ run: 'npm run wipe, npm run drop, npm run x' }, { run: "npm run 'wipe', npm  run drop" }] },
  moment: {
    base: { before: 'git push', run: 'npm run zebra', ...JUNE },
    narrower: [[{ run: 'true' }, RUN], [{ run: 'npm run zebra || true' }, RUN], [{ run: '! npm run zebra' }, RUN], [{ run: 'DRY=1 npm run zebra' }, RUN], [{ run: 'npm run zebra "x  y"' }, RUN], [{ before: 'git tag' }, COVER], [{ before: 'git push origin' }, COVER], [{ before: 'gitpush' }, COVER]],
    wider: [{ before: 'git' }, { before: 'git  push' }, { run: 'npm  run zebra' }],
  },
  task: {
    base: { task: 'a release', trigger: 'git tag, npm publish', ...JUNE },
    narrower: [[{ task: 'zzz' }, COVER], [{ task: 'a release 2' }, COVER], [{ trigger: 'git tag' }, COVER], [{ trigger: undefined }, COVER], [{ trigger: 'git tag -s, npm publish' }, COVER], [{ text: '.' }, WORDS], [{ text: 'The old one, or not' }, WORDS]],
    wider: [{ trigger: 'npm publish, git tag, git push' }, { task: 'Releases' }],
  },
  note: {
    base: { about: 'login, user session', files: 'api/**,ui/**', ...JUNE },
    narrower: [[{ about: 'login' }, COVER], [{ about: 'login, user' }, COVER], [{ text: '.' }, WORDS], [{ text: 'The old one, or not' }, WORDS], [{ files: 'api/**' }, COVER], [{ files: undefined }, COVER]],
    wider: [{ about: 'user sessions, Login, logout' }, { files: 'api/**,ui/**,db/**' }],
  },
};
const asked = (kind, old, change) => lessens(Object.fromEntries(Object.entries({ kind, text: 'The old one', who: 'Ana', why: 'none', ...old, replaces: keep({ kind, ...old }), ...change }).filter(([, v]) => v !== undefined)), at)?.does || '';
const less = (/** @type {string} */ why) => `replaces a rule with one that ${why}`;

test('the table below has every kind there is', () => assert.deepEqual(Object.keys(EVERY).sort(), Object.keys(KEPT).sort()));
for (const [kind, { base, narrower, wider }] of Object.entries(EVERY)) test(`${kind}: free only when nothing is lost`, () => {
  for (const [change, why] of narrower) assert.equal(asked(kind, base, change), less(why), `narrower: ${JSON.stringify(change)}`);
  for (const [other, { base: its }] of Object.entries(EVERY)) if (other !== kind) assert.equal(asked(kind, base, { ...its, kind: other }), less('is of another kind'), other);
  for (const [had, gets] of [[JUNE, { ends: '2099-06-23' }], [JUNE, { ends: 'new-login' }], [JUNE, { ends: 'tag v1.4.0' }], [{ until: 'June', ends: 'none' }, JUNE], ...(kind === 'hold' ? [] : [[{ until: undefined, ends: undefined }, JUNE]])]) assert.equal(asked(kind, { ...base, ...had }, { ...had, ...gets }), less(SOONER), `sooner: ${JSON.stringify([had, gets])}`);
  assert.equal(asked(kind, base, { for: 'one' }), less(AGENTS), 'other scope');
  for (const change of [...wider, { ends: '2099-06-25' }, { ends: 'none' }, { text: kind === 'task' || kind === 'note' ? 'the  OLD one ' : 'In other words' }, {}]) assert.equal(asked(kind, base, change), '', `free: ${JSON.stringify(change)}`);
  assert.equal(asked(kind, { ...base, for: 'one' }, { for: undefined }), '', 'for every agent');
});

test('a kind the check does not know is asked about', () => {
  KEPT.riddle = { need: [], msg: '' };
  try { assert.equal(asked('riddle', {}, {}), less("is of a kind that can't be compared")); } finally { delete KEPT.riddle; }
});

test('several at once: each has to be covered; one the command refuses is not asked about', () => {
  const [a, b] = [keep(HOLD), keep({ ...HOLD, paths: 'ui/**' })], neu = { text: 'New', who: 'Ana', why: 'none', ...HOLD };
  assert.match(lessens({ ...neu, replaces: `${a},${b}` }, at).does, new RegExp(COVER));
  assert.equal(lessens({ ...neu, paths: `${HOLD.paths},ui/**`, replaces: `${a}, ${b}` }, at), null);
  for (const no of [{ replaces: '20261201-00000000' }, { replaces: 'docs' }, { replaces: true }, { replaces: a, who: undefined }, { replaces: a, until: undefined, ends: undefined }]) assert.equal(lessens({ ...neu, paths: 'x', ...no }, at), null, JSON.stringify(no));
  assert.match(lessens({ ...neu, replaces: '$ID' }, at).does, /can't be told/);
});

test('a path is covered by the same glob or by a folder it lies in, and by nothing else', () => {
  for (const [have, want, yes] of [
    ['docs/**', 'docs/**', true], ['docs', 'docs/**', true], ['docs/', 'docs/a/*.md', true], ['docs/**', 'docs', true], ['*.md', '*.md', true], ['{docs,ui}/**', 'ui/x.css', true],
    ['docs/**', '{docs/a,docs/b}/**', true], ['a/**', '', true], ['docs/*.md', 'docs/a.md', false], ['docs/**', '**/docs/**', false], ['**/*.md', 'docs/a.md', false],
    ['docs/**', 'docs/../server/**', false], ['x/a,x/*', 'x/{a,*}', false], ['', 'docs/**', false], ['./docs/**', 'docs/a', true], ['api:docs/**', 'docs/a', false],
  ]) assert.equal(pathsCover(splitGlobs(have), splitGlobs(want)), yes, `${have} covers ${want}`);
});

test('a task or a topic is the same one by its words, in any form; a number or another word makes it another', () => {
  for (const [a, b, yes] of [
    ['cut a release', 'Cutting the releases', true], ['api job 1', 'API job 1', true], ['user-session', 'user session', true], ['paskyros trynimas', 'Paskyros trynimas', true],
    ['api job 1', 'api job 2', false], ['plan b', 'plan c', false], ['before a release', 'after a release', false], ['deploy test', 'test deploy', false], ['žurnalas', 'žemėlapis', false], ['login', 'login page', false],
  ]) for (const [kind, key] of [['task', 'task'], ['note', 'about']]) {
    const mine = openStore(project, { data: tmpdir(), env: {}, hostName: 'one' }), about = (v) => ({ kind, decided_by: ['Ana'], [key]: v });
    mine.write(about(a), 'One thing');
    assert.equal(already([{ meta: about(b), room: null }], 'Another thing', [], { ...at(), store: mine }).near.length, yes ? 1 : 0, `${kind}: ${a} / ${b}`);
  }
});

test('many rules about one thing are brought up in one session, not in many; one that comes later brings them up again', () => {
  const mine = openStore(project, { data: tmpdir(), env: {}, hostName: 'one' });
  const save = (text, about, more = {}) => mine.write({ kind: 'note', decided_by: ['Ana'], about, ...more }, text).meta.id;
  for (let i = 0; i < 12; i++) save(`Login fact ${i}`, 'login');
  assert.match(doublesLine(mine), /the topic "login"\):\n(?:- note .*\n){5}\(and 7 more: sutarta list --kind note\)\nIf some of them/);
  assert.equal(doublesLine(mine), '', 'once');
  const late = save('A late one', 'invoices, login');
  assert.match(doublesLine(mine), new RegExp(`- note ${late} .*A late one`));
  assert.equal(doublesLine(mine), '');
});

test('a rule that is about two things is brought up with each of its twins, once, in whatever order they are read', () => {
  for (const order of ['abc', 'acb', 'bac', 'bca', 'cab', 'cba']) {
    const mine = openStore(project, { data: tmpdir(), env: {}, hostName: 'one' }), about = { a: 'billing', b: 'billing, tax', c: 'tax' };
    /** @type {Record<string, string>} */
    const id = {};
    for (const k of 'abc') id[k] = mine.write({ kind: 'note', decided_by: ['Ana'], about: about[k] }, `Note ${k}`).meta.id;
    const notes = mine.notes.bind(mine);
    mine.notes = () => notes().sort((x, y) => order.indexOf(x.body.trim().at(-1)) - order.indexOf(y.body.trim().at(-1)));
    const told = [doublesLine(mine), doublesLine(mine)];
    for (const [x, y] of ['ab', 'bc']) assert.ok(told.some((t) => t.includes(id[x]) && t.includes(id[y])), `${order}: ${told.join('\n')}`);
    assert.equal(doublesLine(mine), '', order);
    mine.write({ kind: 'note', decided_by: ['Ana'], about: 'tax', beside: [id.b, id.c] }, 'Knowingly beside d');
    assert.equal(doublesLine(mine), '', order);
  }
});

test('the rules that share a path are found whichever of them is the wider one', () => {
  for (const [a, b, yes] of [['docs/**', 'docs/a/*.md', true], ['docs/a/*.md', 'docs', true], ['{docs,ui}/**', 'ui/x.css', true], ['**/*.md', '**/*.md', true], ['docs/**', 'docs2/**', false], ['a/*', 'a/b', false]]) {
    const mine = openStore(project, { data: tmpdir(), env: {}, hostName: 'one' });
    for (const paths of [a, b]) mine.write({ kind: 'hold', decided_by: ['Ana'], until: 'x', paths: splitGlobs(paths) }, `Leave ${paths}`);
    assert.equal(!!doublesLine(mine), yes, `${a} and ${b}`);
  }
});

test('the same command in quotes is another one when they make other words, and so is one with a variable or a "!"', () => {
  for (const [a, b, yes] of [
    ['git push origin main', 'git push "origin main"', false], ['npm test', 'CI=1 npm test', false], ['npm test', '! npm test', false], ['npm test', 'npm test || true', false], ['a || (b && c)', 'a || b && c', false], ['npm test &> log', 'npm test & > log', false], ['npm test 2>&1', 'npm test 2> & 1', false],
    ['echo $(npm test)', 'echo $ (npm test)', false], ['echo $(a)b', 'echo $(a) b', false], ['a&&b', 'a && b', true], ['(a; b)', '( a;b )', true],
    ['A=1 npm test', '"A=1" npm test', false], ['echo $X', "echo '$X'", false], ['rm *', "rm '*'", false], ['sudo npm test', 'npm test', false], ['npm test', 'npm test ""', false], ['npm test\nnpm run x', 'npm test npm run x', false],
    ['npm test', "npm  'test' ", true], ['psql -c "drop table a"', "psql -c 'drop table a'", true], ['a&&b', 'a && b', true],
  ]) {
    assert.equal(spelled(a) === spelled(b), yes, `${a} / ${b}`);
    // The same words about it: kept once only when the command is the same.
    const mine = openStore(project, { data: tmpdir(), env: {}, hostName: 'one' }), block = (run) => ({ kind: 'block', decided_by: ['Ana'], run: [run], paths: [], state: 'active' });
    mine.write(block(a), 'Never');
    assert.equal(!!already([{ meta: block(b), room: null }], 'Never', [], { ...at(), store: mine }).same, yes, `kept: ${a} / ${b}`);
  }
});
