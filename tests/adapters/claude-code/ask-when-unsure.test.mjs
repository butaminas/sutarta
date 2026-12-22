// A string that only looks random is a guess: it stays in the person's file and Claude asks, once. What
// is certain (a .env value, a known shape, a value given as a secret) is removed or refused as ever.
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
const QUESTION = /ask the person in one plain sentence/;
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
  s.prompt('Note the build id.');
  const { pre, post } = edit(s, f, `- The build id is ${RAND}`);
  assert.equal(denied(pre), false, 'not refused as well');
  assert.ok(read(f).includes(RAND), 'left in the file');
  assert.match(ctxOf(post), QUESTION);
  assert.ok(ctxOf(post).includes(`CLAUDE.md (line ${lineOf(f, RAND)})`), ctxOf(post));
  for (let i = 0; i + 6 <= RAND.length; i++) assert.ok(!JSON.stringify(post).includes(RAND.slice(i, i + 6)), 'no part of it is shown');
  assert.equal(post.systemMessage, undefined, 'the person gets the question from Claude, not a notice too');
  assert.equal(asked(s.stop()), false, 'and Claude is not sent back for it');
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
    assert.doesNotMatch(ctxOf(out), QUESTION, text);
    assert.ok(denied(s.pre('Write', { file_path: f, content: `${read(f)}${text}\n` })), `refused: ${text}`);
    assert.ok(denied(s.pre('Bash', { command: `cat >> CLAUDE.md <<'EOF'\n${text}\nEOF` })), `refused from the shell: ${text}`);
  }
  // On one line with a guess: the certain part goes, the rest stays and is asked about.
  add(f, `- build ${OTHER} uses ${GHP}`);
  const both = s.post('Bash', { command: 'node notes.mjs' });
  assert.ok(read(f).includes(`- build ${OTHER} uses [removed]`), read(f).slice(-200));
  assert.match(both.systemMessage, /replaced a secret/);
  assert.match(ctxOf(both), QUESTION);
});

test('a string the person called a token in their own message is no guess', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt(`Try it on staging, the token is ${RAND}.`);
  assert.ok(denied(s.pre('Write', { file_path: f, content: `${read(f)}- staging: ${RAND}\n` })));
  add(f, `- staging: ${RAND}`);
  const out = s.post('Bash', { command: 'node notes.mjs' });
  assert.ok(!read(f).includes(RAND));
  assert.doesNotMatch(ctxOf(out), QUESTION);
  assert.ok(!stored(s.data).includes(RAND));
});

test('several strings make one question, and it covers every file', () => {
  const root = project(), s = session(root), f = md(root), rule = path.join(root, '.claude/rules/ids.md'), mem = path.join(path.dirname(s.base.transcript_path), 'memory/notes.md');
  s.prompt('Note the ids.');
  add(f, `- one ${RAND}\n- two ${OTHER} and ${HEX}`);
  add(rule, `- three ${RAND.toLowerCase()}7`);
  add(mem, `- four ${OTHER.toLowerCase()}9`);
  const out = ctxOf(s.post('Bash', { command: 'node notes.mjs' }));
  assert.equal(out.match(/ask the person/g).length, 1);
  assert.ok(out.includes(`CLAUDE.md (lines ${lineOf(f, RAND)}, ${lineOf(f, OTHER)})`), out);
  assert.match(out, /\.claude\/rules\/ids\.md \(line 1\)/);
  assert.match(out, /notes\.md \(line 1\)/);
  quiet(s.post('Bash', { command: 'node notes.mjs' }));
  assert.equal(asked(s.stop()), false);
});

test('asked once: not next turn, not after the line moved, not in another session', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Note the id.');
  assert.match(ctxOf(edit(s, f, `- The build id is ${RAND}`).post), QUESTION);
  s.stop();
  s.prompt('No, that is not a secret.');
  quiet(edit(s, f, '- Use tabs').post, 'the next turn');
  fs.writeFileSync(f, read(f).replace(`- The build id is ${RAND}\n`, ''));
  add(path.join(root, '.claude/rules/build.md'), `- Build ids look like \`${RAND}\``);
  quiet(s.post('Bash', { command: 'node notes.mjs' }), 'moved and reworded');
  s.stop();
  const later = session(root, s.data);
  later.prompt('Write it down again.');
  quiet(edit(later, f, `- Again: ${RAND}`).post, 'another session');
  quiet(later.stop());
  assert.match(ctxOf(edit(later, f, `- New: ${OTHER}`).post), QUESTION, 'another string is its own question');
  // Nothing readable is kept: not the string, nor a hash anyone could work out from it.
  const all = stored(s.data);
  assert.ok(!all.includes(RAND) && !all.includes(RAND.slice(4, 16)));
  for (const alg of ['sha256', 'sha1', 'md5']) assert.ok(!all.includes(crypto.createHash(alg).update(RAND).digest('hex').slice(0, 10)), alg);
});

