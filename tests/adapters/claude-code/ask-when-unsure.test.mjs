// A string that only looks random is a guess: it stays in the person's file and Claude is told to judge it, once, in
// the output after the tool call; the person hears of it only when Claude can't tell. What is certain (a .env value, a known shape, a value given as a secret) is removed or refused as ever.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { project, session as open, hook, denied, ctxOf, nudgeOf, asked } from './flow.mjs';

// The end-of-turn question about rules and lessons is not what is tested here: the judge is off.
const session = (root, data = undefined, extra = {}) => open(root, data, { SUTARTA_JUDGE: 'off', ...extra });

const RAND = 'aB3dE5fG7hJ9kL2mN4pQ6rS8', OTHER = 'zY8xW6vU4tS2rQ9pN7mL5kJ3', HEX = '8c1f4e7a2b9d4063a5e8c7f19b2d6e40';
const GHP = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
const ENV = 'Zq8vN3kT1wYb6RmP4xHc9LdF';
const read = (f) => fs.readFileSync(f, 'utf8');
const md = (root) => path.join(root, 'CLAUDE.md');
const add = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, `${text}\n`); };
const lineOf = (file, text) => read(file).split('\n').findIndex((l) => l.includes(text)) + 1;
const NOTE = /[Dd]ecide(?: for each)? from where it came from/;
const said = (o) => ctxOf(o) + (o?.systemMessage || '');
const quiet = (o, why) => { assert.doesNotMatch(ctxOf(o), /random-looking/, why); assert.doesNotMatch(o?.systemMessage || '', /random-looking/, why); };
// What Claude Code does for an Edit: the before-hook, the edit, the after-hook.
const edit = (s, file, text) => {
  const input = { file_path: file, content: (fs.existsSync(file) ? read(file) : '') + text + '\n' };
  const pre = s.pre('Write', input);
  if (denied(pre)) return { pre };
  add(file, text);
  return { pre, post: s.post('Write', input) };
};
// Everything in the data folder, as one text.
const stored = (dir) => fs.readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => read(path.join(e.parentPath, e.name))).join('\n');

test('a guess goes through the write guard, stays in the file, and Claude is told where to look', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Note the board.');
  const { pre, post } = edit(s, f, `- The board is ${RAND}`);
  assert.equal(denied(pre), false, 'not refused as well');
  assert.ok(read(f).includes(RAND), 'left in the file');
  assert.match(ctxOf(post), NOTE);
  assert.ok(ctxOf(post).includes(`CLAUDE.md (line ${lineOf(f, RAND)})`), ctxOf(post));
  for (let i = 0; i + 6 <= RAND.length; i++) assert.ok(!JSON.stringify(post).includes(RAND.slice(i, i + 6)), 'no part of it is shown');
  assert.match(ctxOf(post), /say nothing about it/);
  assert.match(ctxOf(post), /ask the person in one plain sentence when you finish/);
  assert.equal(post.systemMessage, undefined, 'the person is told nothing');
  assert.equal(s.stop(), null, 'and Claude is not sent back for it');
});

