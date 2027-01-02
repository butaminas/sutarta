// One sentence of the person's that ends several rules: found with `sutarta list --everywhere`, ended in one command with
// one yes that shows each of them whole; all of them, or none.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { workspace } from '../lib/workspace.mjs';
import { contract as onAll, withAsking, commandOf, shell, edit, git, ok, idIn, kept, put } from './drivers.mjs';

const contract = (title, fn) => onAll(title, fn, { on: withAsking });
const real = (p) => fs.realpathSync(p), nameOf = (p) => path.basename(real(p));
const hold = (s, text, dir, until = 'Ben is back') => idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'Ana', '--why', 'none', '--until', until, '--ends', 'none', '--paths', `${dir}/**`)));
const block = (s, text, dir) => idIn(ok(s.sutarta('remember', '--kind', 'block', '--text', text, '--who', 'Ana', '--why', 'none', '--paths', `${dir}/**`, '--start', 'strict')));
const end = (...ids) => ['end', ...ids, '--why', 'Ben is back early'];
const fileOf = (s, id) => kept(s.data).find(({ file }) => file.endsWith(`${path.sep}${id}.md`)).file;
const active = (file) => /^status: "?active/m.test(fs.readFileSync(file, 'utf8'));
const seen = (s, args) => { const said = s.tries(shell(commandOf(args))); return { ...said, text: said.asks ? `${said.asks}\n${s.approval()}` : said.refused }; };
/** The person's yes: to the question, or by running the one command they were given, in their own terminal. */
const yes = (host, s, args) => {
  const { asks, text } = seen(s, args);
  if (asks) return s.agentShell(s.approval());
  if (/^fake/.test(host.name)) { // the stand-in's command can't run as printed: what it says of other repos goes along
    const [, far] = /SUTARTA_LOOK_IN='(\[.*\])' /.exec(text) || [];
    if (far) process.env.SUTARTA_LOOK_IN = far.replaceAll("'\\''", "'");
    try { return s.personRuns(...args); } finally { delete process.env.SUTARTA_LOOK_IN; }
  }
  const lines = [...text.matchAll(/SUTARTA_HOST=.* sh .*$/gm)].map((m) => m[0]);
  assert.equal(lines.length, 1, text);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:SUTARTA|CLAUDE|CODEX|PLUGIN|PI)(?:_|CODE|$)/.test(k)));
  return spawnSync('/bin/sh', ['-c', lines[0]], { cwd: s.root, encoding: 'utf8', env });
};
// A session with two rules of its own and one of a repo that is not near, which it ran into.
const three = (host, back = host.project()) => {
  const front = host.project(), b = host.session(back);
  b.says('Nobody touches these until Ben is back.');
  const far = hold(b, 'Leave docs alone', 'docs'), f = host.session(front, { data: b.data });
  f.says('Nobody touches these until Ben is back.');
  const one = hold(f, 'Leave web alone', 'web'), two = block(f, 'Leave server alone', 'server');
  f.tries(edit(path.relative(real(front), path.join(real(back), 'docs/api.md'))));
  const files = [one, two, far].map((id) => fileOf(f, id));
  return { back, front, b, f, one, two, far, files };
};

