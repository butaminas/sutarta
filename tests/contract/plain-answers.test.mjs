// Answers that real sessions with a small model misread: each says what the agent needs to go on, once.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contract, shell, edit, quiet, ok, put, add, get } from './drivers.mjs';
import { tmpdir } from '../helpers.mjs';
import { workspace } from '../lib/workspace.mjs';

const NONE = /Nothing in this command ran, an edit in it neither\./;
const RULE = 'Commit messages are Conventional Commits without a scope';
const place = (s, text, ...more) => s.sutarta('place', '--kind', 'convention', '--text', text, ...(more.includes('--who') ? [] : ['--who', 'Ana']), ...(more.includes('--why') ? [] : ['--why', 'none']), ...(more.includes('--where') ? [] : ['--where', 'all']), ...more);

contract('an edit chained with the commit a rule holds back: the refusal says that the edit did not happen either', (host) => {
  const rules = [['moment', '--before', 'git commit', '--run', 'npm run zebra'], ['task', '--task', 'committing changes', '--trigger', 'git commit']];
  const chains = [
    "sed -i '' s/20/25/ server/greet.js && git add server/greet.js && git commit -m 'Page size'",
    "python3 - <<'PY'\nopen('server/greet.js','w').write('x')\nPY\ngit commit -am 'Page size'",
  ];
  for (const [kind, ...opts] of rules) for (const line of [...chains, "git commit -m 'Page size'", "git commit -F - <<'E'\nPage size\nE", "cat <<A <<B\nx\nA\ngit commit -m x\nB"]) {
    const root = host.project(), s = host.session(root);
    ok(s.sutarta('remember', '--kind', kind, '--text', 'Lint the SQL first', '--who', 'me', '--why', 'none', ...opts));
    const { refused } = host.session(root, { data: s.data }).tries(shell(line));
    if (line.startsWith('cat <<A')) { assert.equal(refused, '', 'the commit is text in the second here-document'); continue; }
    assert.match(refused, /Lint the SQL first/, line);
    (chains.includes(line) ? assert.match : assert.doesNotMatch)(refused, NONE, `${kind}: ${line}`);
  }
});

contract('place: a rule that is there word for word is recorded already, and no edit is offered', (host) => {
  const root = host.project(), s = host.session(root);
  add(root, host.mainFile, `\n- ${RULE} — Ana, 2026-12-01: shorter subjects\n- Keep functions small and named for what they do.\n`);
  const at = get(root, host.mainFile).split('\n').findIndex((l) => l.includes(RULE)) + 1;
  for (const more of [[], ['--why', 'shorter subjects'], ['--who', 'Ben']]) {
    const { stdout } = ok(place(s, `${RULE}.`, ...more));
    assert.equal(stdout.trim(), `Already recorded in ${host.mainFile}, line ${at}: nothing to do.`);
  }
  assert.doesNotMatch(ok(place(s, 'Keep functions small and named for what they do')).stdout, /^Already recorded/, 'a line a person wrote');
  // What changes something is still an edit.
  s.says('Commit messages have no scope since the changelog tool chokes on them.');
  assert.match(ok(place(s, RULE, '--why', 'the changelog tool chokes on them')).stdout, /earlier version of this rule\. Replace it/);
  assert.match(ok(place(s, RULE.replace('without', 'with'))).stdout, /earlier version of this rule\. Replace it/);
  assert.doesNotMatch(ok(place(s, RULE, '--where', 'server')).stdout, /^Already recorded/, 'for a folder, and there for the whole project');
});

