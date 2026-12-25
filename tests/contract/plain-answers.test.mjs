// Answers that real sessions with a small model misread: each says what the agent needs to go on, once.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contract, shell, edit, quiet, ok, put, add, get } from './drivers.mjs';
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
  for (const [kind, ...opts] of rules) for (const line of [...chains, "git commit -m 'Page size'", "git commit -F - <<'E'\nPage size\nE"]) {
    const root = host.project(), s = host.session(root);
    ok(s.sutarta('remember', '--kind', kind, '--text', 'Lint the SQL first', '--who', 'me', '--why', 'none', ...opts));
    const { refused } = host.session(root, { data: s.data }).tries(shell(line));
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
  assert.match(ok(place(s, 'keep functions small and named for what they do')).stdout, /^Already recorded/, 'a line a person wrote');
  // What changes something is still an edit.
  s.says('Commit messages have no scope since the changelog tool chokes on them.');
  assert.match(ok(place(s, RULE, '--why', 'the changelog tool chokes on them')).stdout, /earlier version of this rule\. Replace it/);
  assert.match(ok(place(s, RULE.replace('without', 'with'))).stdout, /earlier version of this rule\. Replace it/);
  assert.doesNotMatch(ok(place(s, RULE, '--where', 'server')).stdout, /^Already recorded/, 'for a folder, and there for the whole project');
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

contract('a rule for all the submodules names the one no shared space here lists; one for some of them does not', (host) => {
  const w = workspace();
  const s = host.session(w.main, { env: { SUTARTA_SHARED: w.shared } });
  const NOT = /Not in submodule-c, which no shared space you can read lists: say so if they meant all\./;
  const to = (repos, text, ...more) => ok(s.sutarta('place', '--kind', 'convention', '--text', text, '--who', 'Ana', '--why', 'none', '--repos', repos, ...more)).stdout;
  assert.match(to('submodule-a,submodule-b', 'Say member instead of user'), NOT);
  assert.match(to('all', 'Dates are written as year, month, day', '--where', 'all'), NOT);
  assert.doesNotMatch(to('submodule-b', 'Invoices are numbered without gaps'), /submodule-c/);
  const named = to('submodule-a,submodule-b,submodule-c', 'Tests sit next to the code');
  assert.match(named, /Left out: submodule-c/);
  assert.doesNotMatch(named, NOT, 'said once');
  assert.match(ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the invoices alone', '--who', 'Ana', '--why', 'none', '--until', 'the audit is done', '--paths', 'src/billing/**', '--repos', 'submodule-a,submodule-b')).stdout, NOT);
  const all = host.session(w.main, { env: w.env });
  assert.doesNotMatch(ok(all.sutarta('place', '--kind', 'convention', '--text', 'Log lines are in English', '--who', 'Ana', '--why', 'none', '--repos', 'submodule-a,submodule-b')).stdout, NOT, 'one who reads every space');
});

contract('an option that says what is so anyway is no reason to refuse: --start strict on a hold, --where . on a lesson', (host) => {
  const s = host.session(host.project());
  ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the footer alone', '--who', 'me', '--why', 'none', '--until', 'Friday', '--paths', 'web/footer.js', '--start', 'strict'));
  assert.match(s.tries(edit('web/footer.js')).refused, /on hold/);
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the menu alone', '--who', 'me', '--why', 'none', '--until', 'Friday', '--paths', 'web/menu.js', '--start', 'watch').status, 2);
  const lesson = (where) => s.sutarta('place', '--kind', 'lesson', '--text', 'Build the UI before `npm test`', '--failed', 'npm test', '--why', 'the tests load it', '--where', where);
  assert.match(ok(lesson('.')).stdout, /learned when/);
  assert.equal(lesson('server').status, 2);
});