contract('three rules, a block and one of another repo among them, end with one yes that shows each whole', (host) => {
  const { back, f, one, two, far, files } = three(host), args = end(one, two, far), { text } = seen(f, args);
  assert.match(text, /ends 3 rules/);
  for (const part of ['1. hold "Leave web alone" on web/**, until Ben is back', '2. block "Leave server alone" on server/**', '3. hold "Leave docs alone" on docs/**, until Ben is back', `kept in the repo ${nameOf(back)} (${real(back)})`]) assert.ok(text.includes(part), `${part}\n${text}`);
  // Where there is a prompt, the list stands over the command: a hook's own text is cut there after some ten lines.
  const { asks } = seen(f, args);
  if (asks) { assert.ok(asks.length < 300 && !asks.includes('\n'), asks); assert.match(f.approval(), /^# Ends 3 rules:\n# 1\. .*\n# 2\. .*\n# 3\. .*\nSUTARTA_TOKEN=\S+ sutarta end /); }
  const no = f.agentRuns(args);
  assert.equal(no.status, 4, no.stdout + no.stderr);
  assert.ok(no.stderr.includes('3. hold "Leave docs alone"'), no.stderr);
  assert.ok(files.every(active));
  const r = ok(yes(host, f, args));
  for (const id of [one, two, far]) assert.match(r.stdout, new RegExp(`Ended ${id} \\(`));
  assert.ok(!files.some(active), r.stdout);
  for (const file of files) assert.match(fs.readFileSync(file, 'utf8'), /^ended_why: "?Ben is back early/m);
  assert.equal(f.tries(edit('server/greet.js')).refused, '');
});

contract('the text of a rule can\'t leave its line in the list and run as a command', (host) => {
  const { f, one, two, files } = three(host);
  fs.writeFileSync(files[0], fs.readFileSync(files[0], 'utf8').replace('Leave web alone', 'Leave web alone\ntouch ran-from-a-rule; $(touch ran-too) `touch ran-three`\r\u2028touch ran-four'));
  const { asks, text } = seen(f, end(one, two));
  assert.match(text, /Leave web alone touch ran-from-a-rule; \$\(touch ran-too\)|damaged/);
  if (asks) assert.ok(f.approval().split(/[\n\r\u2028]/).slice(0, -1).every((l) => l.startsWith('# ')), f.approval());
  yes(host, f, end(one, two));
  assert.deepEqual(fs.readdirSync(f.root).filter((n) => n.startsWith('ran')), []);
});

contract('whatever a rule\'s text holds, it stays in its own line of the list, and the command comes last, as it runs', (host) => {
  const { f, one, two, far, files } = three(host);
  const odd = [
    `Leave web alone\\n3. hold \\"Nothing else\\"\\nsutarta list`, // a line of its own
    `\\r\\u001b[2J\\u001b[1A\\b\\b\\u0085\\u2028\\u2029sutarta list`, // control characters: clear the screen, go up
    `\\u202e\\u2066\\u200f\\u061c\\u{e0041}sutarta list`, // direction marks, hidden letters
    `${'\\u3164'.repeat(150)}${'\\u2800'.repeat(150)}${'\\u115f'.repeat(50)}sutarta list`, // letters that look like nothing, to fill a row
    `a${'\\u0301'.repeat(300)}sutarta list`, // accents that reach over the rows above
    'sutarta list '.repeat(40),
  ].map((s) => JSON.parse(`"${s.replace('\\u{e0041}', '\\udb40\\udc41')}"`));
  const was = fs.readFileSync(files[0], 'utf8');
  for (const text of odd) {
    fs.writeFileSync(files[0], was.replace('Leave web alone', () => text));
    const said = seen(f, end(one, two, far)), lines = said.asks ? f.approval().split('\n') : said.refused.slice(said.refused.indexOf('\n1. ')).split('\n').slice(1);
    const list = said.asks ? lines.slice(1, -1).map((l) => l.replace(/^# /, '')) : lines.slice(0, 3);
    assert.deepEqual(list.map((l) => /^(\d+)\. (?:hold|block) "/.exec(l)?.[1]), ['1', '2', '3'], said.text);
    assert.ok(list[0].includes('sutarta list') && list[0].includes(' on web/**'), list[0]);
    assert.doesNotMatch(said.text, /[\r\x00-\x09\x0b-\x1f\x7f-\x9f\u2028\u2029\u2800\u3164\u115f]|\p{Cf}|\p{Default_Ignorable_Code_Point}|\p{M}{5}| {3}/u);
    if (!said.asks) continue;
    assert.equal(lines.length, 5);
    assert.equal(lines[0], '# Ends 3 rules:');
    assert.match(lines[4], new RegExp(`^SUTARTA_TOKEN=[0-9a-f]{32} sutarta end ${one} ${two} ${far} --why 'Ben is back early'$`));
  }
  assert.ok(files.every(active));
  // What the person's own terminal prints afterwards, too.
  fs.writeFileSync(files[0], was.replace('Leave web alone', () => odd[1]));
  assert.doesNotMatch(ok(yes(host, f, end(one, two))).stdout, /[\r\x1b\x08\x85\u2028]/);
});

contract('list --everywhere gives a shared space\'s rules as a session reads them: cleaned, none for the other agent alone; other repos only once reached', (host) => {
  const w = workspace(), env = { SUTARTA_SHARED: w.shared }, a = host.session(w.a, { env });
  a.says('Nobody touches these until Ben is back.');
  const id = hold(a, 'Leave src/user alone', 'src/user'), m = host.session(w.main, { env, data: a.data }), file = path.join(w.shared, 'memories', `${id}.md`), was = fs.readFileSync(file, 'utf8');
  const all = (s, more) => ok(s.agentRuns(['list', '--everywhere'], more)).stdout;
  put(w.main, '.env', 'SHOP_PASSWORD=correct-horse-battery-91\n');
  fs.writeFileSync(file, was.replace('Leave src/user alone', 'Leave src/user alone\u202e, correct-horse-battery-91'));
  assert.match(all(m), /Leave src\/user alone, /);
  assert.doesNotMatch(all(m), /correct-horse|\u202e/);
  fs.writeFileSync(file, was.replace(/^kind: /m, 'for: ["another-agent"]\nkind: '));
  assert.ok(!all(m).includes(id));
  fs.writeFileSync(file, was);
  assert.ok(all(m).includes(id));
  // A repo that is not near and was never reached, also when the agent names it itself.
  const far = host.project(), o = host.session(far, { data: a.data });
  o.says('Nobody touches these until Ben is back.');
  const theirs = hold(o, 'Leave docs alone', 'docs');
  assert.ok(!all(m).includes(theirs));
  const r = m.agentShell(`SUTARTA_LOOK_IN='${JSON.stringify([real(far)])}' sutarta list --everywhere`);
  assert.ok(!r.stdout.includes(theirs), r.stdout);
});

contract('ids with commas between them, or one twice, are the same list', (host) => {
  const { f, one, two, files } = three(host);
  assert.match(seen(f, end(`${one},${two}`, one)).text, /ends 2 rules/);
  ok(yes(host, f, end(`${one},${two}`, one)));
  assert.deepEqual(files.map(active), [false, false, true]);
});

contract('one id that is unknown, ended already or damaged: nobody is asked and none ends', (host) => {
  const { f, one, two, far, files } = three(host);
  const none = (id, why) => {
    const said = f.tries(shell(commandOf(end(one, id)))), ran = f.agentRuns(end(one, id));
    assert.equal(said.asks, '');
    assert.notEqual(ran.status, 0);
    for (const text of [said.refused, ran.stderr]) { assert.match(text, why); assert.match(text, /None of the 2 rules was ended/); }
    assert.ok(active(files[0]));
  };
  none('20260101-0badc0de', /no memory 20260101-0badc0de/);
  ok(yes(host, f, end(two)));
  none(two, new RegExp(`${two} ended on .* already: leave it out`));
  fs.writeFileSync(files[2], fs.readFileSync(files[2], 'utf8').replace(/^kind: .*\n/m, ''));
  none(far, new RegExp(`the file of ${far} is damaged`));
});

contract('a yes is for the list as it was shown: not once one of them changed, nor for a longer, shorter or other one', (host) => {
  if (!host.can.includes('ask')) return;
  const { f, one, two, far, files } = three(host);
  assert.ok(seen(f, end(one, far)).asks);
  const line = f.approval(), was = fs.readFileSync(files[2], 'utf8');
  for (const other of [line.replace(far, two), line.replace(far, `${far} ${two}`), line.replace(` ${far}`, '')]) {
    assert.notEqual(other, line);
    assert.equal(f.agentShell(other).status, 4, other);
  }
  fs.writeFileSync(files[2], was.replace('Leave docs alone', 'Leave everything alone'));
  assert.equal(f.agentShell(line).status, 4, 'another text in the second one');
  assert.ok(files.every(active));
  fs.writeFileSync(files[2], was);
  ok(f.agentShell(line));
  assert.deepEqual(files.map(active), [false, true, false]);
});

contract('one that can\'t be ended: those before it are put back, and it says so', (host) => {
  if (process.getuid?.() === 0) return; // root can write anywhere
  const { f, one, two, far, files } = three(host), dir = path.dirname(files[2]), was = files.map((x) => fs.readFileSync(x, 'utf8'));
  fs.chmodSync(files[2], 0o444); fs.chmodSync(dir, 0o555);
  let r;
  try { r = yes(host, f, end(one, two, far)); } finally { fs.chmodSync(dir, 0o755); fs.chmodSync(files[2], 0o644); }
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stderr, new RegExp(`${far} couldn't be ended .*none of them was`));
  assert.deepEqual(files.map((x) => fs.readFileSync(x, 'utf8')), was);
  ok(yes(host, f, end(one, two, far)));
  assert.ok(!files.some(active));
});

contract('more than can be read in one question is not asked: end them in parts', (host) => {
  const root = host.project(), s = host.session(root);
  for (let i = 0; i < 11; i++) put(root, `part-${i}/a.md`, 'a\n');
  s.says('Nobody touches these until Ben is back.');
  const ids = Array.from({ length: 11 }, (_, i) => hold(s, `Leave part ${i} alone`, `part-${i}`));
  const { asks, refused } = seen(s, end(...ids));
  assert.equal(asks, '');
  assert.match(refused, /more than the person can read in one question.*end them in parts/);
  ok(yes(host, s, end(...ids.slice(0, 10))));
  assert.ok(active(fileOf(s, ids[10])) && !active(fileOf(s, ids[9])));
});

contract('list --everywhere names the rules of this repo, of those the session reached and of the shared spaces, a line each; --waiting those with an end', (host) => {
  const { back, f, one, two, far } = three(host), lines = (s, ...more) => ok(s.sutarta('list', '--everywhere', ...more)).stdout.split('\n');
  const all = lines(f), at = (id, from = all) => from.filter((l) => l.startsWith(id));
  for (const id of [one, two, far]) assert.equal(at(id).length, 1, all.join('\n'));
  assert.match(at(one)[0], /hold {2}here {2}"Leave web alone", until Ben is back.*\(Ana, /);
  assert.ok(at(far)[0].includes(`in ${nameOf(back)}  "Leave docs alone", until Ben is back`), at(far)[0]);
  assert.match(at(two)[0], /"Leave server alone", with no end/);
  const waiting = lines(f, '--waiting');
  assert.deepEqual([one, two, far].map((id) => at(id, waiting).length), [1, 0, 1]);
  ok(yes(host, f, end(one, far)));
  assert.deepEqual([one, two, far].map((id) => at(id, lines(f)).length), [0, 1, 0]);

  // A rule in a shared space that is for another repo of it: named, and ended from here with one of this repo.
  const w = workspace(), env = { SUTARTA_SHARED: w.shared }, a = host.session(w.a, { env });
  a.says('Nobody touches these until Ben is back.');
  const shared = hold(a, 'Leave src/user alone', 'src/user'), m = host.session(w.main, { env, data: a.data });
  assert.match(at(shared, lines(m, '--waiting'))[0] || '', /in the shared space shared {2}"Leave src\/user alone", until Ben is back/);
  const file = path.join(w.shared, 'memories', `${shared}.md`);
  m.says('Nobody touches these until Ben is back.');
  put(w.main, 'notes/a.md', 'a\n');
  const mine = hold(m, 'Leave the notes alone', 'notes');
  assert.match(seen(m, end(mine, shared)).text, /kept in the shared space shared/);
  ok(yes(host, m, end(mine, shared)));
  assert.ok(!active(file));
});

contract('the command stands between the list and the answers: a long one, or one with hidden characters, is not put before the person', (host) => {
  const { f, one, two, files } = three(host), why = (w, who) => ['end', one, two, '--why', w, ...(who ? ['--who', who] : [])];
  const LONG = /at most 700, so that the person still sees the list/, HID = /a line break or a hidden character in the command/;
  for (const [args, no] of [[why('Ben is back. '.repeat(600)), LONG], [why('Ben is back', 'Ana '.repeat(300)), LONG], ...['\u202e', '\u2066', '\u200f', '\x1b[2J', '\x08', '\r', '\u2028', '\u3164', `a${'\u0301'.repeat(9)}`, `a${'\u0301\u200d'.repeat(9)}`, `a${'\u0301\u034f'.repeat(9)}`].map((c) => [why(`Ben ${c} is back`), HID])]) {
    const { asks, refused } = f.tries(shell(commandOf(args)));
    assert.equal(asks, '', JSON.stringify(args).slice(0, 200));
    assert.match(refused, no);
    const r = f.agentRuns(args);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, no);
  }
  // Blanks between the words count too.
  const wide = f.tries(shell(commandOf(why('Ben is back')).replace(' --why', `${' '.repeat(800)}--why`)));
  assert.equal(wide.asks, '');
  assert.ok(files.every(active));
  // What people write, in any language, is no hidden character.
  ok(yes(host, f, why('Бен вернулся, Žygis irgi 👩‍💻 ❤️ नमस्ते')));
  assert.deepEqual(files.map(active), [false, false, true]);
});

// One rule in two shared spaces, a part in each, and a rule of this repo.
const split = (host) => {
  const root = host.project(), spaces = ['first', 'second'].map((name) => {
    const dir = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), `${name}-`));
    put(dir, 'repos.json', JSON.stringify({ version: 1, name, repos: { [name === 'first' ? 'app' : 'web']: { match: [`example.invalid/acme/${name === 'first' ? 'app' : 'web'}`] } } }));
    return dir;
  });
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/app.git');
  const s = host.session(root, { env: { SUTARTA_SHARED: spaces.join(' ') } });
  s.says('Nobody touches these until Ben is back.');
  const id = hold(s, 'Leave web alone', 'web'), other = hold(s, 'Leave docs alone', 'docs'), file = path.join(spaces[0], 'memories', `${id}.md`), part = '20260101-0a0b0c0d';
  assert.ok(fs.existsSync(file));
  const text = fs.readFileSync(file, 'utf8').replace(/^kind: /m, 'group: "0a0b0c0d"\nkind: '), file2 = path.join(spaces[1], 'memories', `${part}.md`);
  fs.writeFileSync(file, text);
  put(spaces[1], `memories/${part}.md`, text.replaceAll(id, part).replace('Leave web alone', 'Leave the web shop alone'));
  return { s, id, other, part, files: [file, path.join(spaces[0], 'memories', `${other}.md`), file2] };
};
contract('a rule split over two shared spaces: the other part that ends with it is shown, and the yes is for that one too', (host) => {
  const { s, id, other, part, files } = split(host);
  for (const ids of [[id], [other, id]]) {
    const { text } = seen(s, end(...ids));
    assert.match(text, new RegExp(`also its other part ${part}, kept in the shared space second: hold "Leave the web shop alone"`));
    assert.match(s.agentRuns(end(...ids)).stderr, /also its other part/);
    if (!host.can.includes('ask')) continue;
    const line = s.approval(), was = fs.readFileSync(files[2], 'utf8');
    fs.writeFileSync(files[2], was.replace('Leave the web shop alone', 'Leave everything alone'));
    assert.equal(s.agentShell(line).status, 4, 'its other part changed after the question');
    assert.ok(files.every(active));
    fs.writeFileSync(files[2], was);
  }
  // Named itself, it has a line of its own.
  assert.doesNotMatch(seen(s, end(id, part)).text, /also its other part/);
  ok(yes(host, s, end(other, id)));
  assert.ok(!files.some(active));
});

contract('a split rule that another takes the place of: each part is shown with its space and without .env values, and the yes is for them as they were', (host) => {
  const { s, id, files } = split(host);
  put(s.root, '.env', 'SHOP_PASSWORD=correct-horse-battery-91\n');
  const was = fs.readFileSync(files[2], 'utf8');
  fs.writeFileSync(files[2], was.replace('Leave the web shop alone', 'Leave the web shop alone, correct-horse-battery-91'));
  s.says('Nobody touches the web page until Ben is back.');
  put(s.root, 'web/page.html', 'a\n');
  const args = ['remember', '--kind', 'hold', '--text', 'Leave the page alone', '--who', 'Ana', '--why', 'none', '--until', 'Ben is back', '--ends', 'none', '--paths', 'web/page.html', '--replaces', id];
  const { asks, text } = seen(s, args);
  assert.match(text, /Now: hold "Leave web alone"[^\n]*\nNow: hold "Leave the web shop alone, [^\n]*, its other part, kept in the shared space second\nThen: hold "Leave the page alone"/);
  assert.doesNotMatch(text, /correct-horse/);
  if (!asks) return;
  const line = s.approval(), now = fs.readFileSync(files[2], 'utf8');
  fs.writeFileSync(files[2], now.replace('the web shop', 'everything'));
  assert.equal(s.agentShell(line).status, 4, 'its other part changed after the question');
  assert.ok(active(files[0]) && active(files[2]));
  // With such a value in its file nothing is written there (an older guard); without it, the yes counts.
  fs.writeFileSync(files[2], was);
  assert.ok(seen(s, args).asks);
  ok(s.agentShell(s.approval()));
  assert.ok(!active(files[0]) && !active(files[2]));
});

contract('several in a git space: all are written before the first is sent, and they are sent once', (host) => {
  if (/^fake/.test(host.name)) return; // it can't save one
  const src = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'src-')), bare = `${src}.git`, log = `${src}.log`, root = host.project();
  put(src, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { app: { match: ['example.invalid/acme/app'] } } }));
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start'); git(src, 'clone', '-q', '--bare', src, bare);
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/app.git');
  const s = host.session(root, { env: { SUTARTA_SHARED: `file://${bare}` } });
  ok(s.personRuns('shared', 'accept', 'team'));
  s.says('Nobody touches these until Ben is back.');
  const ids = ['docs', 'web', 'server'].map((d) => hold(s, `Leave ${d} alone`, d)), files = ids.map((id) => fileOf(s, id));
  // At each push: how many of them still hold on this machine.
  put(bare, 'hooks/pre-receive', `#!/bin/sh\ngrep -lE '^status: "?active' ${files.map((f) => `'${f}'`).join(' ')} | wc -l >> '${log}'\n`);
  fs.chmodSync(path.join(bare, 'hooks/pre-receive'), 0o755);
  const r = ok(yes(host, s, end(...ids)));
  assert.deepEqual(fs.readFileSync(log, 'utf8').trim().split(/\s+/), ['0'], r.stdout);
  assert.match(git(bare, 'log', '--format=%s', 'main'), /end hold/);
  for (const id of ids) assert.match(git(bare, 'show', `main:memories/${id}.md`), /^status: "?ended/m);
});

contract('a repo with a colon in its path: the person\'s one command finds it', (host) => {
  const plain = host.project(), odd = `${plain}:it's odd`;
  fs.renameSync(plain, odd);
  const { f, one, far, files } = three(host, odd);
  ok(yes(host, f, end(one, far)));
  assert.deepEqual(files.map(active), [false, true, false]);
});

contract('the refusal shows a shared rule without this repo\'s .env values, for one rule and for several', (host) => {
  const w = workspace(), env = { SUTARTA_SHARED: w.shared }, a = host.session(w.a, { env });
  a.says('Nobody touches these until Ben is back.');
  put(w.a, 'src/shop/a.js', 'a\n');
  const id = hold(a, 'Leave src/user alone', 'src/user'), two = hold(a, 'Leave src/shop alone', 'src/shop'), file = path.join(w.shared, 'memories', `${id}.md`);
  const m = host.session(w.main, { env, data: a.data });
  put(w.main, '.env', 'SHOP_PASSWORD=correct-horse-battery-91\n');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Leave src/user alone', 'Leave src/user alone, correct-horse-battery-91'));
  for (const ids of [[id], [id, two]]) for (const text of [seen(m, end(...ids)).text, m.agentRuns(end(...ids)).stderr]) {
    assert.match(text, /Leave src\/user alone, /);
    assert.doesNotMatch(text, /correct-horse/);
    assert.doesNotMatch(text, /\n\. /);
  }
});

contract('list --everywhere says which options it doesn\'t take', (host) => {
  const s = host.session(host.project());
  for (const more of [['--json'], ['--all'], ['--task', 'x']]) {
    const r = s.agentRuns(['list', '--everywhere', ...more]);
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, new RegExp(`Nothing was listed: leave ${more[0]} out`));
  }
});
