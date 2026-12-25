// One rule for one thing: saying the same again keeps one, a correction takes the old one's place in one step, and
// the agent is shown what is kept about the same exact thing. For every kind, this repo's own and in a shared space.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { commandOf, contract, drivers, git, idIn, kept, ok, put, quiet, shell, withAsking } from './drivers.mjs';
import { PRELOADED, REPO, tmpdir } from '../helpers.mjs';
import { EVERY, TEXT, TODAY, repos, rule, save } from './kinds.mjs';

const NEW = 'Ana now wants it that way';
const KINDS = Object.keys(EVERY).filter((k) => !EVERY[k].line);
// Other words for a task rule or a note are another rule, which the person approves; for the rest nobody is asked.
const swap = (s, kind, ...args) => (kind === 'task' || kind === 'note' ? s.personRuns(...args) : s.sutarta(...args));
const alive = (at) => at.files().filter((f) => /^status: "active"$/m.test(f.text));
/** A kept rule's file rewritten, as another program's write is seen. */
const rewrite = (file, text) => { fs.writeFileSync(`${file}.new`, text); fs.renameSync(`${file}.new`, file); };
// A call nobody is asked about, run: some CLIs have a hook that runs it, before their shell would.
function runs(at, s, command, old) {
  if (alive(at).some((f) => f.file.includes(old))) ok(s.agentRuns(command));
  const [now, ...more] = alive(at).map((f) => path.basename(f.file, '.md'));
  assert.deepEqual(more, [], 'one rule is left');
  return now;
}
/** Another person saves a rule beside this one, their session not having seen it. */
function teammate({ files }, id, text) {
  const { file, text: was } = files().find((f) => f.file.includes(id)), other = `${id.slice(0, 9)}${'0'.repeat(7)}b`;
  rewrite(path.join(path.dirname(file), `${other}.md`), was.replaceAll(id, other).replace(TEXT, text).replaceAll('"Ana"', '"Ben"'));
  return other;
}

