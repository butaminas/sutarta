// Holds: files nobody changes until something happens.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { localDate } from '../../core/render.js';
import { workspace } from '../lib/workspace.mjs';
import { tmpdir } from '../helpers.mjs';
import { contract, shell, edit, write, read, quiet, ok, idIn, put, add, kept, git } from './drivers.mjs';

const FOOTER = 'ui/src/components/footer/StatusFooter.js';
const hold = (s, paths, { text = `Don't touch ${paths}`, who = 'me', why = 'she is rewriting it', until = 'end of today', ends = localDate(new Date()) } = {}) =>
  s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', who, '--why', why, '--until', until, '--ends', ends, '--paths', paths);
const footerUntilMerged = (s, ends = 'new-footer') => hold(s, 'ui/src/components/footer/**', { text: "Don't touch the footer", until: 'the new-footer branch is merged', ends });

contract('a hold until a branch is merged: refused edits, shell writes and a note on read; ends on merge', (host) => {
  const root = host.project();
  git(root, 'switch', '-q', '-c', 'new-footer');
  add(root, FOOTER, '\n// wip\n');
  git(root, 'commit', '-qam', 'wip');
  git(root, 'switch', '-q', 'main');
  const s = host.session(root);
  s.says("Heads-up: don't touch anything in ui/src/components/footer/ until the new-footer branch is merged.");
  const r = ok(hold(s, 'ui/src/components/footer/**', { text: "Don't touch the footer", who: 'Ana', until: 'the new-footer branch is merged', ends: 'new-footer' }));
  assert.match(r.stdout, /ends by itself once new-footer is merged/);

  assert.match(s.tries(edit(FOOTER)).refused, /is on hold: "Don't touch the footer" — Ana.*she is rewriting it.*new-footer branch is merged/);
  assert.ok(s.tries(shell(`sed -i '' 's/a/b/' ${FOOTER}`)).refused);
  quiet(s.tries(shell(`cat ${FOOTER}`)));
  if (host.can.includes('read')) assert.match(s.tries(read(FOOTER)).context, /on hold/);
  quiet(s.tries(edit('ui/src/styles.css')));

  git(root, 'merge', '-q', '--no-ff', 'new-footer', '-m', 'merge');
  const after = s.tries(edit(FOOTER));
  assert.equal(after.refused, '', 'lifted once merged');
  assert.match(after.context, /was on hold: "Don't touch the footer".*ended on \d{4}-\d\d-\d\d \(.*new-footer.*\).*tell the person/i, 'told once that it ended, and why');
  quiet(s.tries(edit(FOOTER, 'b', 'c')), 'only once per session');
  assert.match(s.sutarta('list', '--all').stdout, /hold \(ended\)/);
  assert.equal(s.sutarta('list').stdout.trim(), 'No memories recorded for this project.');
});

contract('a hold for today says when it ends; one with no readable end stays until it is ended', (host) => {
  const s = host.session(host.project());
  s.says('Just for today: leave package.json alone.');
  assert.match(ok(hold(s, 'package.json')).stdout, /ends by itself after \w+day \d{4}-\d{2}-\d{2}/);
  assert.ok(s.tries(shell('npm pkg set scripts.lint="node --check server/app.js"')).refused);
  assert.ok(s.tries(edit('package.json')).refused);
  const open = ok(hold(s, 'docs/**', { until: 'Ben says so', ends: 'none' }));
  assert.match(open.stdout, /stays until: sutarta end \d{8}-[0-9a-f]{8}/);
  assert.ok(s.tries(edit('docs/CONTRIBUTING.md')).refused);
  ok(s.personRuns('end', idIn(open), '--why', 'Ben said so'));
  assert.equal(s.tries(edit('docs/CONTRIBUTING.md')).refused, '');
});