test('certain matches are removed and refused as before, also next to a guess', () => {
  const root = project();
  fs.writeFileSync(path.join(root, '.env'), `API_TOKEN=${ENV}\n`);
  const s = session(root), f = md(root);
  s.prompt('x');
  const PEM = ['-----BEGIN PRIVATE KEY-----', 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7', 'Vb3kT9xQ2mZ7pL4wR8sY1nH6cD5gJ0fA+uE/iO3tK2vB9qX4zM7N', '-----END PRIVATE KEY-----'].join('\n');
  const PGP = ['-----BEGIN PGP PRIVATE KEY BLOCK-----', '', 'lQOYBF2k9xQBCADJ3mZ7pL4wR8sY1nH6cD5gJ0fAuEiO3tK2vB9qX4zM', '=aB3d', '-----END PGP PRIVATE KEY BLOCK-----'].join('\n');
  for (const [text, gone] of [
    [`- key ${ENV}`, ENV], [`- ${GHP}`, GHP], ['- https://dev:s3cretPass9@git.example.com/a.git', 's3cretPass9'], [`- Authorization: Bearer ${RAND}`, RAND],
    [`- api_key: ${RAND}`, RAND], [`- The deploy password is ${RAND}`, RAND], [`- token:\n  ${RAND}`, RAND], [PEM, 'Vb3kT9xQ2mZ7pL4w'], [PGP, 'lQOYBF2k9xQBCADJ'],
    [`- WEBHOOK_SIGNATURE=${RAND}`, RAND],
    // A link that lets someone in is no guess either.
    [`- https://hooks.slack.com/services/T04AB12CD/B05EF34GH/${RAND}`, RAND], [`- https://bucket.s3.amazonaws.com/a.pdf?X-Amz-Signature=${HEX}${HEX}`, HEX],
    [`- https://app.example.com/reset-password/${RAND}`, RAND], [`- https://app.example.com/invite/${RAND}`, RAND], [`- https://api.telegram.org/bot123456789:${RAND}abcd12345/sendMessage`, RAND],
  ]) {
    add(f, text);
    const out = s.post('Bash', { command: 'node notes.mjs' });
    assert.ok(!read(f).includes(gone), `${text} -> ${read(f).slice(-200)}`);
    assert.match(out.systemMessage, /replaced a secret with \[removed\] in CLAUDE\.md/, text);
    assert.doesNotMatch(ctxOf(out), NOTE, text);
    assert.ok(denied(s.pre('Write', { file_path: f, content: `${read(f)}${text}\n` })), `refused: ${text}`);
    assert.ok(denied(s.pre('Bash', { command: `cat >> CLAUDE.md <<'EOF'\n${text}\nEOF` })), `refused from the shell: ${text}`);
  }
  // On one line with a guess: the certain part goes, the rest stays, and Claude is told.
  add(f, `- board ${OTHER} uses ${GHP}`);
  const both = s.post('Bash', { command: 'node notes.mjs' });
  assert.ok(read(f).includes(`- board ${OTHER} uses [removed]`), read(f).slice(-200));
  assert.match(both.systemMessage, /replaced a secret/);
  assert.match(ctxOf(both), NOTE);
});

test('a string the person called a token in their own message is no guess', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt(`Try it on staging, the token is ${RAND}.`);
  assert.ok(denied(s.pre('Write', { file_path: f, content: `${read(f)}- staging: ${RAND}\n` })));
  add(f, `- staging: ${RAND}`);
  const out = s.post('Bash', { command: 'node notes.mjs' });
  assert.ok(!read(f).includes(RAND));
  assert.doesNotMatch(ctxOf(out), NOTE);
  assert.ok(!stored(s.data).includes(RAND));
});

test('several strings make one note, and it covers every file', () => {
  const root = project(), s = session(root), f = md(root), rule = path.join(root, '.claude/rules/ids.md'), mem = path.join(path.dirname(s.base.transcript_path), 'memory/notes.md');
  s.prompt('Note the ids.');
  add(f, `- one ${RAND}\n- two ${OTHER} and ${HEX}`);
  add(rule, `- three ${RAND.toLowerCase()}7`);
  add(mem, `- four ${OTHER.toLowerCase()}9`);
  const out = ctxOf(s.post('Bash', { command: 'node notes.mjs' }));
  assert.equal(out.match(/random-looking strings were added/g).length, 1);
  assert.ok(out.includes(`CLAUDE.md (lines ${lineOf(f, RAND)}, ${lineOf(f, OTHER)})`), out);
  assert.match(out, /\.claude\/rules\/ids\.md \(line 1\)/);
  assert.match(out, /notes\.md \(line 1\)/);
  quiet(s.post('Bash', { command: 'node notes.mjs' }));
  quiet(s.stop());
});

test('one note a turn: it covers the strings written after it, and the next turn has its own', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Note the ids.');
  assert.match(ctxOf(edit(s, f, `- one ${RAND}`).post), /The same goes for any other such string you write in this turn/);
  quiet(edit(s, f, `- two ${OTHER}`).post);
  quiet(s.stop());
  s.prompt('And the build.');
  quiet(edit(s, f, `- two again ${OTHER}`).post, 'covered by the first note');
  assert.match(ctxOf(edit(s, f, `- three ${HEX}`).post), NOTE);
});

test('told once: not next turn, not after the line moved, not in another session', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Note the id.');
  assert.match(ctxOf(edit(s, f, `- The board is ${RAND}`).post), NOTE);
  s.stop();
  s.prompt('No, that is not a secret.');
  quiet(edit(s, f, '- Use tabs').post, 'the next turn');
  fs.writeFileSync(f, read(f).replace(`- The board is ${RAND}\n`, ''));
  add(path.join(root, '.claude/rules/build.md'), `- Boards look like \`${RAND}\``);
  quiet(s.post('Bash', { command: 'node notes.mjs' }), 'moved and reworded');
  s.stop();
  const later = session(root, s.data);
  later.prompt('Write it down again.');
  quiet(edit(later, f, `- Again: ${RAND}`).post, 'another session');
  quiet(later.stop());
  assert.match(ctxOf(edit(later, f, `- New: ${OTHER}`).post), NOTE, 'another string gets its own note');
  // Nothing readable is kept: not the string, nor a hash anyone could work out from it.
  const all = stored(s.data);
  assert.ok(!all.includes(RAND) && !all.includes(RAND.slice(4, 16)));
  for (const alg of ['sha256', 'sha1', 'md5']) assert.ok(!all.includes(crypto.createHash(alg).update(RAND).digest('hex').slice(0, 10)), alg);
});