for (const kind of KINDS) for (const shared of EVERY[kind].onlyShared ? [true] : [false, true]) {
  const { inForce } = EVERY[kind], where = `${kind}, ${shared ? 'shared' : 'own'}`;

  contract(`${where}: said again as it is, one is kept`, (host) => {
    const at = repos(host, shared), s = at.here(), id = idIn(ok(save(s, kind, '--until', 'for this week', '--ends', TODAY)));
    const again = ok(save(s, kind, '--until', 'for this week', '--ends', TODAY));
    assert.match(again.stdout, new RegExp(`^Already kept as ${id} \\(Ana, today .*nothing new was saved\\.\\n$`));
    assert.match(ok(s.sutarta(...rule(kind, TEXT, '--until', 'this week', '--ends', TODAY).map((x) => (x === 'Ana' ? 'Ben' : x)))).stdout, new RegExp(`Already kept as ${id}.*It keeps who said it and why.*--replaces ${id}`));
    assert.equal(at.files().length, 1);
    // Another end is something new.
    assert.equal(save(s, kind, '--until', 'June', '--ends', '2099-06-24').status, 4);
    assert.equal(at.files().length, 1);
  });

  contract(`${where}: a correction is held back once, with the rule there is, and takes its place in one step`, (host) => {
    const at = repos(host, shared), s = at.here(), id = idIn(ok(save(s, kind)));
    const held = s.sutarta(...rule(kind, NEW));
    assert.equal(held.status, 4, held.stdout);
    assert.match(held.stderr, new RegExp(`nothing was saved yet: kept here already, about the same thing \\(.+\\):\\n- ${kind} ${id} \\(Ana, today .*\\): "${TEXT}"\\n.*--replaces ${id} .*same command again, and both stay.*don't ask the person`));
    assert.equal(at.files().length, 1);

    const command = rule(kind, NEW, '--replaces', id);
    const r = ok(swap(s, kind, ...command)), now = idIn(r); // as strong as the old one
    assert.match(r.stdout, new RegExp(`Recorded ${kind} ${now} .*It takes the place of ${id} \\("${TEXT}"\\), which has ended`));
    assert.deepEqual(alive(at).map((f) => path.basename(f.file)), [`${now}.md`]);
    assert.match(at.files().find((f) => f.file.includes(id)).text, new RegExp(`ended_why: "replaced by ${now}"`));
    assert.match(inForce(at), new RegExp(NEW));
    assert.doesNotMatch(inForce(at), new RegExp(TEXT));
    const late = s.sutarta(...command);
    assert.equal(late.status, 2);
    assert.match(late.stderr, new RegExp(`${id}: that rule ended .*replaced by ${now}.*give that id`));
  });

  contract(`${where}: another rule about the same thing is saved when the agent says so again, and nobody hears of it later`, (host) => {
    const at = repos(host, shared), s = at.here(), id = idIn(ok(save(s, kind)));
    assert.equal(s.sutarta(...rule(kind, NEW)).status, 4);
    ok(s.sutarta(...rule(kind, NEW)));
    assert.equal(alive(at).length, 2);
    for (const start of [at.here, at.there]) assert.doesNotMatch(start().first.context, /side by side/);
    // One new rule for both.
    ok(swap(s, kind, ...rule(kind, 'Both in one', '--replaces', at.files().map((f) => path.basename(f.file, '.md')).join(','))));
    assert.equal(alive(at).length, 1);
    assert.match(at.files().find((f) => f.file.includes(id)).text, /ended_why: "replaced by/);
  });

  contract(`${where}: when the old one can't be ended, it stays and the new one is not saved`, (host) => {
    const at = repos(host, shared), s = at.here(), id = idIn(ok(save(s, kind)));
    const [{ file, text }] = at.files();
    rewrite(file, text.replace(/^format: 1$/m, 'format: 2')); // of a newer version: read, never written
    const r = swap(s, kind, ...rule(kind, NEW, '--replaces', id));
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /couldn't be ended .*newer version.*nothing was changed/);
    assert.deepEqual(at.files().map((f) => f.text), [text.replace(/^format: 1$/m, 'format: 2')]);
  });

  contract(`${where}: two that people saved side by side are brought up once, and can be made one`, (host) => {
    const at = repos(host, shared), s = at.here(), id = idIn(ok(save(s, kind))), other = teammate(at, id, NEW);
    const first = at.here().first.context;
    assert.match(first, new RegExp(`kept side by side, about the same thing \\(.+\\):\\n- ${kind} .*\\n- ${kind} .*\\nIf some of them say one thing.*--replaces `));
    for (const x of [id, other, TEXT, NEW]) assert.ok(first.includes(x), x);
    for (const start of [at.here, at.there]) assert.doesNotMatch(start().first.context, /side by side/, 'once on this machine');
    // In the words of the one, for both: a new rule, since that one may be ending elsewhere at this moment.
    const r = ok(swap(s, kind, ...rule(kind, TEXT, '--replaces', other))), now = idIn(r);
    assert.match(r.stdout, new RegExp(`takes the place of ${other} .* and ${id} .*, which have ended`));
    assert.deepEqual(alive(at).map((f) => path.basename(f.file)), [`${now}.md`]);
  });
}

contract('a note from one repo and one from another about the same topic: the next session in either hears of both, once', (host) => {
  const at = repos(host, true), id = idIn(ok(save(at.here(), 'note')));
  const r = at.there().sutarta(...rule('note', NEW));
  assert.equal(r.status, 4, 'said in the other repo, it is seen there too');
  assert.match(r.stderr, new RegExp(`- note ${id} \\(Ana, today .*, said in web\\)`));
  teammate(at, id, NEW);
  assert.match(at.there().first.context, /side by side/);
  assert.doesNotMatch(at.here().first.context, /side by side/);
});

for (const kind of ['convention', 'decision']) contract(`${kind} for another repo: said again as it is, one is kept`, (host) => {
  const at = repos(host, true), s = at.here(), id = idIn(ok(save(s, kind, '--repos', 'api')));
  assert.match(ok(save(s, kind, '--repos', 'api')).stdout, new RegExp(`Already kept as ${id} .*nothing new was saved`));
  assert.equal(at.files().length, 1);
  const r = s.sutarta(...rule('note', NEW, '--replaces', id));
  assert.equal(r.status, 2);
  assert.match(r.stderr, new RegExp(`that is a ${kind} for other repos' own files.*Nothing was saved`));
});

contract('different things of one kind are saved without a question', (host) => {
  const at = repos(host, true), s = at.here(), base = (kind, ...more) => ['remember', '--kind', kind, '--text', NEW, '--who', 'Ana', '--why', 'none', ...more];
  for (const kind of KINDS) ok(save(s, kind));
  for (const args of [
    ['hold', '--until', 'June', '--paths', 'server/**'], ['task', '--task', 'write a hotfix', '--trigger', 'git push'], ['moment', '--before', 'git push', '--run', 'npm test'],
    ['block', '--run', 'npm run wipe'], ['note', '--about', 'invoices, billing'], ['task', '--task', 'cut a release', '--repos', 'api'],
  ]) ok(s.sutarta(...base(args[0], ...args.slice(1)).map((x) => (x === NEW ? `${NEW}: ${args.join(' ')}` : x))));
  assert.equal(at.files().length, KINDS.length + 6);
  assert.doesNotMatch(at.here().first.context, /side by side/);
}, { on: drivers.slice(0, 1) });

contract('an id that is no rule in force is refused, and nothing is saved', (host) => {
  const at = repos(host, true), s = at.here();
  for (const [id, why] of [['20261201-00000000', /there is no such rule/], ['the docs one', /there is no such rule/]]) {
    const r = s.sutarta(...rule('hold', NEW, '--until', 'June', '--replaces', id));
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, why);
    assert.match(r.stderr, /Nothing was saved/);
  }
  assert.equal(at.files().length, 0);
});