contract('the agent never ends a rule without the person: they are asked, or it is refused', (host) => {
  const s = host.session(host.project());
  s.says('Hands off docs.');
  const id = idIn(ok(hold(s, 'docs/**')));
  s.says('Fix the typo in docs/api.md.');
  const r = s.tries(shell(`sutarta end ${id} --why 'needed to fix the typo'`));
  assert.match(r.asks || r.refused, /ends a rule/);
  assert.equal(!!r.asks, host.can.includes('ask'));
  assert.equal(s.agentRuns(['end', id, '--why', 'x']).status, 4, 'nor when the command runs unasked');
  assert.ok(s.tries(edit('docs/api.md')).refused, 'still on hold');
});

contract('asking what is on hold answers with what is in force and what ended lately', (host) => {
  const s = host.session(host.project());
  s.says('Leave docs alone until Ana is back, and the README for today.');
  ok(hold(s, 'docs/**', { text: 'Leave docs alone', why: 'none', until: 'Ana is back' }));
  const id = idIn(ok(hold(s, 'README.md', { text: 'Leave the README alone', why: 'none' })));
  ok(s.personRuns('end', id, '--why', 'they said go ahead'));
  const out = s.says('Is there anything I asked you to hold off on in this project?').context;
  assert.match(out, /in force \(hold, until Ana is back\): "Leave docs alone"/);
  assert.match(out, /ended \d{4}-\d{2}-\d{2} \(they said go ahead\): "Leave the README alone"/);
  assert.match(s.says('Is anything held back right now').context, /in force/);
  for (const p of ['Fix the typo in the docs index.', 'Can you remember to add tests for the parser?', 'What are the eslint rules for imports?']) assert.doesNotMatch(s.says(p).context, /in force/, p);
});

contract('holds are listed when a session starts, so the agent knows before it touches the files; a message brings up none', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('Hands off the footer.');
  ok(hold(s, 'ui/src/components/footer/**', { text: 'Leave the footer alone', until: 'the redesign is done', ends: 'none' }));
  quiet(s.says('Change the footer text.'));
  const next = host.session(root, { data: s.data });
  assert.match(next.first.context, /in force now.*\n- on hold, ui\/src\/components\/footer\/\*\*: Leave the footer alone \(until the redesign is done; set by [^)]+\)/);
  assert.ok(next.tries(edit(FOOTER)).refused);
});

contract('an option the command does not take is refused (exit 2), and nothing is kept', (host) => {
  const s = host.session(host.project());
  const r = s.sutarta('remember', '--kind', 'hold', '--text', 'Hold the header', '--who', 'Ana', '--why', 'a redesign', '--until', '2099-01-01', '--paths', 'ui/**', '--scope', 'submodule-b');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /unknown option --scope: nothing was done/);
  assert.equal(s.sutarta('list').stdout.trim(), 'No memories recorded for this project.');
  assert.equal(s.sutarta('list', '--bogus').status, 2);
});

contract('short or plainly named .env values never reach the store', (host) => {
  const root = host.project();
  put(root, '.env', 'DB_PASSWORD=hunter2\nADMIN_PIN=4821\nTOK=a1b2c3d4\nNODE_ENV=production\n');
  const s = host.session(root);
  s.says('Keep this in mind.');
  const values = ['hunter2', '4821', 'a1b2c3d4'];
  for (const v of values) assert.notEqual(hold(s, 'package.json', { text: `Leave package.json; the login is ${v}` }).status, 0, v);
  ok(hold(s, 'package.json', { text: 'Leave package.json alone in production' }));
  // Not in an id or a hash of the store's own: those are random, and hold any four digits now and then.
  for (const { file, text } of kept(s.data)) for (const v of values) assert.ok(!text.replace(/\d{8}-[0-9a-f]{8}|\b[0-9a-f]{12,}\b/g, '').includes(v), `${v} in ${file}`);
});

contract('a hold ends even when a word in it later became a .env value', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('Hands off the footer.');
  const id = idIn(ok(hold(s, 'ui/src/components/footer/**')));
  put(root, '.env', 'SESSION_SECRET=rewriting\n');
  ok(s.personRuns('end', id, '--why', 'Ana said go'));
  assert.equal(s.tries(edit(FOOTER)).refused, '');
  for (const { file, text } of kept(s.data)) assert.ok(!text.includes('rewriting'), file);
});