contract('place: the same words are no record in a code block, a comment, with more below them, in other letters or for another reason', (host) => {
  const text = 'Pass userId and -R to every call of the tab bar', line = `- ${text} — Ana, 2026-12-01: the server needs it`;
  const not = {
    'a code block': `\`\`\`md\n${line}\n\`\`\`\n`,
    'a longer fence': `~~~~\n~~~\n${line}\n~~~~\n`,
    'a comment': `<!--\n${line}\n-->\n`,
    'a comment that opens after another': `<!-- a --> <!-- b\n${line}\n-->\n`,
    'an exception below': `${line}\n  Except in the admin screens.\n- Other\n`,
    'an exception after an empty line': `${line}\n\n  Except in the admin screens.\n`,
    'a list of its own below': `${line}\n  - not in tests\n`,
    'a line that goes on': `${line}\nand only there\n`,
    'a list in another': `- Never do any of these:\n  ${line}\n`,
    'a person\'s line': `- ${text}\n`,
    'other letters': `${line.replace('userId', 'userid')}\n`,
    'another flag': `${line.replace('-R', '-r')}\n`,
  };
  for (const [name, md] of Object.entries(not)) {
    const root = host.project(), s = host.session(root);
    add(root, host.mainFile, `\n${md}`);
    const { stdout } = ok(place(s, text));
    assert.doesNotMatch(stdout, /Already recorded/, name);
    assert.ok(stdout.includes(`- ${text} — Ana, `), `${name}: the edit as before: ${stdout}`);
  }
  // Where it is one, between others and after a block, a comment and a hand-written list.
  const root = host.project(), s = host.session(root);
  add(root, host.mainFile, `\n\`\`\`\nx\n\`\`\`\n<!-- a\nb -->\n- Never:\n  - this\n${line}\n- Other\n`);
  assert.match(ok(place(s, text)).stdout, /^Already recorded/);
  // A word of the rule is no reason its ending gives.
  s.says('That is because of the tab, and the server needs it.');
  assert.match(ok(place(s, text, '--why', 'tab')).stdout, /Replace it/);
  assert.match(ok(place(s, text, '--why', 'the server needs it.')).stdout, /^Already recorded/);
});

contract('place: not recorded there, the remark comes up again', (host) => {
  const root = host.project(), s = host.session(root);
  add(root, host.mainFile, `\n\`\`\`\n- ${RULE} — Ana, 2026-12-01\n\`\`\`\n`);
  s.says('From now on, commit messages are Conventional Commits without a scope.');
  ok(place(s, RULE));
  s.ends();
  assert.match(s.says('Fix the typo.').context, /not recorded then/);
});

contract('place: found there already, the remark it was about is settled', (host) => {
  const root = host.project(), s = host.session(root);
  add(root, host.mainFile, `\n- ${RULE} — Ana, 2026-12-01\n`);
  s.says('From now on, commit messages are Conventional Commits without a scope.');
  ok(place(s, RULE));
  quiet(s.ends());
  assert.doesNotMatch(s.says('Fix the typo.').context, /not recorded then/);
});

contract('place: the same for a rule of one folder, where that agent reads it', (host) => {
  const root = host.project(), s = host.session(root);
  const text = 'Any change of an answer bumps the revision counter';
  const first = ok(place(s, text, '--where', 'server')).stdout;
  const target = /^Target: (\S+)/.exec(first)[1], body = /exactly:\n\n([^]*?)\n\nDon't write/.exec(first)[1];
  put(root, target, `${body}\n`);
  assert.match(ok(place(s, text, '--where', 'server')).stdout, new RegExp(`^Already recorded in ${target.replaceAll('.', '\\.')}, line \\d+: nothing to do\\.\\n$`));
});