test('an interrupted turn: the question that was never put is brought up with the next message, not for ever', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Note the id.');
  edit(s, f, `- The build id is ${RAND}`);
  const next = ctxOf(s.prompt('Go on.')); // no Stop came
  assert.match(next, QUESTION);
  assert.ok(next.includes(`CLAUDE.md (line ${lineOf(f, RAND)})`));
  assert.doesNotMatch(ctxOf(s.prompt('And on.')), QUESTION);
  // Taken out in the meantime: nothing to ask.
  add(f, `- other ${OTHER}`);
  s.post('Bash', { command: 'node notes.mjs' });
  fs.writeFileSync(f, read(f).replace(OTHER, 'x'));
  assert.doesNotMatch(ctxOf(s.prompt('Next.')), QUESTION);
});

test('a guess first seen when the turn ends sends Claude back once, together with what else is asked', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('x');
  add(f, `- id ${RAND}`); // by a route no hook saw
  const out = s.stop();
  assert.match(nudgeOf(out), QUESTION);
  assert.equal(asked(s.stop(true)), false);
  assert.equal(asked(s.stop()), false, 'also when the host does not say it was sent back');
  s.prompt('From now on, always run the linter before you push.');
  add(f, `- id ${OTHER}`);
  const both = nudgeOf(s.stop());
  assert.match(both, /save or skip/);
  assert.match(both, QUESTION);
});

test('lines the person had are never asked about, also when Claude rewords or moves one', () => {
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

test('a turn nobody typed asks nothing; the person is asked in the next one they type', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('x');
  s.stop();
  s.prompt('<task-notification>\n<task-id>a1</task-id>\n<status>completed</status>\n</task-notification>');
  const out = edit(s, f, `- id ${RAND}`).post;
  assert.doesNotMatch(ctxOf(out), QUESTION);
  assert.match(out.systemMessage, /left .*CLAUDE\.md \(line \d+\)/);
  assert.equal(asked(s.stop()), false);
  assert.match(ctxOf(s.prompt('Thanks, what is next?')), QUESTION);
  s.stop();
  assert.doesNotMatch(ctxOf(s.prompt('And now?')), QUESTION);
});

test('without a person: the file is left, it is reported once, and nothing loops', () => {
  const root = project(), s = session(root, undefined, { CLAUDE_CODE_SESSION_ATTENDED: '0' }), f = md(root);
  s.prompt('Note the id.');
  const { pre, post } = edit(s, f, `- id ${RAND}`);
  assert.equal(denied(pre), false);
  assert.ok(read(f).includes(RAND));
  assert.doesNotMatch(ctxOf(post), QUESTION);
  assert.match(ctxOf(post), /name the file and line in your final message/);
  assert.match(post.systemMessage, /left .*CLAUDE\.md \(line \d+\)/);
  quiet(s.post('Bash', { command: 'node notes.mjs' }));
  assert.equal(asked(s.stop()), false);
  add(f, `- other ${OTHER}`);
  const end = s.stop();
  assert.equal(asked(end), false, 'never sent back');
  assert.match(end.systemMessage, /left /);
});

test('a subagent reports it; the main conversation asks, once', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('Have an agent note the id.');
  add(f, `- id ${RAND}`);
  const out = hook('PostToolUse', { ...s.base, agent_id: 'a1', agent_type: 'general-purpose', tool_name: 'Bash', tool_input: { command: 'node notes.mjs' }, tool_response: {} }, s.env);
  assert.doesNotMatch(ctxOf(out), QUESTION);
  assert.match(ctxOf(out), /name the file and line in your final message/);
  assert.match(nudgeOf(s.stop()), QUESTION);
  assert.equal(asked(s.stop(true)), false);
  assert.doesNotMatch(ctxOf(s.prompt('ok')), QUESTION);
});

test('a guess in a shell write goes through too; a file nobody asks about afterwards is refused as before', () => {
  const root = project(), s = session(root), f = md(root);
  s.prompt('x');
  const c = `echo '- id ${RAND}' >> CLAUDE.md`;
  assert.equal(denied(s.pre('Bash', { command: c })), false);
  add(f, `- id ${RAND}`);
  assert.match(ctxOf(s.post('Bash', { command: c })), QUESTION);
  // Settings and scripts under .claude/ are never swept: no question would follow.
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

test('the store is as strict as ever; when it was only a guess, Claude is told so', () => {
  const root = project(), s = session(root);
  const remember = (text) => s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'me', '--why', 'none', '--until', 'the launch', '--paths', 'ui/**');
  const place = (text) => s.sutarta('place', '--kind', 'convention', '--text', text, '--who', 'me', '--why', 'none', '--where', 'all');
  for (const run of [remember, place]) {
    const guess = run(`Leave board ${RAND} alone`);
    assert.equal(guess.status, 3);
    assert.match(guess.stderr, /only a random-looking string/);
    assert.match(guess.stderr, /ask the person|without it/);
    assert.ok(!guess.stderr.includes(RAND));
    const sure = run(`Leave ${GHP} alone`);
    assert.equal(sure.status, 3);
    assert.doesNotMatch(sure.stderr, /random-looking/);
  }
  assert.ok(!stored(s.data).includes(RAND));
});