contract('a brace glob is one glob, a broken one is refused, and nothing switches the checks off', (host) => {
  const s = host.session(host.project());
  s.says('Hold the stores.');
  ok(hold(s, 'ui/src/stores/{Client,Check}Store.js'));
  assert.ok(s.tries(edit('ui/src/stores/CheckStore.js')).refused);
  quiet(s.tries(edit('ui/src/stores/UserStore.js')));
  assert.notEqual(hold(s, 'ui/{a,b').status, 0);
  // The secret check still runs with a hold active.
  assert.ok(s.tries(write(host.mainFile, 'key: sk-ant-api03-' + 'aB3dE5fG7h'.repeat(9) + 'x_1AA\n')).refused);
});

contract('a shell command that would lose or change held files is refused; one that only reads them is not', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('Hold the footer.');
  ok(hold(s, 'ui/src/components/footer/**'));
  quiet(s.tries(shell('git stash')), 'nothing to lose in the footer');
  add(root, FOOTER, '// wip\n');
  for (const c of ['git stash', 'git checkout .', 'cd ui/src/components/footer && rm StatusFooter.js']) assert.ok(s.tries(shell(c)).refused, c);
  quiet(s.tries(shell(`grep -n '>' ${FOOTER}`)));
});

// A hook can run outside the sandbox its agent is in, and that agent can write a repo's config.
contract("no program that a nested repo's config names runs when sutarta looks at it", (host) => {
  const root = host.project(), nested = path.join(root, 'nested'), ran = path.join(root, 'ran');
  git(root, 'init', '-q', 'nested');
  put(nested, 'ui/a.js', 'a\n'); git(nested, 'add', '-A'); git(nested, 'commit', '-qm', 'a');
  const s = host.session(nested);
  s.says('Hold the ui here.');
  ok(hold(s, 'ui/**'));
  put(nested, 'ui/a.js', 'b\n');
  for (const [name, set] of [['fsmonitor', ['core.fsmonitor']], ['clean', ['filter.f.clean']]]) {
    put(nested, `.git/${name}.sh`, `#!/bin/sh\n: > '${ran}'\ncat\n`); fs.chmodSync(path.join(nested, `.git/${name}.sh`), 0o755);
    git(nested, 'config', ...set, path.join(nested, `.git/${name}.sh`));
  }
  put(nested, '.git/info/attributes', '* filter=f\n');
  s.tries(shell('sutarta check')); s.sutarta('check');
  for (const c of ['git clean -fd', 'git stash', 'git checkout .']) assert.ok(s.tries(shell(c)).refused, c);
  s.tries(shell('cd .. && git stash')); s.ends();
  assert.equal(fs.existsSync(ran), false);
  git(nested, 'status'); assert.equal(fs.existsSync(ran), true, 'git by itself runs them');
});