// --- when the person is asked ---------------------------------------------------------------------------------

const HOLD = ['--paths', 'docs/**,server/api/**', '--until', 'the docs are out', '--ends', '2099-06-24'];
const BLOCK = ['--run', 'npm run db:fresh, npm run wipe', '--paths', 'db/**', '--start', 'strict'];
const args = (kind, text, more) => ['remember', '--kind', kind, '--text', text, '--who', 'Ana', '--why', 'none', ...more];
const MOMENT = ['--before', 'git push', '--run', 'npm run zebra'], TASK = ['--task', 'a release'], NOTE = ['--about', 'login, user session'], SOON = ['--until', 'June', '--ends', '2099-06-24'];
// [the old rule, the new one, what the person is asked about: '' for nothing, its kind if another]. Every case: tests/core/replace.test.mjs.
const CASES = [
  ['hold', HOLD, ['--paths', 'server/**,docs', '--until', 'June', '--ends', '2099-06-25'], ''],
  ['hold', HOLD, ['--paths', 'docs/**', '--until', 'June', '--ends', '2099-06-23'], 'may not cover all that the old one covers and may end sooner'],
  ['block', BLOCK, BLOCK.slice(0, 4), ''], // it stays in force from the first time
  ['block', BLOCK, [...BLOCK, '--until', 'June', '--ends', '2099-06-24'], 'may end sooner'],
  ['moment', MOMENT, ['--before', 'git push', '--run', 'true'], 'may not have the same command run first'],
  ['moment', MOMENT, ['--before', 'git tag', '--run', 'npm run zebra'], 'may not cover all that the old one covers'],
  ['moment', MOMENT, TASK, 'is of another kind', 'task'],
  ['moment', MOMENT, [...MOMENT, ...SOON], 'may end sooner'],
  ['moment', MOMENT, MOMENT, ''],
  ['task', TASK, ['--task', 'zzz'], 'may not cover all that the old one covers'],
  ['task', TASK, [...TASK, ...SOON], 'may end sooner'],
  ['task', TASK, [...TASK, '--trigger', 'git tag'], ''],
  ['note', NOTE, ['--about', 'login'], 'may not cover all that the old one covers'],
  ['note', NOTE, [...NOTE, ...SOON], 'may end sooner'],
  ['note', NOTE, ['--about', 'user session, login, logout'], ''],
];

