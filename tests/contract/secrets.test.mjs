// Secrets in the project's instruction files. What is certain (a .env value, a known shape, a value given
// as a secret) is refused before the write and taken out after it. A string that only looks random is a
// guess: it stays, and the agent is told once, by file and line, to judge it.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { contract, shell, edit, write, quiet, ok, idIn, put, add, get, kept } from './drivers.mjs';

const RAND = 'aB3dE5fG7hJ9kL2mN4pQ6rS8', OTHER = 'zY8xW6vU4tS2rQ9pN7mL5kJ3', HEX = '8c1f4e7a2b9d4063a5e8c7f19b2d6e40';
const GHP = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
const KEY = 'base64:q3J5cHRvZ3JhcGhpY2tleTEyMzQ1Njc4OTBhYmNkZWY=';
const SHA = '3f9a1c7e5b2d8f04a6c1e9b7d3f5a2c8e0b4d6f1';
const NOTE = /[Dd]ecide(?: for each)? from where it came from/;
const ran = shell('node notes.mjs'); // a command that says nothing of the files it writes
const lineOf = (root, file, text) => get(root, file).split('\n').findIndex((l) => l.includes(text)) + 1;
const told = (said, why) => { assert.match(said.context, NOTE, why); assert.equal(said.notice, '', 'the person is told nothing'); };
const untold = (said, why) => assert.doesNotMatch(said.context + said.notice + said.sentBack, /random-looking/, why);
// The agent adds a line to a file, by a route that names neither.
const adds = (s, file, line, helper) => { fs.mkdirSync(path.dirname(path.join(s.root, file)), { recursive: true }); add(s.root, file, `${line}\n`); return s.did(ran, '', helper); };
const whole = (s, file, text) => write(file, `${fs.existsSync(path.join(s.root, file)) ? get(s.root, file) : ''}${text}\n`);

contract('a string that only looks random stays in the file, and the agent alone is told where to look', (host) => {
  const root = host.project(), s = host.session(root), f = host.mainFile;
  s.says('Note the board.');
  const call = whole(s, f, `- The board is ${RAND}`);
  let first = s.tries(call);
  if (!host.can.includes('sweep')) { assert.match(first.refused, /If it is not a secret .* make the same edit again/); first = s.tries(call); }
  assert.equal(first.refused, '');
  add(root, f, `- The board is ${RAND}\n`);
  const after = s.did(call);
  told(after);
  assert.ok(get(root, f).includes(RAND));
  assert.ok(after.context.includes(`${f} (line ${lineOf(root, f, RAND)})`), after.context);
  for (let i = 0; i + 6 <= RAND.length; i++) assert.ok(!JSON.stringify(after).includes(RAND.slice(i, i + 6)), 'no part of it is shown');
  assert.match(after.context, /carry on and say nothing about it/);
  assert.match(after.context, /ask the person in one plain sentence when you finish/);
  quiet(s.ends(), 'and not sent back for it');
  // The same from a shell command that writes it there: refused where nothing would look at it afterwards.
  assert.equal(!!s.tries(shell(`echo '- board ${OTHER}' >> ${f}`)).refused, !host.can.includes('sweep'));
});