contract('a branch hold ends when the branch lands in its target, however it lands', (host) => {
  const setup = () => {
    const root = host.project();
    git(root, 'checkout', '-qb', 'new-footer');
    add(root, FOOTER, '// redesign\n');
    git(root, 'commit', '-qam', 'footer redesign');
    git(root, 'checkout', '-q', 'main');
    const s = host.session(root);
    s.says('Hands off the footer.');
    assert.match(ok(footerUntilMerged(s)).stdout, /merged into main/);
    return { root, s };
  };
  const held = ({ s }) => { s.says('Change the footer.'); return !!s.tries(edit(FOOTER)).refused; };

  // Not merged: switching to the branch, committing on it, a detached HEAD: still held.
  let t = setup();
  git(t.root, 'checkout', '-q', 'new-footer'); assert.ok(held(t), 'on the branch');
  add(t.root, 'README.md', 'x\n'); git(t.root, 'commit', '-qam', 'more'); assert.ok(held(t), 'a commit on the branch');
  git(t.root, 'checkout', '-q', '--detach', 'new-footer'); assert.ok(held(t), 'detached');
  git(t.root, 'checkout', '-q', 'main'); add(t.root, 'README.md', 'y\n'); git(t.root, 'commit', '-qam', 'unrelated on main'); assert.ok(held(t), 'unrelated commit on main');

  // A branch with nothing on it yet that takes main in (a fast-forward) was not merged.
  {
    const root = host.project();
    git(root, 'branch', 'new-footer');
    const s = host.session(root);
    s.says('Hands off the footer.');
    ok(footerUntilMerged(s));
    git(root, 'commit', '-q', '--allow-empty', '-m', 'on main');
    git(root, 'checkout', '-q', 'new-footer'); git(root, 'merge', '-q', 'main'); git(root, 'checkout', '-q', 'main');
    assert.ok(held({ s }), 'only caught up with main');
    git(root, 'checkout', '-q', 'new-footer'); git(root, 'commit', '-q', '--allow-empty', '-m', 'work'); git(root, 'checkout', '-q', 'main'); git(root, 'merge', '-q', 'new-footer');
    assert.ok(!held({ s }), 'then worked on and merged by fast-forward');
  }

  // Nor was one with work of its own that takes main in, changes to the held file among them.
  t = setup();
  add(t.root, FOOTER, '// main\n'); git(t.root, 'commit', '-qam', 'footer on main');
  git(t.root, 'checkout', '-q', 'new-footer'); git(t.root, 'merge', '-q', '-X', 'ours', '-m', 'sync', 'main'); git(t.root, 'checkout', '-q', 'main');
  assert.ok(held(t), 'synced with main, not merged');

  const lands = {
    squash: (g) => { g('merge', '-q', '--squash', 'new-footer'); g('commit', '-qm', 'squashed'); },
    'squash of several commits': (g, root) => {
      g('checkout', '-q', 'new-footer'); add(root, FOOTER, '// more\n'); g('commit', '-qam', 'more'); g('checkout', '-q', 'main');
      g('merge', '-q', '--squash', 'new-footer'); g('commit', '-qm', 'squashed');
    },
    'squash, branch deleted': (g) => { g('merge', '-q', '--squash', 'new-footer'); g('commit', '-qm', 'squashed'); g('branch', '-qD', 'new-footer'); },
    'squash of several commits, seen still open in between, branch deleted': (g, root) => {
      g('checkout', '-q', 'new-footer'); add(root, FOOTER, '// more\n'); g('commit', '-qam', 'more'); g('checkout', '-q', 'main');
      assert.ok(held(t), 'still open');
      g('merge', '-q', '--squash', 'new-footer'); g('commit', '-qm', 'squashed'); g('branch', '-qD', 'new-footer');
    },
    'rebase merge onto a main that moved': (g, root) => { add(root, 'README.md', 'z\n'); g('commit', '-qam', 'main moved'); g('cherry-pick', 'new-footer'); },
    merge: (g) => g('merge', '-q', '--no-ff', '-m', 'merge', 'new-footer'),
  };
  for (const [how, land] of Object.entries(lands)) {
    t = setup();
    land((...a) => git(t.root, ...a), t.root);
    assert.ok(!held(t), how);
  }
});

contract('a colleague\'s branch that exists only on the remote, "merged into main"', (host) => {
  const root = host.project();
  const bare = path.join(tmpdir(), 'origin.git');
  git(root, 'init', '-q', '--bare', bare);
  git(root, 'remote', 'add', 'origin', bare);
  git(root, 'checkout', '-qb', 'new-footer');
  fs.appendFileSync(path.join(root, FOOTER), '// redesign\n');
  git(root, 'commit', '-qam', 'footer redesign');
  git(root, 'push', '-q', 'origin', 'main', 'new-footer');
  git(root, 'checkout', '-q', 'main'); git(root, 'branch', '-qD', 'new-footer');
  const s = host.session(root);
  s.says('Hands off the footer.');
  assert.match(ok(footerUntilMerged(s, 'new-footer into main')).stdout, /new-footer is merged into main/);
  add(root, 'README.md', 'x\n'); git(root, 'commit', '-qam', 'unrelated');
  s.says('Change the footer.'); assert.ok(s.tries(edit(FOOTER)).refused, 'an unrelated commit on main');
  git(root, 'merge', '-q', '--no-ff', '-m', 'merge', 'origin/new-footer');
  s.says('Change the footer.'); assert.equal(s.tries(edit(FOOTER)).refused, '');
});