test('an interrupted turn: what Claude was told is not told again', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Note the id.');
  edit(s, f, `- The board is ${RAND}`);
  quiet(s.prompt('Go on.')); // no Stop came
  add(f, `- other ${OTHER}`); // and this was seen by no hook
  assert.match(ctxOf(s.prompt('And on.')), NOTE);
});

test('a string first seen when the turn ends never sends Claude back; Claude hears of it with the next message', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('x');
  add(f, `- board ${RAND}`); // by a route no hook saw
  assert.equal(s.stop(), null);
  const next = ctxOf(s.prompt('Go on.'));
  assert.match(next, NOTE);
  assert.ok(next.includes(`CLAUDE.md (line ${lineOf(f, RAND)})`));
  quiet(s.stop());
  quiet(s.prompt('And on.'));
  add(f, `- board ${OTHER}`);
  s.stop();
  fs.writeFileSync(f, read(f).replace(OTHER, 'x')); // taken out in the meantime
  quiet(s.prompt('Next.'));
  // With the question about a rule, which sends Claude back anyway, there is still no word of it.
  s.prompt('From now on, always run the linter before you push.');
  add(f, `- board ${HEX}`);
  const back = nudgeOf(s.stop());
  assert.match(back, /save or skip/);
  assert.doesNotMatch(back, /random-looking/);
});

test('lines the person had are never brought up, also when Claude rewords or moves one', () => {
  const root = project(), f = md(root);
  add(f, `- The board is ${RAND}`);
  const s = session(root);
  s.prompt('Tidy up.');
  fs.writeFileSync(f, read(f).replace(`- The board is ${RAND}`, `- Board: ${RAND}`));
  quiet(s.post('Bash', { command: 'node notes.mjs' }), 'reworded');
  add(path.join(root, '.claude/rules/board.md'), `- Board: ${RAND} (moved)`);
  quiet(s.post('Bash', { command: 'node notes.mjs' }), 'moved');
  s.stop();
  add(f, `- Mine: ${OTHER}`); // by hand, between turns
  s.prompt('Carry on.');
  quiet(s.post('Bash', { command: 'node notes.mjs' }));
  quiet(s.stop());
});

test('a turn nobody typed: Claude judges it there and then', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('x');
  s.stop();
  s.prompt('<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n</task-notification>');
  const out = edit(s, f, `- board ${RAND}`).post;
  assert.match(ctxOf(out), NOTE);
  assert.equal(out.systemMessage, undefined);
  quiet(s.stop());
  quiet(s.prompt('Thanks, what is next?'));
});

test('without a person: a key is named in the final message, the file is left, and nothing loops', () => {
  const root = project(), s = session(root, undefined, { CLAUDE_CODE_SESSION_ATTENDED: '0' }), f = md(root);
  s.prompt('Note the id.');
  const { pre, post } = edit(s, f, `- board ${RAND}`);
  assert.equal(denied(pre), false);
  assert.ok(read(f).includes(RAND));
  assert.match(ctxOf(post), NOTE);
  assert.match(ctxOf(post), /name the file and line in your final message/);
  assert.doesNotMatch(ctxOf(post), /ask the person/);
  assert.equal(post.systemMessage, undefined);
  quiet(s.post('Bash', { command: 'node notes.mjs' }));
  add(f, `- other ${OTHER}`);
  assert.equal(s.stop(), null, 'never sent back');
});

test('a subagent has its own note, also after the main conversation had one', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Note the id, and have an agent note the other.');
  assert.match(ctxOf(edit(s, f, `- board ${RAND}`).post), /ask the person/);
  add(f, `- board ${OTHER}`);
  const out = hook('PostToolUse', { ...s.base, agent_id: 'a1', agent_type: 'general-purpose', tool_name: 'Bash', tool_input: { command: 'node notes.mjs' }, tool_response: {} }, s.env);
  assert.match(ctxOf(out), NOTE);
  assert.match(ctxOf(out), /name the file and line in your final message/);
  quiet(edit(s, f, `- board ${HEX}`).post, 'the main one was told in this turn');
  quiet(s.stop());
});