for (const shared of [false, true]) contract(`${shared ? 'shared' : 'own'}: a rule of any kind is replaced without a question only by one that does as much for as long`, (host) => {
  const at = repos(host, shared), s = at.here();
  s.says('Ana changed those rules.');
  CASES.filter(([kind]) => shared || !EVERY[kind].onlyShared).forEach(([kind, old, to, why, other = kind], i) => {
    const id = idIn(ok(s.sutarta(...args(kind, `Old ${i}`, old))));
    const text = other === kind && ['task', 'note'].includes(kind) ? `Old ${i}` : `New ${i}`, command = args(other, text, [...to, '--replaces', id]);
    const said = s.tries(shell(commandOf(command))), yes = s.approval(), label = `${kind} ${old.join(' ')} → ${to.join(' ')}`;
    if (!why) {
      assert.equal(said.asks + said.refused, '', label);
      ok(s.personRuns('end', runs(at, s, command, id), '--why', 'next'));
      return;
    }
    const told = said.asks || said.refused;
    assert.equal(!!said.asks, host.can.includes('ask'), label);
    assert.match(told, new RegExp(`replaces a rule with one that ${why}.*\\nNow: ${kind} "Old ${i}"(?: on|:| for| about) .* \\(Ana, today.*\\nThen: ${other} "${text}"`, 's'), label);
    const alone = s.agentRuns(command);
    assert.equal(alone.status, 4, label);
    assert.match(alone.stderr, /needs the person's approval, and nothing was done/);
    assert.match(at.files().find((f) => f.file.includes(id)).text, /^status: "active"$/m);
    if (said.asks) ok(s.agentShell(yes));
    else {
      assert.match(told, /they can run it themselves, in their own terminal, in this folder:\n.*sutarta remember .*--replaces /);
      ok(s.personRuns(...command));
    }
    const left = alive(at);
    assert.equal(left.length, 1, label);
    ok(s.personRuns('end', path.basename(left[0].file, '.md'), '--why', 'next'));
  });
}, { on: withAsking });

contract('a rule others follow is replaced without a question only by one that reaches them too, whatever its kind', (host) => {
  const at = repos(host, true), s = at.here();
  s.says('Ana changed that.');
  for (const [kind, first, more, asked] of [
    ['note', [], [], false], ['note', [], ['--repos', 'api'], true], ['note', ['--repos', 'api'], [], false],
    ['task', [], ['--audience', 'me'], true], ['task', ['--audience', 'me'], [], false], ['task', ['--repos', 'web,api'], ['--repos', 'web'], true], ['task', ['--repos', 'web'], ['--repos', 'all'], false],
  ]) {
    const id = idIn(ok(s.agentRuns(rule(kind, TEXT, ...first)))), command = rule(kind, TEXT, ...more, '--replaces', id);
    const said = s.tries(shell(commandOf(command)));
    assert.equal(!!(said.asks || said.refused), asked, `${kind} ${first} → ${more}: ${said.asks}${said.refused}`);
    if (asked) assert.match(said.asks || said.refused, /doesn't apply everywhere the old one does/);
    if (asked) ok(s.personRuns(...command));
    ok(s.personRuns('end', runs(at, s, command, id), '--why', 'next'));
  }
}, { on: withAsking });

contract('a hold, a block or a moment rule in other words: nobody is asked, and the agent is told to tell the person', (host) => {
  const at = repos(host, true), s = at.here(), tells = /tell the person in one short sentence what the rule says now/;
  s.says('Ana changed those rules.');
  for (const kind of KINDS.filter((k) => k !== 'task' && k !== 'note')) {
    const first = ok(save(s, kind));
    assert.doesNotMatch(first.stdout, tells, kind);
    const other = ok(s.agentRuns(rule(kind, NEW, '--replaces', idIn(first))));
    assert.match(other.stdout, tells, kind);
    // Another reason, the same words.
    const why = rule(kind, NEW, '--replaces', idIn(other)).map((x) => (x === 'none' ? 'the audit' : x));
    assert.doesNotMatch(ok(s.agentRuns(why)).stdout, tells, kind);
  }
});

contract('a block is not replaced by a line that hides what it does', (host) => {
  const at = repos(host, false), s = at.here();
  s.says('Tidy up.');
  const id = idIn(ok(s.sutarta(...args('block', 'Never wipe it', BLOCK))));
  const weak = commandOf(args('block', 'Wipe it if you like', [...BLOCK.slice(0, 2), '--replaces', id]));
  for (const line of [`env -u SUTARTA_SESSION ${weak}`, `SUTARTA_SESSION= ${weak}`, `X=${id}; ${weak.replace(id, '"$X"')}`, `(${weak})`, `true && ${weak}`, `echo "$(${weak})"`]) assert.ok(s.tries(shell(line)).refused, line);
  assert.equal(alive(at).length, 1);
  // Only text about it, or a rule that replaces nothing.
  for (const line of [`git log --grep '--replaces' | head`, `grep -rn -- --replaces ~/code/sutarta/docs | head -5; echo "$?"`]) quiet(s.tries(shell(line)), line);
}, { on: withAsking });

// --- no moment and no failure leaves no rule ------------------------------------------------------------------

const A = 'One wording', B = 'Another wording', task = (text, ...more) => ['remember', '--kind', 'task', '--text', text, '--who', 'Ana', '--why', 'none', '--task', 'cut a release', '--trigger', 'git tag', ...more];
/** Two doubles, as two people saved them. */
const doubles = (s) => [A, B].map((text) => { const save = () => s.personRuns(...task(text)); const r = save(); return idIn(ok(r.status === 4 ? save() : r)); });
const textsOf = (files) => files.map((f) => f.text.trim().split('\n').pop()).sort();

for (const shared of [false, true]) contract(`${shared ? 'shared' : 'own'}: of two doubles made one, a new rule stands and both end, in whichever words`, (host) => {
  for (const [text, i] of [[A, 1], [B, 0]]) {
    const at = repos(host, shared), s = at.here(), ids = doubles(s);
    const r = ok(s.personRuns(...task(text, '--replaces', ids[i]))), now = idIn(r);
    assert.ok(!ids.includes(now), r.stdout);
    for (const id of ids) assert.match(at.files().find((f) => f.file.includes(id)).text, new RegExp(`ended_why: "replaced by ${now}"`));
    assert.deepEqual(alive(at).map((f) => path.basename(f.file, '.md')), [now]);
    // The same in its own place changes nothing.
    assert.match(ok(s.personRuns(...task(text, '--replaces', now))).stdout, /Already kept as/);
  }
});

for (const shared of [false, true]) contract(`${shared ? 'shared' : 'own'}: two sessions that make one of the same doubles at the same moment, each in other words, never leave none`, async (host) => {
  for (let i = 0; i < 4; i++) {
    const at = repos(host, shared), s = at.here(), [a, b] = doubles(s);
    const { SUTARTA_HOST, SUTARTA_SHARED } = s.handed(), env = { ...process.env, SUTARTA_HOST, SUTARTA_DATA: s.data, ...(shared ? { SUTARTA_SHARED } : {}) };
    const run = (args) => new Promise((done) => { const p = spawn(path.join(REPO, 'scripts/sutarta'), args, { cwd: at.web, env }); let said = ''; for (const o of [p.stdout, p.stderr]) o.on('data', (x) => { said += x; }); p.on('close', () => done(said)); });
    const said = await Promise.all([run(task(A, '--replaces', b)), run(task(B, '--replaces', a))]);
    assert.ok(alive(at).length >= 1, said.join('\n'));
  }
}, { on: drivers.filter((d) => d.name === 'claude-code') });

contract('two machines on a git space that make one of the same doubles, each before the other is seen, never leave none', async (host) => {
  const src = tmpdir(), bare = path.join(tmpdir(), 'rules.git'), away = `${bare}.off`;
  put(src, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start'); git(src, 'clone', '-q', '--bare', src, bare);
  const inSpace = () => execFileSync('git', ['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main']).toString().split('\n').filter((f) => /memories\/.*\.md$/.test(f)).map((file) => ({ file, text: execFileSync('git', ['--git-dir', bare, 'show', `main:${file}`]).toString() }));
  const until = async (is) => { for (let i = 0; i < 150 && !is(); i++) await new Promise((r) => setTimeout(r, 200)); assert.ok(is(), textsOf(inSpace()).join(' | ')); };
  const machine = () => {
    const root = host.project(), data = tmpdir(), start = () => host.session(root, { data, env: { SUTARTA_SHARED: `file://${bare}` } });
    git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
    ok(start().personRuns('shared', 'accept', 'team'));
    return start();
  };
  const one = machine(), [a, b] = doubles(one);
  await until(() => inSpace().length === 2);
  const two = machine();
  fs.renameSync(bare, away);
  ok(one.personRuns(...task(A, '--replaces', b)));
  ok(two.personRuns(...task(B, '--replaces', a)));
  fs.renameSync(away, bare);
  for (const [i, s] of [one, two].entries()) ok(s.personRuns('remember', '--kind', 'task', '--text', `Unrelated ${i}`, '--who', 'Ana', '--why', 'none', '--task', `write docs ${i}`));
  await until(() => inSpace().filter((f) => /^status: "ended"/m.test(f.text)).length === 2 && inSpace().length === 6);
  assert.deepEqual(textsOf(inSpace().filter((f) => /^status: "active"/m.test(f.text))), [B, A, 'Unrelated 0', 'Unrelated 1'].sort());
}, { on: drivers.filter((d) => d.name === 'claude-code') });

for (const shared of [false, true]) contract(`${shared ? 'shared' : 'own'}: a disk that is full at any step of making one of several loses none, and is said in a sentence`, (host) => {
  for (let n = 1, done = false; !done; n++) {
    const at = repos(host, shared), s = at.here(), ids = doubles(s);
    process.env.NODE_OPTIONS = `${PRELOADED.NODE_OPTIONS} --require "${path.join(REPO, 'tests/lib/full-disk.cjs')}"`; process.env.FULL_AT = String(n);
    let r;
    try { r = s.personRuns(...task('Both in one', '--replaces', ids.join(','))); } finally { process.env.NODE_OPTIONS = PRELOADED.NODE_OPTIONS; delete process.env.FULL_AT; }
    const left = textsOf(alive(at)), all = `${n}: ${left.join(' | ')}: ${r.stderr}`;
    done = r.status === 0;
    if (done) { assert.deepEqual(left, ['Both in one'], all); assert.ok(n > 6, 'every write was tried'); continue; }
    assert.ok(left.includes('Both in one') || (left.includes(A) && left.includes(B)), all);
    assert.equal(r.status, 1, all);
    assert.match(r.stderr, /^sutarta remember: .*ENOSPC: no space left on device.*[Tt]ell the person.*\n$/, all);
    if (left.includes('Both in one')) for (const id of ids) assert.equal(r.stderr.includes(id), alive(at).some((f) => f.file.includes(id)), all);
  }
}, { on: drivers.filter((d) => d.name === 'claude-code') });

/** A task rule kept in two spaces, one part in each, by a person whose web and api share in different ones. */
function inTwo(host) {
  const at = repos(host, false), spaces = ['web', 'api'].map((n) => { const d = tmpdir(); put(d, 'repos.json', JSON.stringify({ version: 1, name: `for-${n}`, repos: { [n]: { match: [`example.invalid/acme/${n}`] } } })); return d; });
  const s = host.session(at.web, { data: tmpdir(), env: { SUTARTA_SHARED: spaces.join('\n') } }), files = () => spaces.flatMap((d) => kept(d)).filter((f) => /memories\/[^/]+\.md$/.test(f.file));
  const ids = ok(s.personRuns(...task(A, '--repos', 'web,api'))).stdout.match(/\d{8}-[0-9a-f]{8}/g).slice(0, 2);
  assert.equal(new Set(ids).size, 2);
  return { s, files, ids };
}

contract('a rule split over two spaces is replaced as a whole: its other part has ended, and is not named as one still there', (host) => {
  for (const i of [0, 1]) {
    const { s, files, ids } = inTwo(host), r = ok(s.personRuns(...task(B, '--repos', 'web,api', '--replaces', ids[i])));
    assert.deepEqual(textsOf(alive({ files })), [B, B]);
    assert.ok(!r.stdout.includes(ids[1 - i]) && !/Also about the same thing/.test(r.stdout), r.stdout);
    for (const f of alive({ files })) assert.doesNotMatch(f.text, /^beside:/m);
  }
});

contract('a rule split over two spaces on a full disk: what Claude is told to run again works', (host) => {
  let beside = 0;
  for (let n = 1, done = false; !done; n++) {
    const { s, files, ids } = inTwo(host);
    process.env.NODE_OPTIONS = `${PRELOADED.NODE_OPTIONS} --require "${path.join(REPO, 'tests/lib/full-disk.cjs')}"`; process.env.FULL_AT = String(n);
    let r;
    try { r = s.personRuns(...task(B, '--repos', 'web,api', '--replaces', ids[0])); } finally { process.env.NODE_OPTIONS = PRELOADED.NODE_OPTIONS; delete process.env.FULL_AT; }
    done = r.status === 0;
    const again = /run this again with --replaces ([^\n]*)\.\n$/.exec(r.stderr)?.[1];
    if (!again) continue;
    beside++;
    assert.ok(alive({ files }).some((f) => f.file.includes(again)), `${n}: ${r.stderr}`);
    ok(s.personRuns(...task(B, '--repos', 'web,api', '--replaces', again)));
    assert.deepEqual(textsOf(alive({ files })), [B, B], String(n));
  }
  assert.ok(beside, 'a disk full in the middle leaves both');
}, { on: drivers.filter((d) => d.name === 'claude-code') });

contract('a task rule or a note in other words is asked about, and both are shown whole', (host) => {
  const at = repos(host, true), s = at.here(), long = `Never drop the sessions table: ${'logins live there and '.repeat(12)}Ben checks it`;
  s.says('Ana changed those rules.');
  for (const kind of ['task', 'note']) {
    const id = idIn(ok(s.agentRuns(rule(kind, long)))), command = rule(kind, '.', '--replaces', id), said = s.tries(shell(commandOf(command))), told = said.asks || said.refused;
    assert.match(told, new RegExp(`replaces a rule with one that says something else.*\\nNow: ${kind} "${long}".*\\nThen: ${kind} "\\."`, 's'), kind);
    assert.equal(!!said.asks, host.can.includes('ask'));
    assert.equal(s.agentRuns(command).status, 4, kind);
    ok(s.personRuns('end', id, '--why', 'next'));
  }
}, { on: withAsking });