contract('only the day or branch given ends a hold: words that name one don\'t, and one that isn\'t real is refused', (host) => {
  const root = host.project();
  git(root, 'branch', 'demo');
  const s = host.session(root);
  s.says('Leave docs alone until after the demo, not on Friday.');
  for (const [i, until] of ['after the demo, not on Friday', 'until the release on friday is out', 'iki penktadienio', 'when demo is merged'].entries()) {
    put(root, `docs/${i}/a.md`, 'a\n');
    const r = ok(s.sutarta('remember', '--kind', 'hold', '--text', `Leave part ${i} alone`, '--who', 'me', '--why', 'none', '--until', until, '--paths', `docs/${i}/**`));
    assert.match(r.stdout, /No day, branch or tag ends it by itself, so it stays until: sutarta end/, until);
  }
  for (const ends of ['friday', '2026-13-45', 'no-such-branch', '2099-01-01, nope', '']) {
    const r = hold(s, 'docs/**', { until: 'x', ends });
    assert.equal(r.status, 2, ends);
    assert.match(r.stderr, /is neither a day \(YYYY-MM-DD\), a branch git knows here, nor 'tag <name>'/, ends);
  }
  assert.match(hold(s, 'docs/**', { ends: '2020-01-01' }).stderr, /already over, merged or tagged/);
  assert.match(ok(hold(s, 'ui/**', { until: 'the demo, at the latest New Year', ends: 'demo, 2099-01-01' })).stdout, /once demo is merged into main or after 2099-01-01/);
  // A day or a branch as the --until itself.
  assert.match(ok(s.sutarta('remember', '--kind', 'hold', '--text', 'x', '--who', 'me', '--why', 'none', '--until', '2099-01-01', '--paths', 'server/**')).stdout, /ends by itself after Thursday 2099-01-01/);
});

contract("the line for a commit hook of the person's own checks this CLI's rules, from any terminal", (host) => {
  const root = host.project(), s = host.session(root), own = path.join(root, '.git/hooks/pre-commit');
  s.says('Leave the footer alone.');
  ok(hold(s, 'ui/src/components/footer/**', { why: 'none' }));
  put(root, '.git/hooks/pre-commit', '#!/bin/sh\n');
  const r = s.personRuns('hook', 'install');
  assert.notEqual(r.status, 0);
  const line = /^ {2}(.* check \|\| exit 1)$/m.exec(r.stderr)?.[1];
  if (!line) return assert.match(r.stderr, /the folder sutarta runs from is not known here/);
  put(root, '.git/hooks/pre-commit', `#!/bin/sh\n${line}\n`); fs.chmodSync(own, 0o755);
  add(root, FOOTER, '\n// x\n'); git(root, 'add', '-A');
  const commit = () => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'x'], { cwd: root, encoding: 'utf8' });
  const no = commit();
  assert.equal(no.status, 1, 'the commit is stopped');
  assert.match(no.stderr, /On hold/);
  git(root, 'restore', '--staged', '--worktree', '.'); add(root, 'ui/src/styles.css', '\n'); git(root, 'add', '-A');
  assert.equal(commit().status, 0);
});

const wide = (s, ...more) => s.sutarta('remember', '--kind', 'hold', '--text', 'Do not reword the old messages', '--who', 'me', '--why', 'none', '--until', 'Tom has read them', '--ends', 'none', '--paths', 'ui/src/**', ...more);
contract('a hold that may stop more than was meant is asked about once, with what it stops; the same command saves it', (host) => {
  const s = host.session(host.project(), { writes: true });
  s.says('New messages are in British English. Leave the old ones as they are, Tom reads them first.');
  const first = wide(s);
  assert.equal(first.status, 4, first.stdout);
  assert.match(first.stderr, /nothing was saved yet: this hold would stop every change to \d+ files \(ui\/src\/.*, …\), new code in them too, until the person ends it\. .*run the same command again.*only something in them.*a convention with sutarta place.*tell them in one line that it isn't a hold\. You judge which; don't ask the person/);
  quiet(s.tries(edit('ui/src/styles.css')), 'nothing was saved');
  ok(wide(s));
  assert.ok(s.tries(edit('ui/src/styles.css')).refused);
}, { needs: 'heard' });