contract('what is certain is refused every time, and taken out when it gets there anyway, also next to a guess', (host) => {
  const root = host.project(), f = host.mainFile;
  put(root, '.env', `APP_KEY=${KEY}\n`);
  const s = host.session(root);
  s.says('x');
  const certain = { 'a .env value': [`- key ${KEY}`, 'q3J5cHRvZ3JhcGhp'], 'a known shape': [`## Staging ${GHP}`, GHP], 'a value under a secret name': [`- api_key: ${RAND}`, RAND], 'one the page around it names': [`- **API key:** ${RAND}`, RAND], 'one said in words': [`- The deploy password is ${RAND}`, RAND], 'a link that lets someone in': [`- https://app.example.com/invite/${RAND}`, RAND] };
  for (const [what, [text]] of Object.entries(certain)) {
    const call = whole(s, f, text);
    assert.match(s.tries(call).refused, /holds what looks like a secret/, what);
    // When only what stands around it tells, a host that doesn't say what is swept lets it by the second time: the sweep has it.
    if (host.can.includes('sweep') || /\.env|shape|under a secret name/.test(what)) assert.ok(s.tries(call).refused, `${what}, again`);
    assert.match(s.tries(shell(`cat >> ${f} <<'EOF'\n${text}\nEOF`)).refused, /would write what looks like a secret/, what);
  }
  assert.match(s.tries(write(`ui/${GHP}/${f}`, '# Notes\n')).refused, /the file's name holds what looks like a secret/);
  const mine = get(root, f);
  for (const [what, [text, gone]] of Object.entries(certain)) {
    const said = adds(s, f, text);
    assert.ok(!get(root, f).includes(gone), what);
    assert.ok(get(root, f).startsWith(mine), what);
    assert.match(said.notice, new RegExp(`replaced a secret with \\[removed\\] in ${f.replace('.', '\\.')} \\(line \\d+\\).*What matched: `), what);
    untold(said, what);
  }
  const both = adds(s, f, `- board ${OTHER} uses ${GHP}`);
  assert.ok(get(root, f).includes(`- board ${OTHER} uses [removed]`));
  assert.match(both.notice, /What matched: a known key or password format/);
  assert.match(both.context, NOTE);
});

contract('code: a key is refused every time, a value under a secret name once; ordinary names from .env are usable', (host) => {
  const root = host.project();
  put(root, '.env', `DB_PASSWORD=postgres\nS3_BUCKET=acme-prod-uploads-2024\nDATABASE_NAME=my_app_production_2\nAPP_KEY=${KEY}\n`);
  const s = host.session(root);
  s.says('Add the bucket to the server config.');
  assert.match(s.tries(write('.env.example', `STAGING_TOKEN=${GHP}\n`)).refused, /committed for everyone to read/);
  quiet(s.tries(write('.env.example', 'STAGING_TOKEN=changeme\n')));
  quiet(s.tries(write('server/config.js', "export const bucket = process.env.S3_BUCKET || 'acme-prod-uploads-2024';\nexport const db = 'my_app_production';\n")));
  quiet(s.tries(write('server/hash.js', `export const fixture = '${SHA}';\n`)), 'a hash in code');
  quiet(s.tries(edit(host.mainFile, '# ', '- Write migrations for postgres only.\n# ')));
  ok(s.sutarta('place', '--kind', 'convention', '--text', 'Write migrations for postgres only', '--who', 'me', '--why', 'production runs postgres', '--where', 'all'));
  for (const [call, firm] of [[write('server/key.js', `export const key = '${KEY.slice(7)}';\n`), true], [write('README.md', `Token: ${GHP}\n`), true], [write('scripts/try.sh', `STAGING_TOKEN=pulse_stg_${HEX}\n`), false]]) {
    assert.ok(s.tries(call).refused, call.file);
    assert.equal(!!s.tries(call).refused, firm, `${call.file} again`);
  }
});

contract('several strings make one note for every file, one note a turn, and each string is told once', (host) => {
  const root = host.project(), f = host.mainFile, ui = `ui/${host.mainFile}`;
  put(root, ui, '# UI\n');
  const s = host.session(root), beside = host.session(root, { data: s.data });
  beside.says('Tidy up the server.');
  s.says('From now on, note the ids.');
  add(root, f, `- one ${RAND}\n- two ${OTHER} and ${HEX}\n`);
  const all = adds(s, ui, `- three ${RAND.toLowerCase()}7`);
  told(all);
  assert.equal(all.context.match(/random-looking strings were added/g).length, 1);
  assert.ok(all.context.includes(`${f} (lines ${lineOf(root, f, RAND)}, ${lineOf(root, f, OTHER)})`), all.context);
  assert.ok(all.context.includes(`${ui} (line 2)`), all.context);
  assert.match(all.context, /The same goes for any other such string you write in this turn/);
  untold(beside.did(ran), 'nor in another session at work here');
  untold(adds(s, f, `- four ${OTHER.toLowerCase()}9`), 'covered by the note of this turn');
  const back = s.ends();
  assert.match(back.sentBack, /save or skip/);
  untold(back);
  untold(adds(s, f, `- six ${HEX.replace('8c', '7b')}`), 'also after that question sent it back');
  s.ends({ again: true, reply: 'Not saved: one-off.' });

  s.says('No, those are no secrets. Use tabs.');
  untold(adds(s, f, `- four again ${OTHER.toLowerCase()}9`), 'covered by the first note');
  put(root, f, get(root, f).replace(`- one ${RAND}\n`, ''));
  untold(adds(s, ui, `- Boards look like \`${RAND}\``), 'moved and reworded');
  told(adds(s, f, `- five ${HEX.replace('8c', '9d')}`), 'a new one has its own');
  untold(s.ends());

  const later = host.session(root, { data: s.data });
  later.says('Write it down again.');
  untold(adds(later, f, `- Again: https://x.example.com/s/${RAND}`), 'another session, inside a link');
  // Nothing readable is kept: not the string, nor a hash anyone could work out from it.
  for (const { file, text } of kept(s.data)) {
    assert.ok(!text.includes(RAND) && !text.includes(RAND.slice(4, 16)), file);
    for (const alg of ['sha256', 'sha1', 'md5']) assert.ok(!text.includes(crypto.createHash(alg).update(RAND).digest('hex').slice(0, 10)), `${alg} in ${file}`);
  }
});

contract('a string no call was seen to write never sends the agent back; it hears of it with the next message', (host) => {
  const root = host.project(), s = host.session(root), f = host.mainFile;
  s.says('x');
  add(root, f, `- board ${RAND}\n`);
  quiet(s.ends());
  const next = s.says('Go on.');
  told(next);
  assert.ok(next.context.includes(`${f} (line ${lineOf(root, f, RAND)})`));
  untold(s.ends());
  untold(s.says('And on.'));
  // The turn stopped before its end.
  add(root, f, `- board ${HEX}\n`);
  told(s.says('And on.'), 'interrupted');
  // Taken out in the meantime: nothing to say.
  add(root, f, `- board ${OTHER}\n`);
  s.ends();
  put(root, f, get(root, f).replace(OTHER, 'x'));
  untold(s.says('Next.'));
  // The question about a rule sends the agent back anyway: still no word of it there.
  s.says('From now on, always run the linter before you push.');
  add(root, f, `- board ${OTHER.toLowerCase()}9\n`);
  assert.match(s.ends().sentBack, /save or skip/);
});

contract("the person's own lines are left as they are and never brought up, whoever moves them", (host) => {
  const root = host.project(), f = host.mainFile;
  put(root, '.env', `APP_KEY=${KEY}\n`);
  add(root, f, `\n- The board is ${RAND}\n- The key is ${KEY}\n- Pinned to upstream commit ${SHA}.\n`);
  const s = host.session(root);
  s.says('Tidy up.');
  untold(adds(s, f, '- Use two-space indentation.'));
  assert.ok(get(root, f).includes(KEY) && get(root, f).includes(SHA), 'there before the session');
  put(root, f, get(root, f).replace(`- The board is ${RAND}`, `- Board: ${RAND}`));
  untold(s.did(ran), 'reworded');
  untold(adds(s, `ui/${f}`, `- Board: ${RAND} (moved)`), 'moved');
  s.ends();
  add(root, f, `- Mine: ${OTHER} and ${GHP}\n`); // by hand, between turns
  s.says('Carry on.');
  quiet(adds(s, f, '- Use tabs.'));
  assert.ok(get(root, f).includes(GHP), 'written between turns');
  untold(s.ends());
});

contract('a turn that never ended is swept before the next one; without a record of the start nothing is', (host) => {
  const root = host.project(), f = host.mainFile;
  put(root, '.env', `APP_KEY=${KEY}\n`);
  const s = host.session(root);
  s.says('Do something.');
  add(root, f, `- key ${KEY}\n`); // by a route no call showed
  assert.match(s.says('Next.').notice, /replaced a secret/);
  assert.ok(!get(root, f).includes(KEY));
  // sutarta turned on in the middle: it can't tell whose lines these are.
  const t = host.session(root);
  fs.rmSync(path.join(t.data, 'projects'), { recursive: true });
  quiet(adds(t, f, `- key ${KEY}`));
  assert.ok(get(root, f).includes(KEY));
});

contract('an instruction file that is a link stays one', (host) => {
  const root = host.project(), f = host.mainFile;
  fs.renameSync(path.join(root, f), path.join(root, 'shared.md'));
  fs.symlinkSync('shared.md', path.join(root, f));
  const s = host.session(root);
  s.says('x');
  assert.match(adds(s, f, `- key ${GHP}`).notice, /replaced a secret/);
  assert.ok(fs.lstatSync(path.join(root, f)).isSymbolicLink());
  assert.ok(!get(root, 'shared.md').includes(GHP));
});

contract('a string that went from the files is new when it is written again', (host) => {
  const f = `ui/${host.mainFile}`, box = `- staging box: ${RAND}`;
  const gone = [
    // Whatever the person said of it before: no answer marks a string.
    ['in the turn, cut out of its line', 'It is a board ID.', (root) => put(root, f, get(root, f).replace(RAND, '[removed]'))],
    ['between turns, with its line', 'Yes, that is a secret, take it out.', (root) => put(root, f, '# Box\n')],
    ['between sessions, with its file', `The token is ${RAND}.`, (root) => fs.rmSync(path.join(root, f))],
  ];
  for (const [when, answer, take] of gone) {
    const root = host.project();
    put(root, f, '# Box\n');
    let s = host.session(root);
    s.says('Note this.');
    told(adds(s, f, box));
    if (/in the turn/.test(when)) { take(root); s.did(ran); }
    s.ends();
    s.says(answer); s.ends();
    if (!/in the turn/.test(when)) take(root);
    if (/sessions/.test(when)) s = host.session(root, { data: s.data });
    s.says('Write it down again.');
    told(adds(s, host.mainFile, `- staging box again: ${RAND}`), when);
  }
});

contract('a helper has a note of its own, once, also after the main conversation had one; it names the place instead of asking', (host) => {
  const root = host.project(), s = host.session(root), f = host.mainFile;
  s.says('Note the id, and have agents note the others.');
  assert.match(adds(s, f, `- board ${RAND}`).context, /ask the person/);
  const said = adds(s, f, `- one ${OTHER}`, 'a1');
  told(said);
  assert.match(said.context, /name the file and line in your final message/);
  assert.doesNotMatch(said.context, /ask the person/);
  untold(adds(s, f, `- two ${HEX}`, 'a1'), 'a second call of the same one');
  told(adds(s, f, `- three ${HEX.replace('8c', '9d')}`, 'a2'), 'another one');
  untold(adds(s, f, `- four ${RAND.toLowerCase()}7`, 'a1'), 'with another one in between');
  untold(adds(s, f, `- five ${OTHER.toLowerCase()}9`), 'the main one was told in this turn');
}, { needs: 'helpers' });

contract('kept rules never hold even a guess; a line for the project\'s own file may', (host) => {
  const s = host.session(host.project());
  const hold = (text) => s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'me', '--why', 'none', '--until', 'the launch', '--paths', 'ui/**');
  const place = (text, where = 'all') => s.sutarta('place', '--kind', 'convention', '--text', text, '--who', 'me', '--why', 'none', '--where', where);
  const guess = hold(`Leave board ${RAND} alone`);
  assert.equal(guess.status, 3);
  assert.match(guess.stderr, /only a random-looking string/);
  assert.ok(!guess.stderr.includes(RAND));
  for (const run of [hold, place]) for (const text of [`Leave ${GHP} alone`, `The deploy password is ${RAND}`]) {
    const sure = run(text);
    assert.equal(sure.status, 3, text);
    assert.doesNotMatch(sure.stderr, /random-looking/, text);
  }
  assert.equal(place('No axios', `ui/*${GHP}*`).status, 3, 'nor in the name of a folder');
  assert.ok(ok(place(`Leave board ${RAND} alone`)).stdout.includes(RAND));
  // One that got into a kept rule is taken out when the rule changes, and that is said; a page link stays.
  const link = `https://www.notion.so/Choosing-a-primary-key-${HEX}`;
  const id = idIn(ok(hold('Leave the board alone')));
  const { file } = kept(s.data).find((k) => k.file.endsWith(`${id}.md`));
  put('/', file, get('/', file).replace('the board', `board ${RAND}, see ${link},`)); // by hand
  assert.match(ok(s.personRuns('end', id, '--why', 'launched')).stdout, /random-looking string was taken out/);
  assert.ok(!get('/', file).includes(RAND) && get('/', file).includes(link));
  for (const k of kept(s.data)) assert.ok(!k.text.includes(RAND) && !k.text.includes(GHP), k.file);
});

contract('one write that trips several checks is refused once, with every reason; a whole file is checked for secrets only', (host) => {
  const root = host.project(), s = host.session(root), f = host.mainFile;
  s.says('From now on, add these rules.');
  const rules = whole(s, f, ['- Run npm run lint before every commit.', "- Don't touch db/ until the migration branch is merged.", '- In ui/src/stores, keep one store per resource.', '- Tests sit next to the code as *.test.js files using node:test.'].join('\n'));
  const { refused } = s.tries(rules);
  for (const re of [/temporary/, /one kind of task or one moment/, /one folder/, /no name and date/, /two versions of one rule: \S+, line 17/]) assert.match(refused, re);
  quiet(s.tries(rules), 'the same write again goes through');
  const big = Array.from({ length: 400 }, (_, i) => `- Rule ${i}: keep module ${i} in ui/src/stores/m${i}.js until the rewrite.`).join('\n');
  quiet(s.tries(write(f, `# Pulse\n\n${big}\n`)));
  assert.ok(s.tries(write(f, `# Pulse\n\n${big}\n- ${GHP}\n`)).refused);
});
