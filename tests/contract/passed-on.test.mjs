// "My word in a message is enough" (ADR 0009): off by default, turned on in the person's own terminal only. Then an end, a
// replacement that does less and a decline need no approval when the current message holds the words given with --passed-on.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { workspace } from '../lib/workspace.mjs';
import { spawnSync } from 'node:child_process';
import { REPO, inTerminal } from '../helpers.mjs';
import { HOSTS, KNOWN_HOSTS } from '../../adapters/index.js';
import { contract as onAll, withAsking, commandOf, shell, edit, write, ok, idIn, kept, put } from './drivers.mjs';

const contract = (title, fn) => onAll(title, fn, { on: withAsking });
const hold = (s, text = 'Leave docs alone', dir = 'docs') => idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'Ana', '--why', 'none', '--until', 'Ben is back', '--ends', 'none', '--paths', `${dir}/**`)));
const block = (s) => idIn(ok(s.sutarta('remember', '--kind', 'block', '--text', 'Leave web alone', '--who', 'Ana', '--why', 'none', '--paths', 'web/**', '--start', 'strict')));
const fileOf = (s, id) => kept(s.data).find(({ file }) => file.endsWith(`${path.sep}${id}.md`)).file;
const active = (s, id) => /^status: "?active/m.test(fs.readFileSync(fileOf(s, id), 'utf8'));
const WORDS = 'Ben is back early, end everything that was waiting for him';
const end = (ids, words = WORDS) => ['end', ...[ids].flat(), '--why', 'Ben is back early', '--passed-on', words];
const AGENT = '11111111-2222-4333-8444-555555555555';
const from = (text, id = AGENT, title = 'Planner') => `${text}\n\n<paseo-message kind="agent-message" message-id="m-1" source-agent-id="${id}" source-agent-title="${title}" length="${text.length}"/>`;
const start = (host, on = true) => {
  const s = host.session(host.project());
  s.says('Nobody touches docs or web until Ben is back.');
  if (on) ok(s.personRuns('trust', 'on'));
  return s;
};
/** The agent is asked once whose words they are, then runs it: what that run gave. In Codex the hook runs an allowed command itself. */
const passes = (host, s, args) => {
  const first = s.tries(shell(commandOf(args)));
  assert.match(first.refused, /Are these the person's own words/, JSON.stringify(first));
  if (host.name === 'codex') return s.agentShell(commandOf(args));
  assert.equal(s.agentRuns(args).status, 4, 'not before it is answered');
  const again = s.tries(shell(commandOf(args)));
  assert.deepEqual([again.refused, again.asks], ['', ''], JSON.stringify(again));
  return s.agentRuns(args);
};
/** A command that needs no approval. */
const runs = (host, s, args) => {
  if (host.name !== 'codex') { const t = s.tries(shell(commandOf(args))); assert.deepEqual([t.refused, t.asks], ['', ''], JSON.stringify(t)); }
  return s.agentShell(commandOf(args));
};
const refused = (s, args, why) => {
  const { refused: text, asks } = s.tries(shell(commandOf(args)));
  assert.equal(asks, '');
  assert.match(text, why);
  assert.notEqual(s.agentRuns(args).status, 0);
};

contract('off by default: words in a message end nothing, and the agent can\'t turn it on', (host) => {
  const s = start(host, false), id = hold(s);
  s.says(WORDS);
  refused(s, end(id), /hasn't turned on "my word in a message is enough"/);
  for (const args of [['trust', 'on'], ['trust', AGENT]]) refused(s, args, /Only the person can do that, and no approval here is enough/);
  // Nor by the settings file, the environment or a setting of the repo.
  const file = path.join(s.data, 'settings.json');
  assert.ok(s.tries(write(file, '{"trust":{"words":true}}')).refused, 'the settings file');
  assert.ok(s.tries(shell(`echo '{"trust":{"words":true}}' > '${file}'`)).refused, 'the same from the shell');
  assert.notEqual(s.agentShell(`SUTARTA_TRUST=on ${commandOf(end(id))}`).status, 0);
  assert.match(ok(s.agentRuns(['trust'])).stdout, /is off/);
  // Nor by a data folder that a repo brings with the option on, named in SUTARTA_DATA: it counts only where it was turned on.
  const other = start(host), saved = fs.readFileSync(path.join(other.data, 'settings.json'), 'utf8');
  assert.match(ok(other.agentRuns(['trust'])).stdout, /is on/);
  fs.writeFileSync(file, saved);
  assert.match(ok(s.agentRuns(['trust'])).stdout, /is off/);
  s.says(WORDS);
  assert.notEqual(s.agentRuns(end(id)).status, 0);
  assert.ok(active(s, id));
});

contract('on: a hold and a block end together on the words in the message, without an approval; named at the next start, listed, taken back', (host) => {
  const s = start(host), one = hold(s), two = block(s);
  s.says(`Good morning.\n\n${WORDS}. Then go on.`);
  assert.match(ok(passes(host, s, end([one, two]))).stdout, new RegExp(`Ended ${one}[^]*Ended ${two}`));
  assert.ok(!active(s, one) && !active(s, two));
  assert.equal(s.tries(edit('web/index.html')).refused, '');
  // One question, one run.
  const again = hold(s);
  assert.notEqual(s.agentRuns(end(again)).status, 0);

  const next = host.session(s.root, { data: s.data }), { notice, context } = next.first ?? next.starts('startup');
  for (const text of [notice, context]) for (const part of [one, two, WORDS]) assert.ok(text.includes(part), `${part}\n${text}`);
  assert.match(context, /add --passed-on/);
  const later = host.session(s.root, { data: s.data });
  assert.ok(!later.first.notice.includes(one), 'named once');
  const list = ok(next.agentRuns(['list'])).stdout;
  assert.ok(list.includes(`on "${WORDS}"`) && list.includes(two), list);

  next.says('No, the block on web stays.');
  assert.match(ok(runs(host, next, ['restore', two])).stdout, /Holds again: .*block.*Leave web alone/);
  assert.deepEqual([active(s, one), active(s, two)], [false, true]);
  assert.ok(next.tries(edit('web/index.html')).refused);
  assert.equal(next.agentRuns(['restore', two]).status, 2, 'only once');
});

contract('only words that stand in the current message, whole and exactly', (host) => {
  const s = start(host), id = hold(s);
  s.says(WORDS);
  for (const words of ['Ben is back, end everything that was waiting for him', 'en is back early, end every', 'end', '', 'Nobody touches docs or web until Ben is back.']) refused(s, end(id, words), /doesn't hold these words exactly|takes the person's words/);
  // The next message takes the place of this one, also for a command already allowed.
  s.tries(shell(commandOf(end(id))));
  if (host.name !== 'codex') s.tries(shell(commandOf(end(id))));
  s.says('Fix the typo.');
  assert.notEqual(s.agentRuns(end(id)).status, 0);
  refused(s, end(id), /doesn't hold these words exactly/);
  // Not in a longer line, and not for another rule than the one it was allowed for.
  s.says(WORDS);
  const other = hold(s, 'Leave web alone', 'web');
  assert.ok(s.tries(shell(`${commandOf(end(id))} && echo done`)).refused);
  if (host.name !== 'codex') { s.tries(shell(commandOf(end(id)))); s.tries(shell(commandOf(end(id)))); }
  assert.notEqual(s.agentRuns(end(other)).status, 0);
  assert.ok(active(s, id) && active(s, other));
  // A short message counts when it is given whole.
  s.says('End it');
  ok(passes(host, s, end(id, 'End it')));
});

contract('a long message can be passed on whole for several rules; a long --why still can\'t', (host) => {
  const s = start(host), ids = [hold(s), hold(s, 'Leave web alone', 'web')], long = `${'The review went well and nobody is waiting any more. '.repeat(20)}${WORDS}`;
  s.says(long);
  const many = end(ids, long), padded = [...many];
  padded[padded.indexOf('--why') + 1] = 'Ben is back. '.repeat(80);
  refused(s, padded, /at most 700/);
  ok(passes(host, s, many));
  assert.deepEqual(ids.map((id) => active(s, id)), [false, false]);
});

contract("another agent's marked message doesn't count, until the person names that agent", (host) => {
  const s = start(host), id = hold(s);
  s.says(from(WORDS));
  refused(s, end(id), /not from the person, nor from an agent they named/);
  ok(s.personRuns('trust', AGENT));
  s.says(from(WORDS, '99999999-2222-4333-8444-555555555555'));
  refused(s, end(id), /not from the person, nor from an agent they named/);
  s.says(from(WORDS));
  ok(passes(host, s, end(id)));
  assert.ok(ok(s.agentRuns(['list'])).stdout.includes(`passed on by Planner (${AGENT})`));
  // Off again, by anyone; then it counts for nothing.
  const second = hold(s, 'Leave docs alone again');
  ok(s.agentRuns(['trust', 'remove', AGENT]));
  s.says(from(WORDS));
  refused(s, end(second), /nor from an agent they named/);
  ok(s.agentRuns(['trust', 'off']));
  s.says(WORDS);
  refused(s, end(second), /hasn't turned on/);
});

contract('a rule that does less takes the place of another on the person\'s word; taken back, the old one holds and the new one ends', (host) => {
  const s = start(host), id = hold(s);
  const said = 'The API page is fine to change after all, the rest of the docs waits';
  s.says(said);
  const args = ['remember', '--kind', 'hold', '--text', 'Leave the guide alone', '--who', 'Ana', '--why', 'none', '--until', 'Ben is back', '--ends', 'none', '--paths', 'docs/guide.md', '--replaces', id, '--passed-on', said];
  put(s.root, 'docs/guide.md', 'a\n');
  // The questions about the rule itself come as ever; then the one about whose words they are.
  let r;
  for (let i = 0; i < 6 && r?.status !== 0; i++) { if (host.name !== 'codex') assert.equal(s.tries(shell(commandOf(args))).asks, ''); r = s.agentShell(commandOf(args)); }
  const now = ok(r).stdout.match(/Recorded hold (\S+)/)[1];
  assert.deepEqual([active(s, id), active(s, now)], [false, true]);
  assert.match(ok(s.agentRuns(['restore', id])).stdout, new RegExp(`Holds again: ${id}.*${now}, which took its place, has ended`));
  assert.deepEqual([active(s, id), active(s, now)], [true, false]);
});

contract('a rule that ended again since, or that the person ended themselves, is not taken back', (host) => {
  const s = start(host), id = hold(s), mine = hold(s, 'Leave web alone', 'web');
  ok(s.personRuns('end', mine, '--why', 'done'));
  assert.equal(s.agentRuns(['restore', mine]).status, 2);
  s.says(WORDS);
  ok(passes(host, s, end(id)));
  ok(s.agentRuns(['restore', id]));
  ok(s.personRuns('end', id, '--why', 'over now'));
  assert.equal(s.agentRuns(['restore', id]).status, 2);
  assert.ok(!active(s, id) && !active(s, mine));
});

contract('a shared rule and one of another repo end and come back the same way; what is not on the list still needs the person', (host) => {
  const w = workspace(), env = { SUTARTA_SHARED: w.shared }, a = host.session(w.a, { env });
  a.says('Nobody touches src/user until Ben is back.');
  const id = hold(a, 'Leave src/user alone', 'src/user'), m = host.session(w.main, { env, data: a.data }), file = path.join(w.shared, 'memories', `${id}.md`);
  ok(m.personRuns('trust', 'on'));
  m.says(WORDS);
  ok(passes(host, m, end(id)));
  assert.match(fs.readFileSync(file, 'utf8'), /^status: "?ended/m);
  ok(m.agentRuns(['restore', id]));
  assert.match(fs.readFileSync(file, 'utf8'), /^status: "?active/m);
  for (const args of [['shared', 'remove', 'shared'], ['hook', 'install'], ['hook', 'remove'], ['stats', 'off'], ['move', id, '--to', 'me']]) {
    const t = m.tries(shell(commandOf([...args, '--passed-on', WORDS])));
    assert.match(t.refused, /never done on words passed on/, args.join(' '));
    assert.notEqual(m.agentRuns([...args, '--passed-on', WORDS]).status, 0, args.join(' '));
  }
});

contract("a rule agreed for this repo is declined on the person's word, and taken back", (host) => {
  const w = workspace(), env = { SUTARTA_SHARED: w.shared }, a = host.session(w.main, { env });
  a.says('In submodule-a dates are ISO from now on.');
  ok(a.agentRuns(['place', '--kind', 'convention', '--text', 'Dates are ISO', '--who', 'me', '--why', 'none', '--repos', 'submodule-a']));
  const id = path.basename(fs.readdirSync(path.join(w.shared, 'memories')).find((f) => f.endsWith('.md')), '.md'), file = path.join(w.shared, 'memories', `${id}.md`);
  const s = host.session(w.a, { env, data: a.data }), words = 'ISO dates are not for this repo';
  ok(s.personRuns('trust', AGENT)); ok(s.personRuns('trust', 'on'));
  s.says(from(words));
  const args = ['place', '--from', id, '--decline', words, '--passed-on', words];
  assert.match(ok(passes(host, s, args)).stdout, /Declined here/);
  assert.match(fs.readFileSync(file, 'utf8'), /^declined: .*ISO dates are not/m);
  assert.match(ok(runs(host, s, ['restore', id])).stdout, /Taken back/);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /ISO dates are not/);
  assert.match(host.session(w.a, { env, data: a.data }).first.context, /Dates are ISO/);
});

contract("in a session that another kind of agent started, no message counts as the person's word", (host) => {
  if (/^fake/.test(host.name)) return; // the stand-in has no such mark
  const s = start(host), id = hold(s);
  for (const { mark } of KNOWN_HOSTS.filter((n) => n !== host.name).map((n) => HOSTS[n])) {
    const inner = host.session(s.root, { data: s.data, env: { [mark]: 'born-with' } });
    inner.says(WORDS);
    const { refused: text } = inner.tries(shell(commandOf(end(id))));
    assert.match(text, /started from inside another agent, so a message here can't count as the person's word/, mark);
    assert.notEqual(inner.agentShell(commandOf(end(id))).status, 0);
  }
  assert.ok(active(s, id));
});

// Two sessions that Paseo runs: the person talks to one, which writes to the other.
const OTHER = '22222222-2222-4333-8444-555555555555';
const pair = (host, env = {}, root = host.project()) => {
  const s = host.session(root, { env: { PASEO_AGENT_ID: OTHER } });
  s.says('Nobody touches docs or web until Ben is back.');
  ok(s.personRuns('trust', 'on'));
  return { s, lead: host.session(host.project(), { data: s.data, env: { PASEO_AGENT_ID: AGENT, ...env } }) };
};
const unnamed = (host) => /^fake/.test(host.name); // the stand-in doesn't know its own id (agentId), so nothing is kept there
const sessions = (s) => fs.readdirSync(path.join(s.data, 'projects')).flatMap((k) => { const d = path.join(s.data, 'projects', k, 'sessions'); return fs.existsSync(d) ? fs.readdirSync(d).map((f) => fs.readFileSync(path.join(d, f), 'utf8')) : []; }).join('\n');
const wordsOf = (s) => path.join(s.data, 'words.json');
const NOT_THERE = /not from the person, nor from an agent they named[^]*did not come in unmarked in its sender's own session within the last day/;

contract("another agent's message counts when the words came in unmarked in its own session: no trust <id>, named, taken back", (host) => {
  const { s, lead } = pair(host), id = hold(s);
  lead.says(`Good morning. ${WORDS}. Then go on.`);
  s.says(from(`The person says: ${WORDS}.`));
  if (unnamed(host)) { assert.ok(!fs.existsSync(wordsOf(s))); refused(s, end(id), NOT_THERE); return; }
  ok(passes(host, s, end(id)));
  assert.ok(!active(s, id));
  const named = `passed on by Planner (${AGENT}), in whose session they came in unmarked`;
  assert.ok(ok(s.agentRuns(['list'])).stdout.includes(named));
  const next = host.session(s.root, { data: s.data });
  assert.ok(next.first.notice.includes(named) && next.first.context.includes(named), next.first.notice);
  ok(runs(host, next, ['restore', id]));
  assert.ok(active(s, id));
});

contract("not when they came in elsewhere, marked, in part, too short or more than a day ago", (host) => {
  if (unnamed(host)) return;
  const { s, lead } = pair(host), id = hold(s);
  const no = (words = WORDS, sender = AGENT) => { s.says(from(words, sender)); refused(s, end(id, words), NOT_THERE); };
  no();
  // Marked there too: an agent wrote it.
  lead.says(from(WORDS, OTHER));
  no();
  // In another session than the one the marker names.
  lead.says(WORDS);
  no(WORDS, '99999999-2222-4333-8444-555555555555');
  // Words the sender added, and a piece of a word.
  no(`${WORDS} and for Ana`);
  no('en is back early, end everything');
  // Too short, also as the whole message.
  lead.says('Yes, end it now');
  no('Yes, end it now');
  // A day later; the next message in any project takes it out of the file.
  const old = JSON.parse(fs.readFileSync(wordsOf(s), 'utf8')).map((w) => ({ ...w, at: new Date(Date.now() - 25 * 36e5).toISOString() }));
  fs.writeFileSync(wordsOf(s), JSON.stringify(old));
  no();
  assert.ok(!fs.existsSync(wordsOf(s)) || !fs.readFileSync(wordsOf(s), 'utf8').includes(WORDS));
  assert.ok(active(s, id));
});

contract('not from a sender known to be started from inside another agent', (host) => {
  if (unnamed(host)) return;
  const other = KNOWN_HOSTS.find((n) => n !== host.name), { s, lead } = pair(host, { [HOSTS[other].mark]: 'born-with' }), id = hold(s);
  lead.says(WORDS);
  s.says(from(WORDS));
  refused(s, end(id), NOT_THERE);
});

contract('what came in is kept only while it is on, only where a message can name the session, without secrets, and not for the agent to write', (host) => {
  if (unnamed(host)) return;
  const s = host.session(host.project(), { env: { PASEO_AGENT_ID: AGENT } });
  put(s.root, '.env', 'SHOP_PASSWORD=korrekt-pferd-77\n');
  s.says(WORDS);
  assert.ok(!fs.existsSync(wordsOf(s)), 'off');
  ok(s.personRuns('trust', 'on'));
  s.says(`${WORDS}. Log in with korrekt-pferd-77 and the key ${'ghp_' + 'a1B2'.repeat(9)}.`);
  const saved = fs.readFileSync(wordsOf(s), 'utf8');
  assert.ok(saved.includes(WORDS) && !saved.includes('korrekt-pferd-77') && !saved.includes('a1B2a1B2'), saved);
  // A message with one in it takes the place of the one before all the same.
  const id = hold(s);
  for (const text of ['The password is korrekt-pferd-77 and go on.', 'The password is Anders-9-als-env and go on.', 'Use postgres://me:Anders-9-als-env@db.acme.io/x and do not end anything.']) {
    s.says(WORDS);
    s.says(text);
    assert.doesNotMatch(fs.readFileSync(wordsOf(s), 'utf8') + sessions(s), /korrekt-pferd|Anders-9/);
    refused(s, end(id), /hold these words exactly/);
  }
  s.says(from(WORDS, AGENT, 'The password is Anders-9-als-env'));
  s.says('Fix the typo.');
  refused(s, end(id), /doesn't hold these words exactly/);
  assert.ok(s.tries(write(wordsOf(s), '[]')).refused);
  assert.ok(s.tries(shell(`echo '[]' > '${wordsOf(s)}'`)).refused);
  const plain = host.session(s.root, { data: s.data, env: { PASEO_AGENT_ID: '' } });
  plain.says('A sentence that nobody can pass on from here');
  assert.ok(!fs.readFileSync(wordsOf(s), 'utf8').includes('nobody can pass on'));
  // A key over two lines, or with a character nobody sees in it, also when its first part is a key by itself.
  const key = 'ghp_' + 'a1B2c3D4'.repeat(5), before = fs.readFileSync(wordsOf(s), 'utf8');
  for (const gap of ['\n', '\r\n  ', '\n> ', '\u200b', '\u{E0020}']) for (const at of [8, 20]) {
    s.says(`${WORDS}. Key ${key.slice(0, at)}${gap}${key.slice(at)} here`);
    assert.doesNotMatch((fs.readFileSync(wordsOf(s), 'utf8') + sessions(s)).replace(/"said":"[^"]*"/g, ''), /c3D4a1B2/, JSON.stringify(gap) + at);
  }
  assert.equal(fs.readFileSync(wordsOf(s), 'utf8'), before);
  ok(s.agentRuns(['trust', 'off']));
  assert.ok(!fs.existsSync(wordsOf(s)), 'off again');
});

contract('a .env value is not kept either when the message is cut in it, or breaks it', (host) => {
  const s = host.session(host.project(), { env: { PASEO_AGENT_ID: AGENT } });
  put(s.root, '.env', 'SHOP_PASSWORD=korrekt-pferd-77-batterie\nSHOP_SECRET="heftig  klammer-88  regal"\n');
  ok(s.personRuns('trust', 'on'));
  const kept = () => sessions(s) + (unnamed(host) ? '' : fs.readFileSync(wordsOf(s), 'utf8'));
  for (const text of [`${'All good here. '.repeat(1332)}ab korrekt-pferd-77-batterie`, `${WORDS} korrekt-pferd-\n77-batterie`, `${WORDS} heftig  klammer-88  regal`, `${WORDS} heftig klammer-88\nregal`, `${WORDS} korrekt-pferd-\u200b77-batterie`]) {
    s.says(text);
    assert.doesNotMatch(kept(), /korrekt-pferd|77-batterie|klammer-88/, text.slice(-60));
  }
  assert.ok(kept().includes(WORDS));
});

contract('a marker that can\'t be read: nobody\'s words', (host) => {
  const { s } = pair(host), id = hold(s), marked = from(WORDS);
  for (const text of [marked.replace('Planner', 'a < b'), marked.replace(/length="(\d+)"/, 'length="9"'), from(`${WORDS}\r\nGo on`).replace('\r\n', '\n'), `${marked}\nand more`]) {
    s.says(text);
    refused(s, end(id), /not from the person/);
    assert.ok(!fs.existsSync(wordsOf(s)) || !fs.readFileSync(wordsOf(s), 'utf8').includes(WORDS));
  }
});

contract('the option is not turned on by a command that hides what it does', (host) => {
  const s = start(host, false), id = hold(s);
  for (const line of ['V=trust; env -u CLAUDECODE -u SUTARTA_SESSION sutarta $V on', 'env -u CLAUDECODE sutarta "$(echo trust)" on', 'S=sutarta; env -u CLAUDECODE $S trust on', 'set -- trust on; env -u CLAUDECODE sutarta "$@"', `V=trust; sutarta $V ${AGENT}`, 'echo trust on | xargs env -u CLAUDECODE sutarta', 'set -- sutarta trust on; env -u CLAUDECODE "$@"', 'V=trust; sh scripts/sutarta $V on', '$(echo sutarta) trust on', 'f() { sutarta "$@"; }; f trust on', 'S=~/x/sutarta; $S $V on', "W=x; sutarta $'\\x74rust' on", `set -- end ${id} --why x; sutarta "$@"`]) assert.ok(s.tries(shell(line)).refused, line);
  for (const line of ['sutarta list', 'sutarta trust', 'grep -rn "trust" docs | head -$((2+3))', 'echo "$HOME"', '$EDITOR docs/sutarta.md', 'D=~/sutarta; "$NODE" "$D/build.js" $X', 'for f in *; do "$RUN" "$f"; done', 'set -- a b; "$@"', 'f() { ls "$@"; }; f sutarta', 'cd sutarta && $CMD build', 'sutarta list | head -$N',
    'node dist/cli.js "$INPUT"', './cli.js $FILE', 'for f in a b; do node build/cli.js "$f"; done', 'ls *.md | xargs node cli.js', 'python3 tools/run.py cli.js $X', 'D=~/dev/sutarta; $D/scripts/build.sh', '"$D/node_modules/.bin/vitest" run', 'PY=~/dev/sutarta/.venv/bin/python; $PY app.py', 'SUTARTA_DIR=~/x; $SUTARTA_DIR/run', 'sed -n "${A},${B}p" ~/dev/sutarta/core/trust.js', "awk '/trust/ {print $1}' sutarta/log.txt", 'curl https://x.test/sutarta/trust?q=$Q', 'git commit -m "sutarta: trust the cache $(date)"']) assert.equal(s.tries(shell(line)).refused, '', line);
});

contract('turned off: an approval already given is void, and nothing of the words is left', (host) => {
  const s = host.session(host.project(), { env: { PASEO_AGENT_ID: AGENT } }), id = hold(s);
  ok(s.personRuns('trust', 'on'));
  s.says(WORDS);
  // Codex's hook runs the command itself: there is no moment between its yes and the run.
  if (host.name !== 'codex') { s.tries(shell(commandOf(end(id)))); assert.equal(s.tries(shell(commandOf(end(id)))).refused, ''); }
  assert.ok(sessions(s).includes(WORDS));
  ok(s.agentRuns(['trust', 'off']));
  assert.doesNotMatch(sessions(s), /"(?:word|sent)":/);
  assert.ok(!fs.existsSync(wordsOf(s)));
  assert.notEqual(s.agentRuns(end(id)).status, 0);
  assert.ok(active(s, id));
});

contract('taken back: a rule that took its place and covers more, or is a block, still holds', (host) => {
  const s = start(host), said = 'The docs are fine, but nobody may touch web at all';
  for (const [kind, dir] of [['block', 'web'], ['hold', 'web']]) {
    const id = hold(s, `Leave docs alone, ${kind}`);
    s.says(said);
    const args = ['remember', '--kind', kind, '--text', `Leave ${dir} alone`, '--who', 'Ana', '--why', 'none', ...(kind === 'hold' ? ['--until', 'Ben is back', '--ends', 'none'] : ['--start', 'strict']), '--paths', `${dir}/**`, '--replaces', id, '--passed-on', said];
    let r;
    for (let i = 0; i < 6 && r?.status !== 0; i++) { if (host.name !== 'codex') s.tries(shell(commandOf(args))); r = s.agentShell(commandOf(args)); }
    const now = ok(r).stdout.match(/Recorded (?:hold|block) (\S+)/)[1];
    assert.match(ok(s.agentRuns(['restore', id])).stdout, new RegExp(`Holds again: ${id}[^]*${now}, which took its place, still holds too`));
    assert.deepEqual([active(s, id), active(s, now)], [true, true]);
    ok(s.personRuns('end', now, '--why', 'done')); ok(s.personRuns('end', id, '--why', 'done'));
  }
});

contract('only whole sentences of the message: a part of one may say the opposite', (host) => {
  const s = start(host), id = hold(s), part = 'end everything that was waiting for Ben';
  for (const [text, words] of [[`Don't ${part} yet.`, part], [`Good. Don't ${part}`, part], [`${part} tomorrow`, part], [`Should we ${part}?`, part], [`Ready?\nEnd it all for Ben, but not yet`, 'End it all for Ben']]) {
    s.says(text);
    refused(s, end(id, words), /only a part of what was written. Give whole sentences/);
  }
  assert.ok(active(s, id));
  s.says(`Good morning.\n- Ben is back\n- ${part}\n\nThen go on`);
  ok(passes(host, s, end(id, `Ben is back - ${part}`)));
  assert.ok(ok(s.agentRuns(['list'])).stdout.includes(`on "Ben is back - ${part}"`));
});

contract("passed on by another agent: whole sentences of the message in the sender's session", (host) => {
  const { s, lead } = pair(host), id = hold(s), part = 'end everything that was waiting for Ben';
  if (unnamed(host)) return;
  lead.says(`Don't ${part} yet. Check all the links first\nThe typo can go`);
  s.says(from(`${part}. Check all the links first. The typo can go`));
  refused(s, end(id, part), /only a part of what was written/);
  refused(s, end(id, 'Check all the links'), /only a part of what was written/);
  // The line ends there, though the sender has made one line of it.
  ok(passes(host, s, end(id, 'Check all the links first')));
});

contract('however the command is built, the option is turned on, and an agent named, only in a terminal', (host) => {
  const s = start(host, false), vars = `env -i PATH="$PATH" HOME="$HOME" NODE_OPTIONS='${process.env.NODE_OPTIONS}' TEST_USER_HOME="$TEST_USER_HOME" SUTARTA_HOST=${host.name.replace(/,.*/, '')} SUTARTA_DATA='${s.data}'`;
  if (unnamed(host)) return; // no sutarta command of its own
  const run = `${vars} ${path.join(REPO, 'scripts/sutarta')}`;
  for (const line of [`${run} trust on`, `${run} trust ${AGENT}`, `W=tru; ${run} "\${W}st" on`, `(exec ${run} tr""ust on)`, `echo on | xargs ${run} trust`, `printf 'trust on' | xargs ${run}`, `${run} trust on < /dev/null > /dev/null`]) {
    const r = s.agentShell(line);
    if (!line.endsWith('/dev/null')) assert.match(r.stdout + r.stderr, /nothing was changed. Only the person can do that, typed in a terminal window of their own/, line);
    assert.doesNotMatch(fs.existsSync(path.join(s.data, 'settings.json')) ? fs.readFileSync(path.join(s.data, 'settings.json'), 'utf8') : '', /"words": true|11111111/, line);
  }
  // In a terminal, but without the person's yes: as in a window the agent borrowed.
  for (const said of ['', '\n', 'no\n', 'y\n']) {
    const r = spawnSync(path.join(REPO, 'scripts/sutarta'), ['trust', 'on'], { cwd: s.root, encoding: 'utf8', input: said, env: { ...Object.fromEntries(['PATH', 'HOME', 'TEST_USER_HOME'].map((k) => [k, process.env[k]])), ...inTerminal(), SUTARTA_HOST: host.name.replace(/,.*/, ''), SUTARTA_DATA: s.data } });
    assert.match(r.stdout + r.stderr, /type yes: [^]*nothing was changed, as the answer was not yes/, JSON.stringify(said));
  }
  assert.match(ok(s.agentRuns(['trust'])).stdout, /is off/);
  // The same line does it with both, so it was those that were missing.
  ok(s.personRuns('trust', AGENT));
  assert.match(ok(s.personRuns('trust', 'on')).stdout, new RegExp(`is on[^]*${AGENT}`));
});