test('a guess in a shell write goes through too; a file that is not checked afterwards is refused as before', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('x');
  const c = `echo '- board ${RAND}' >> CLAUDE.md`;
  assert.equal(denied(s.pre('Bash', { command: c })), false);
  add(f, `- board ${RAND}`);
  assert.match(ctxOf(s.post('Bash', { command: c })), NOTE);
  // Settings and scripts under .claude/ are never swept: Claude would not be told.
  const settings = { file_path: path.join(root, '.claude/settings.json'), content: `{"env":{"BOARD":"${OTHER}"}}\n` };
  assert.ok(denied(s.pre('Write', settings)));
  assert.equal(denied(s.pre('Write', settings)), false, 'once');
  assert.ok(denied(s.pre('Bash', { command: `echo '${OTHER}' > .claude/hooks/x.sh` })));
});

test('a guess cleaned from a rule that was already kept is said when the rule changes', () => {
  const root = project(), s = session(root);
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the board alone', '--who', 'me', '--why', 'none', '--until', 'the launch', '--paths', 'ui/**').status, 0);
  const dir = fs.readdirSync(path.join(s.data, 'projects')).map((k) => path.join(s.data, 'projects', k, 'memories')).find((d) => fs.existsSync(d));
  const file = path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.md')));
  fs.writeFileSync(file, read(file).replace('the board', `board ${RAND}`)); // by hand
  const r = s.sutarta('end', path.basename(file, '.md'), '--why', 'launched');
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!read(file).includes(RAND));
  assert.match(r.stdout, /random-looking string was taken out/);
});

test('the store is as strict as ever; a line for the person\'s own file may hold a guess, and Claude judges it there', () => {
  const root = project(), s = session(root);
  const remember = (text) => s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'me', '--why', 'none', '--until', 'the launch', '--paths', 'ui/**');
  const place = (text) => s.sutarta('place', '--kind', 'convention', '--text', text, '--who', 'me', '--why', 'none', '--where', 'all');
  const guess = remember(`Leave board ${RAND} alone`);
  assert.equal(guess.status, 3);
  assert.match(guess.stderr, /only a random-looking string/);
  assert.match(guess.stderr, /ask the person|without it/);
  assert.ok(!guess.stderr.includes(RAND));
  for (const run of [remember, place]) for (const text of [`Leave ${GHP} alone`, `The deploy password is ${RAND}`]) {
    const sure = run(text);
    assert.equal(sure.status, 3, text);
    assert.doesNotMatch(sure.stderr, /random-looking/, text);
  }
  assert.equal(place(`The deploy key for staging — ${RAND}`).status, 3);
  const line = place(`Leave board ${RAND} alone`);
  assert.equal(line.status, 0, line.stderr);
  assert.ok(line.stdout.includes(RAND));
  assert.ok(!stored(s.data).includes(RAND));
});

// --- a confirmed secret ---------------------------------------------------------------------------
const ASKED = 'I added the board. Is the string in CLAUDE.md, line 9, a secret?';
// Claude notes a string, asks, and the person answers; between: what happens in the turn the answer starts.
const confirmed = ({ text = `- The board is ${RAND}`, reply = ASKED, answer, between = () => {} }) => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Note this.');
  assert.match(ctxOf(edit(s, f, text).post), NOTE);
  s.stop(false, reply);
  s.prompt(answer);
  between(f, s);
  s.stop(false, 'Done.');
  // Written again: in this session and in a later one, in another file and wording.
  const later = session(root, s.data);
  const again = [s, later].map((x, i) => {
    x.prompt('Write the notes again.');
    const file = path.join(root, `.claude/rules/again-${i}.md`);
    add(file, `- See shop-${RAND}-v2 for it`);
    const out = x.post('Bash', { command: 'node notes.mjs' });
    assert.equal(denied(x.pre('Write', { file_path: path.join(root, '.claude/rules/x.md'), content: `- Board ${RAND}\n` })), !read(file).includes(RAND), answer);
    return !read(file).includes(RAND);
  });
  assert.equal(again[0], again[1], answer);
  assert.ok(!stored(s.data).includes(RAND));
  return again[0];
};
const cut = (what) => (f) => fs.writeFileSync(f, read(f).replace(RAND, what));
const drop = (f) => fs.writeFileSync(f, read(f).split('\n').filter((l) => !l.includes(RAND)).join('\n'));

test('a string the person confirms as a secret is one from then on, in later sessions too', () => {
  for (const answer of ['Yes, that is a secret, take it out.', 'yes', "It's the API key for the board, remove it"]) assert.equal(confirmed({ answer, between: cut('[removed]') }), true, answer);
  // Whatever Claude did with the line, and also before it did anything.
  assert.equal(confirmed({ answer: 'Yes, that is a secret. Take it out.', between: drop }), true);
  // An answer that can't be read (another language): the string cut out of its line, right after, is the sign.
  assert.equal(confirmed({ answer: 'Taip, išimk.', reply: 'Ar tai slaptas raktas?', between: cut('`[removed]`') }), true);
  assert.equal(confirmed({ answer: 'Taip, išimk.', reply: 'Ar tai slaptas raktas?', between: cut('$BOARD_KEY') }), true);
});

test('a string that goes for another reason is not taken for a secret', () => {
  assert.equal(confirmed({ answer: 'No, that is only the board id.', between: cut('[removed]') }), false, 'the person said no');
  assert.equal(confirmed({ answer: 'Now make the file shorter.', between: drop }), false, 'its line went');
  assert.equal(confirmed({ answer: 'Now make the file shorter.', between: (f) => fs.writeFileSync(f, '# Shop\n') }), false, 'the file was written anew');
  assert.equal(confirmed({ answer: 'We moved to another board.', between: cut(OTHER) }), false, 'another one took its place');
  assert.equal(confirmed({ answer: 'Call it by its name.', between: cut('the staging board') }), false, 'a name took its place');
  assert.equal(confirmed({ answer: 'yes', reply: 'Shall I also run the tests?', between: drop }), false, 'yes to something else');
  assert.equal(confirmed({ answer: 'Yes, remove it.', reply: 'Is that string a secret? And shall I remove the old script?', between: drop }), false, 'yes to one of two questions');
});

test('of several strings, those taken out after a yes are the secrets', () => {
  const answer = 'Yes, the first one is a secret.', text = `- one ${RAND}\n- two ${OTHER}`;
  assert.equal(confirmed({ text, answer, between: drop }), true);
  assert.equal(confirmed({ text, answer, between: (f) => fs.writeFileSync(f, read(f).split('\n').filter((l) => !l.includes(OTHER)).join('\n')) }), false);
});

test('one string is one, wherever it stands', () => {
  const root = project(), s = session(root), f = md(root);
  let notes = 0;
  for (const text of [`- The board is ${RAND}`, `- https://x.example.com/s/${RAND}`, `- https://y.example.com/view/${RAND}/more`, `- files are in ./shared/${RAND}`, `- also shop-${RAND}-staging`]) {
    s.prompt('Note this.');
    if (NOTE.test(ctxOf(edit(s, f, text).post))) notes++;
    quiet(s.stop());
  }
  assert.equal(notes, 1);
});

test('a string Claude took out by itself is a secret from then on; one that went with its line is new when it comes back', () => {
  for (const [between, gone] of [[cut('[removed]'), true], [cut('(kept in 1Password)'), true], [drop, false]]) {
    const root = project(), s = session(root), f = md(root);
    s.prompt('Note this.');
    edit(s, f, `- staging box: ${RAND}`);
    between(f);
    s.post('Bash', { command: 'node notes.mjs' });
    s.stop(false, 'Noted, without the string.');
    const later = session(root, s.data);
    later.prompt('Write it down again.');
    const { pre, post } = edit(later, f, `- staging box again: ${RAND}`);
    assert.equal(denied(pre), gone);
    if (!gone) assert.match(ctxOf(post), NOTE, 'never left without a word');
  }
});

test('a yes to something else confirms nothing: Claude judged the string an id and asked nothing', () => {
  assert.equal(confirmed({ answer: 'Yes, and that is the key point.', reply: 'Noted the board.', between: drop }), false);
});

test('a string under a secret name is refused and taken out, and Claude is not left to judge it', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('x');
  for (const text of [`- **API key:** ${RAND}`, `| Service | API key |\n|---|---|\n| Maps | ${RAND} |`, `API key:\n\n\`\`\`\n${RAND}\n\`\`\``]) {
    const input = { file_path: f, content: `${read(f)}${text}\n` };
    assert.ok(denied(s.pre('Write', input)), text);
    assert.ok(denied(s.pre('Write', input)), `every time: ${text}`);
    add(f, text);
    const out = s.post('Bash', { command: 'node notes.mjs' });
    assert.ok(!read(f).includes(RAND), text);
    assert.match(out.systemMessage, /What matched: a value given under a name like token or password/);
  }
});