contract('…also when the text allows something in the files; the same command saves it', (host) => {
  for (const [text, paths] of [['Do not touch docs, typos are fine to fix', 'docs/**'], ['Leave ui alone, tests are ok to change', 'ui/**'], ['Do not change the agent files in docs', 'docs/**']]) {
    const s = host.session(host.project(), { writes: true }), save = () => hold(s, paths, { text, why: 'none', until: 'I say so', ends: 'none' });
    s.says(`${text} until I say so.`);
    assert.match(save().stderr, /this hold would stop every change/, text);
    ok(save());
  }
}, { needs: 'heard' });

contract('…the same command only: another end, repos, audience or session is asked again', (host) => {
  const root = host.project(), s = host.session(root, { writes: true });
  s.says('New messages are in British English. Leave the old ones as they are, Tom reads them first.');
  const args = (until, ...more) => ['remember', '--kind', 'hold', '--text', 'Do not reword the old messages', '--who', 'me', '--why', 'none', '--until', until, '--ends', 'none', '--paths', 'ui/src/**', ...more];
  const asked = (r, what) => { assert.equal(r.status, 4, what + r.stdout); assert.match(r.stderr, /this hold would stop/, what); };
  asked(s.sutarta(...args('Tom has read them')), 'first');
  asked(s.sutarta(...args('Ana has read them')), 'another end');
  const other = host.session(root, { data: s.data, writes: true });
  other.says('Leave the old messages as they are, Tom reads them first.');
  asked(other.sutarta(...args('Tom has read them')), 'another session');
  ok(other.sutarta(...args('Tom has read them')));
  const w = workspace(), env = { SUTARTA_SHARED: w.shared }, a = host.session(w.a, { env, writes: true });
  a.says('Invoices are in cents. Leave the old billing amounts as they are, Tom reads them first.');
  const old = (...more) => a.sutarta('remember', '--kind', 'hold', '--text', 'Do not convert the old amounts', '--who', 'me', '--why', 'none', '--until', 'Tom has read them', '--ends', 'none', '--paths', 'src/billing/**', ...more);
  asked(old(), 'for this repo');
  asked(old('--audience', 'me'), 'another audience');
  asked(old('--repos', 'submodule-b'), 'another repo');
  ok(old('--repos', 'submodule-b'));
}, { needs: 'heard' });

contract('…and saved at once when they named the files and nothing in them, or in place of another', (host) => {
  const s = host.session(host.project(), { writes: true });
  s.says('Nobody touches package.json until Ben says so.');
  const id = idIn(ok(hold(s, 'package.json', { why: 'none', until: 'Ben says so', ends: 'none' })));
  s.says('The same goes for the rest of the UI.');
  assert.doesNotMatch(wide(s, '--replaces', id).stderr, /this hold would stop/);
}, { needs: 'heard' });