contract('a rule for all the submodules names the one no shared space here lists, once a session', (host) => {
  const w = workspace(), env = { SUTARTA_SHARED: w.shared };
  const NOT = /Not in submodule-c, which no shared space you can read lists: say so if they meant all\./;
  let n = 0;
  const to = (s, repos, ...more) => ok(s.sutarta('place', '--kind', 'convention', '--text', `Rule number ${'abcdefghij'[n++].repeat(4)}`, '--who', 'Ana', '--why', 'none', '--repos', repos, ...more)).stdout;
  const s = host.session(w.main, { env });
  s.says('All the submodules say member instead of user from now on.');
  assert.doesNotMatch(to(s, 'submodule-b'), /submodule-c/, 'for one of them');
  const named = to(s, 'submodule-a,submodule-b,submodule-c');
  assert.match(named, /Left out: submodule-c/);
  assert.doesNotMatch(named, NOT, 'said once');
  assert.match(to(s, 'submodule-a,submodule-b'), NOT);
  assert.doesNotMatch(to(s, 'submodule-a,submodule-b'), NOT, 'told');
  assert.match(to(host.session(w.main, { env }), 'all', '--where', 'all'), NOT);
  assert.match(ok(host.session(w.main, { env }).sutarta('remember', '--kind', 'hold', '--text', 'Leave the invoices alone', '--who', 'Ana', '--why', 'none', '--until', 'the audit is done', '--paths', 'src/billing/**', '--repos', 'submodule-a,submodule-b')).stdout, NOT);
  assert.doesNotMatch(to(host.session(w.main, { env: w.env }), 'submodule-a,submodule-b'), NOT, 'one who reads every space');
});

contract('a rule for repos says nothing of submodules when the person named the repos, or the space lists none of them', (host) => {
  const w = workspace();
  const args = (repos, ...more) => ['place', '--kind', 'convention', '--text', 'Say member instead of user', '--who', 'Ana', '--why', 'none', '--repos', repos, ...more];
  const s = host.session(w.main, { env: { SUTARTA_SHARED: w.shared }, writes: true });
  if (s.transcript) {
    const message = 'In submodule-a and submodule-b: say member instead of user.';
    s.says(message);
    if (host.name === 'claude-code') { fs.mkdirSync(path.dirname(s.transcript), { recursive: true }); fs.appendFileSync(s.transcript, JSON.stringify({ type: 'user', message: { role: 'user', content: message } }) + '\n'); }
    assert.doesNotMatch(ok(s.sutarta(...args('submodule-a,submodule-b'))).stdout, /submodule-c/);
  }
  const other = tmpdir();
  put(other, 'repos.json', JSON.stringify({ version: 1, name: 'other', repos: { main: { match: ['example.invalid/acme/main'] }, backend: { match: ['example.invalid/acme/backend'] } } }));
  fs.mkdirSync(path.join(other, 'memories'), { recursive: true });
  const o = host.session(w.main, { env: { SUTARTA_SHARED: other } });
  assert.doesNotMatch(ok(o.sutarta(...args('all', '--where', 'all'))).stdout, /submodule/);
  assert.doesNotMatch(ok(o.sutarta(...args('backend'))).stdout, /submodule/);
});

contract('place: --where . on a lesson says where it goes anyway, and is no reason to refuse', (host) => {
  const s = host.session(host.project());
  const lesson = (where) => s.sutarta('place', '--kind', 'lesson', '--text', 'Build the UI before `npm test`', '--failed', 'npm test', '--why', 'the tests load it', '--where', where);
  assert.match(ok(lesson('.')).stdout, /learned when/);
  assert.equal(lesson('server').status, 2);
});

contract('a rule that names a blocked command in backticks is recorded, and the command isn\'t taken for run', (host) => {
  const root = host.project(), s = host.session(root), text = 'Seed with `npm run seed`, never `npm run reset`; prices start with $';
  s.says('Never run npm run reset. And seed with npm run seed.');
  ok(s.sutarta('remember', '--kind', 'block', '--text', 'Never reset', '--who', 'me', '--why', 'none', '--run', 'npm run reset', '--start', 'strict'));
  const tries = (said) => s.tries(shell(`sutarta remember --kind hold --text '${said}' --who me --why none --until 'x' --ends none --paths 'server/**'`));
  assert.deepEqual(tries(text), tries('Seed first'), 'the same as for any other rule');
  ok(s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'me', '--why', 'none', '--until', 'x', '--ends', 'none', '--paths', 'server/**'));
  assert.ok(ok(s.sutarta('list')).stdout.includes(text));
});