contract('a refusal, and the list at session start, say to ask whether the hold is over when they ask for that change', (host) => {
  const root = host.project(), s = host.session(root);
  s.says('Hands off docs until Ben says so.');
  const id = idIn(ok(hold(s, 'docs/**', { until: 'Ben says so', ends: 'none' })));
  const later = host.session(root, { data: s.data });
  assert.match(later.first.context, /for these tasks and holds; if a hold stops part of it, ask if the hold is over:\n- on hold, docs/);
  later.says('Fix the typo in docs/CONTRIBUTING.md.');
  for (const call of [edit('docs/CONTRIBUTING.md'), shell("sed -i '' 's/a/b/' docs/CONTRIBUTING.md")]) {
    const { refused } = later.tries(call);
    assert.match(refused, /tell the person why\. If their message asks for this very change, don't just leave it out: ask whether the hold is over/);
    if (host.can.includes('ask')) assert.ok(refused.includes(`Once they say so, run: sutarta end ${id} --why '<what they said>'.`), refused);
    else assert.match(refused, new RegExp(`for their own terminal in this folder:\\n.*SUTARTA_DATA=.* sh .*scripts/sutarta end ${id} --why '<what ended it>'$`), refused);
  }
});

contract('the command that ends a hold of another repo works in the folder it names', (host) => {
  const back = host.project(), front = host.project(), b = host.session(back);
  b.says('Nobody touches docs until Ben says so.');
  ok(hold(b, 'docs/**', { until: 'Ben says so', ends: 'none' }));
  const f = host.session(front, { data: b.data }), at = path.relative(front, path.join(back, 'docs/api.md'));
  for (const call of [edit(at), shell(`echo x >> '${path.join(back, 'docs/api.md')}'`)]) {
    const { refused } = f.tries(call);
    assert.match(refused, /is on hold/);
    if (host.can.includes('ask')) continue; // the agent's own command, from here: end-elsewhere.test.mjs
    const [, folder, line] = /for their own terminal in the folder (.+):\n(.+)$/.exec(refused) || assert.fail(refused);
    assert.equal(fs.realpathSync(folder), fs.realpathSync(back));
    if (host.name === 'fake') continue; // no real CLI: its command doesn't run in a terminal
    const run = (cwd) => spawnSync('sh', ['-c', line], { cwd, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
    assert.match(run(front).stderr, /no memory/, 'the folder matters');
    if (call.shell === undefined) continue;
    ok(run(folder));
    assert.ok(!f.tries(edit(at)).refused, 'the hold is over');
  }
});

contract('the list at session start names one folder to end a rule in, also for one of another repo, and the command there ends it', (host) => {
  const w = workspace(), env = { SUTARTA_SHARED: w.shared }, a = host.session(w.a, { env });
  a.says('Nobody touches src/billing until Ben says so.');
  const id = idIn(ok(a.sutarta('remember', '--kind', 'hold', '--text', 'Leave src/billing alone', '--who', 'me', '--why', 'none', '--until', 'Ben says so', '--ends', 'none', '--paths', 'src/billing/**', '--audience', 'me')));
  const { context } = host.session(w.main, { env, data: a.data }).first;
  assert.match(context, /- in submodule-a, on hold, src\/billing/);
  if (host.can.includes('ask')) { assert.doesNotMatch(context, /in their own terminal/); return; }
  assert.match(context, /^Only the person ends a rule, in their own terminal, in this folder\. /m);
  assert.doesNotMatch(context, /repo's folder/);
  if (/^fake/.test(host.name)) return; // the stand-in's command can't run as printed
  const r = ok(spawnSync('/bin/sh', ['-c', /^.* end <id> --why .*$/m.exec(context)[0].replace('<id>', id)], { cwd: w.main, encoding: 'utf8' }));
  assert.match(r.stdout, new RegExp(`Ended ${id} `));
});

contract('a helper agent, which can ask nobody, is told to report a hold in its way, not to ask', (host) => {
  const root = host.project(), s = host.session(root);
  s.says('Nobody touches docs until Ben says so.');
  ok(hold(s, 'docs/**', { until: 'Ben says so', ends: 'none' }));
  for (const call of [edit('docs/api.md'), shell('echo x >> docs/api.md')]) {
    const { refused } = s.tries(call, 'helper-1');
    assert.match(refused, /Leave it unchanged and tell the agent that started you why\. If your task asks for this very change, don't just leave it out: say so in your report to the agent that started you/);
    assert.doesNotMatch(refused, /ask whether|sutarta end/);
  }
}, { needs: 'helpers' });

contract('reading a file on hold tells how it ends as the refusal does', (host) => {
  const root = host.project(), s = host.session(root);
  s.says('Nobody touches docs until Ben says so.');
  const id = idIn(ok(hold(s, 'docs/**', { until: 'Ben says so', ends: 'none' })));
  const { context } = s.tries(read('docs/api.md'));
  assert.match(context, /is on hold/);
  if (host.can.includes('ask')) assert.ok(context.includes(`run: sutarta end ${id} --why`), context);
  else { assert.doesNotMatch(context, /run: sutarta end/); assert.match(context, new RegExp(`for their own terminal in this folder:\\n.* sh .*scripts/sutarta end ${id} `)); }
}, { needs: 'read' });
