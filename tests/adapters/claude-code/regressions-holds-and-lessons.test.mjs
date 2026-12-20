// Regression tests for holds, blocks and learning: each reproduces a bug before its fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, denied, write, ctxOf, reasonOf, git, asked, nudgeOf } from './flow.mjs';
import { bashWrites } from '../../../core/rules.js';
import { scan, removalNotice } from '../../../core/stale.js';
import { instructionFiles } from '../../../adapters/claude-code/files.js';

const stored = (data) => {
  const out = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(fs.readFileSync(p, 'utf8')); } };
  walk(data);
  return out.join('\n');
};
const hold = (s, paths, extra = []) => s.sutarta('remember', '--kind', 'hold', '--text', `Don't touch ${paths}`, '--who', 'me', '--why', 'she is rewriting it', '--until', 'end of today', '--paths', paths, ...extra);

test('short or plainly named .env values never reach the store', () => {
  const root = project();
  write(root, '.env', 'DB_PASSWORD=hunter2x9\nADMIN_PIN=7q~zK3vw\nTOK=a1b2c3d4\nNODE_ENV=production\n');
  const s = session(root);
  s.prompt('Keep this in mind.');
  for (const v of ['hunter2x9', '7q~zK3vw', 'a1b2c3d4']) {
    const r = s.sutarta('remember', '--kind', 'hold', '--text', `Leave package.json; the login is ${v}`, '--who', 'me', '--why', 'upgrade', '--until', 'end of today', '--paths', 'package.json');
    assert.notEqual(r.status, 0, v);
  }
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave package.json alone in production', '--who', 'me', '--why', 'upgrade', '--until', 'end of today', '--paths', 'package.json').status, 0);
  const all = stored(s.data);
  for (const v of ['hunter2x9', '7q~zK3vw', 'a1b2c3d4']) assert.ok(!all.includes(v), v);
});

test('a hold ends even when a word in it later became a .env value', () => {
  const root = project();
  const s = session(root);
  s.prompt('Hands off the footer.');
  const r = hold(s, 'ui/src/components/footer/**');
  assert.equal(r.status, 0, r.stderr);
  const id = r.stdout.match(/\d{8}-[0-9a-f]{8}/)[0];
  write(root, '.env', 'SESSION_SECRET=rewriting\n');
  s.prompt('Ana said the footer is free now, end the hold.');
  const e = s.sutarta('end', id, '--why', 'Ana said go');
  assert.equal(e.status, 0, e.stderr);
  assert.ok(!denied(s.pre('Edit', { file_path: path.join(root, 'ui/src/components/footer/StatusFooter.js'), old_string: 'a', new_string: 'b' })));
  assert.match(stored(s.data), /she is rewriting it/, 'what was stored keeps its words');
});

test('a brace glob is one glob, a broken one is refused, and nothing switches the checks off', () => {
  const root = project();
  const s = session(root);
  s.prompt('Hold the stores.');
  assert.equal(hold(s, 'ui/src/stores/{Client,Check}Store.js').status, 0);
  assert.ok(denied(s.pre('Edit', { file_path: path.join(root, 'ui/src/stores/CheckStore.js'), old_string: 'a', new_string: 'b' })));
  assert.equal(s.pre('Edit', { file_path: path.join(root, 'ui/src/stores/UserStore.js'), old_string: 'a', new_string: 'b' }), null);
  assert.notEqual(hold(s, 'ui/{a,b').status, 0);
  // The secret check still runs with a hold active.
  assert.ok(denied(s.pre('Write', { file_path: path.join(root, 'CLAUDE.md'), content: 'key: sk-ant-api03-' + 'x'.repeat(90) + '\n' })));
});

test('shell writes that pass a hold, and harmless commands that were denied', () => {
  const root = project();
  const opt = { root, cwd: root };
  const has = (c, p) => assert.ok(bashWrites(c, opt).includes(p), `${c} -> ${JSON.stringify(bashWrites(c, opt))}`);
  const none = (c) => assert.deepEqual(bashWrites(c, opt), [], c);
  has('cd ui/src/components/footer && rm StatusFooter.js', 'ui/src/components/footer/StatusFooter.js');
  has(`node -e 'require("fs").writeFileSync("package.json","x")'`, 'package.json');
  has(`python3 -c "open('package.json','w').write('x')"`, 'package.json');
  has('npx prettier --write ui/src/styles.css', 'ui/src/styles.css');
  has('echo x >| package.json', 'package.json');
  has('vim -c wq package.json', 'package.json');
  has('patch -p1 < fix.patch', '.');
  has('git apply fix.patch', '.');
  has('cp README.md ui/', 'ui/README.md');
  for (const c of [`grep -n '>' package.json`, 'git restore --staged package.json', 'git checkout docs/update-readme', 'npm pkg get version', 'npm version', 'npm i -g typescript', 'git apply --check fix.patch',
    "cat > notes.txt <<'EOF'\nrm package.json\nEOF"]) assert.ok(!bashWrites(c, opt).includes('package.json') && !bashWrites(c, opt).includes('.'), c);
  none('npm pkg get version');

  // Whole-tree discards count only when a held path has changes.
  const s = session(root);
  s.prompt('Hold the footer.');
  assert.equal(hold(s, 'ui/src/components/footer/**').status, 0);
  assert.equal(s.pre('Bash', { command: 'git stash' }), null, 'nothing to lose in the footer');
  fs.appendFileSync(path.join(root, 'ui/src/components/footer/StatusFooter.js'), '// wip\n');
  assert.ok(denied(s.pre('Bash', { command: 'git stash' })));
  assert.ok(denied(s.pre('Bash', { command: 'git checkout .' })));
  assert.ok(denied(s.pre('Bash', { command: 'cd ui/src/components/footer && rm StatusFooter.js' })));
  assert.equal(s.pre('Bash', { command: `grep -n '>' ui/src/components/footer/StatusFooter.js` }), null);
});

test('warnings about something else are not removal notices', () => {
  assert.equal(removalNotice('(node:4242) [DEP0040] DeprecationWarning: The punycode module is deprecated. Please use a userland alternative instead.', 'npm test'), null);
  assert.equal(removalNotice('npm warn deprecated rimraf@3.0.2: Rimraf versions prior to v4 are no longer supported', 'npm install'), null);
  assert.equal(removalNotice('hint: to re-run, use --force instead of deleting the db', 'npm run db:migrate'), null);
  assert.equal(removalNotice('  ✔ rejects formats that are no longer supported', 'npm test'), null);
  assert.ok(removalNotice('npm run dev has been removed. Use npm run serve instead.', 'npm run dev'));
});

test('after a failure: the same command again, a fix in the code or only looking asks nothing; a different command that worked asks to save or skip', () => {
  const root = project();
  const s = session(root);
  const none = [
    () => { s.fail('npm test', 'Exit code 1'); s.post('Bash', { command: 'npm test' }); },
    () => { s.fail('npm test', 'Exit code 1'); s.post('Bash', { command: 'npm test 2>&1 | tail -5' }); },
    () => { s.fail('npm test', 'Exit code 1'); s.post('Bash', { command: "sed -i '' 's/a/b/' server/app.js" }); s.post('Bash', { command: 'npm test' }); },
    () => { s.fail('cd ui && npm test', 'Exit code 1'); s.post('Bash', { command: 'cd ui && ls' }); s.post('Bash', { command: 'git status' }); },
    () => { s.fail('npm test', 'Command timed out'); s.post('Bash', { command: 'npm run build:ui' }); s.post('Bash', { command: 'npm test' }); },
    () => { s.fail('npm run serve', 'Exit code 143'); s.post('Bash', { command: 'npm test' }); },
  ];
  none.forEach((run, i) => { s.prompt(`Case ${i}.`); run(); assert.equal(s.stop(), null, `case ${i}`); });
  // Cheap and generous: a different command worked. The agent judges it; a skip costs one line.
  const asks = [
    () => { s.fail('npm test', 'Exit code 1'); s.post('Bash', { command: 'npm test -- --test-name-pattern=health' }); },
    () => { s.fail('python3 -m pytest tests/a', 'Exit code 1'); s.post('Bash', { command: 'python3 -m pytest tests/b' }); },
    () => { s.fail('eslint .', 'Exit code 127\neslint: command not found'); s.post('Bash', { command: 'npx eslint .' }); },
    () => { s.fail('git push', 'Exit code 1'); s.post('Bash', { command: 'git push -u origin main' }); },
    () => { s.post('Bash', { command: 'node scripts/report.mjs; echo "exit: $?"' }, { stdout: 'report: no data file\nexit: 1\n' }); s.post('Bash', { command: 'node scripts/report.mjs --data db' }, { stdout: 'ok' }); },
  ];
  asks.forEach((run, i) => { s.prompt(`Ask ${i}.`); run(); assert.match(nudgeOf(s.stop()), /a different one worked: a lesson/, `ask ${i}`); assert.equal(s.stop(true), null); });
  // The real thing still blocks: a step first, or a variable set.
  s.prompt('Run the tests.');
  s.fail('npm test', 'Exit code 1');
  s.post('Bash', { command: 'npm run build:ui && npm test' });
  assert.ok(asked(s.stop()));
  s.prompt('Run the health test.');
  s.fail('node --test server/health.test.js', 'Exit code 1');
  s.post('Bash', { command: 'APP_MODE=test node --test server/health.test.js' });
  assert.ok(asked(s.stop()));
});

test('SUTARTA_STOP_NUDGE=off: the turn end never sends Claude back', () => {
  const root = project();
  for (const [v, sent] of [[null, true], ['off', false]]) {
    const s = session(root, undefined, v ? { SUTARTA_STOP_NUDGE: v } : {});
    s.prompt('Run the tests.');
    s.fail('npm test', 'Exit code 1');
    s.post('Bash', { command: 'npm run build:ui && npm test' });
    assert.equal(asked(s.stop()), sent, String(v));
  }
});

test('binaries, other packages and lines that already say it are not stale', () => {
  const root = project();
  write(root, 'ui/package.json', JSON.stringify({ scripts: { storybook: 'storybook dev' } }));
  write(root, 'ui/CLAUDE.md', 'Run `npm run storybook` for the component gallery.\n');
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), [
    'Type-check with `pnpm tsc --noEmit`.', 'Lint with `yarn eslint .`.', 'Build all with `pnpm -r build` or `pnpm --filter ui build`.',
    'Start the UI with `yarn workspace ui dev`.', 'Or just `npm start`.', 'Middleware are no longer registered in `server/kernel.js`.', '',
  ].join('\n'));
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'docs');
  const found = scan(root, instructionFiles).map((f) => `${f.file}:${f.ref}`);
  for (const bad of ['tsc', 'eslint', 'build', 'dev', 'start', 'storybook', 'kernel']) assert.ok(!found.some((f) => f.includes(bad) && !f.includes('npm run dev')), `${bad}: ${found}`);
});

test('a branch hold ends when the branch lands in its target, however it lands', () => {
  const setup = () => {
    const root = project();
    git(root, 'checkout', '-qb', 'new-footer');
    fs.appendFileSync(path.join(root, 'ui/src/components/footer/StatusFooter.js'), '// redesign\n');
    git(root, 'commit', '-qam', 'footer redesign');
    git(root, 'checkout', '-q', 'main');
    const s = session(root);
    s.prompt('Hands off the footer.');
    const r = s.sutarta('remember', '--kind', 'hold', '--text', "Don't touch the footer", '--who', 'me', '--why', 'Rasa is rewriting it', '--until', 'the new-footer branch is merged', '--paths', 'ui/src/components/footer/**');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /merged into main/);
    return { root, s };
  };
  const edit = (root) => ({ file_path: path.join(root, 'ui/src/components/footer/StatusFooter.js'), old_string: 'a', new_string: 'b' });
  const held = ({ root, s }) => { s.prompt('Change the footer.'); return denied(s.pre('Edit', edit(root))); };

  // Not merged: switching to the branch, committing on it, a detached HEAD: still held.
  let t = setup();
  git(t.root, 'checkout', '-q', 'new-footer'); assert.ok(held(t), 'on the branch');
  fs.appendFileSync(path.join(t.root, 'README.md'), 'x\n'); git(t.root, 'commit', '-qam', 'more'); assert.ok(held(t), 'a commit on the branch');
  git(t.root, 'checkout', '-q', '--detach', 'new-footer'); assert.ok(held(t), 'detached');
  git(t.root, 'checkout', '-q', 'main'); fs.appendFileSync(path.join(t.root, 'README.md'), 'y\n'); git(t.root, 'commit', '-qam', 'unrelated on main'); assert.ok(held(t), 'unrelated commit on main');

  // A branch with nothing on it yet that takes main in (a fast-forward) was not merged.
  {
    const root = project();
    git(root, 'branch', 'new-footer');
    const s = session(root);
    s.prompt('Hands off the footer.');
    s.sutarta('remember', '--kind', 'hold', '--text', "Don't touch the footer", '--who', 'me', '--why', 'none', '--until', 'the new-footer branch is merged', '--paths', 'ui/src/components/footer/**');
    git(root, 'commit', '-q', '--allow-empty', '-m', 'on main');
    git(root, 'checkout', '-q', 'new-footer'); git(root, 'merge', '-q', 'main'); git(root, 'checkout', '-q', 'main');
    assert.ok(held({ root, s }), 'only caught up with main');
    git(root, 'checkout', '-q', 'new-footer'); git(root, 'commit', '-q', '--allow-empty', '-m', 'work'); git(root, 'checkout', '-q', 'main'); git(root, 'merge', '-q', 'new-footer');
    assert.ok(!held({ root, s }), 'then worked on and merged by fast-forward');
  }

  // Squash merge, then the branch deleted.
  t = setup();
  git(t.root, 'merge', '-q', '--squash', 'new-footer'); git(t.root, 'commit', '-qm', 'squashed');
  assert.ok(!held(t), 'squash');
  t = setup();
  git(t.root, 'merge', '-q', '--squash', 'new-footer'); git(t.root, 'commit', '-qm', 'squashed'); git(t.root, 'branch', '-qD', 'new-footer');
  assert.ok(!held(t), 'squash, branch deleted');

  // Rebase merge: the commit cherry-picked onto a main that moved.
  t = setup();
  fs.appendFileSync(path.join(t.root, 'README.md'), 'z\n'); git(t.root, 'commit', '-qam', 'main moved');
  git(t.root, 'cherry-pick', 'new-footer');
  assert.ok(!held(t), 'rebase merge');

  // A plain merge.
  t = setup();
  git(t.root, 'merge', '-q', '--no-ff', '-m', 'merge', 'new-footer');
  assert.ok(!held(t), 'merge');
});

test('day wordings', async () => {
  const { parseUntil } = await import('../../../core/rules.js');
  const now = new Date('2026-12-05T10:00:00'); // a Saturday
  const day = (u) => parseUntil(u, { root: process.cwd(), now }).last_day;
  assert.equal(day('until end of friday'), '2026-12-11');
  assert.equal(day('until the release on friday'), '2026-12-11');
  // "until" and "till" include the day named; only "before" ends the day before it.
  assert.equal(day('until friday'), '2026-12-11');
  assert.equal(day('till Friday'), '2026-12-11');
  assert.equal(day('Friday'), '2026-12-11', 'a day named alone, as --until Friday');
  assert.equal(day('tomorrow'), '2026-12-06');
  assert.equal(day('next Friday'), '2026-12-11');
  assert.equal(day('before friday'), '2026-12-10');
  assert.equal(day('until tomorrow evening'), '2026-12-06');
  assert.equal(day('until tomorrow'), '2026-12-06');
  assert.equal(day('before tomorrow'), '2026-12-05');
  assert.equal(day('until 2026-12-09'), '2026-12-09');
  assert.equal(day('before 2026-12-09'), '2026-12-08');
  assert.equal(day('for today'), '2026-12-05');
  assert.equal(day('until Ben is back (not today)'), undefined);
  assert.equal(parseUntil('until 2026-13-45', { root: process.cwd(), now }).invalid, '2026-13-45');
});

test('a colleague\'s branch that exists only on the remote, "merged into main"', () => {
  const root = project();
  const bare = path.join(path.dirname(root), path.basename(root) + '-origin.git');
  git(root, 'init', '-q', '--bare', bare);
  git(root, 'remote', 'add', 'origin', bare);
  git(root, 'checkout', '-qb', 'new-footer');
  fs.appendFileSync(path.join(root, 'ui/src/components/footer/StatusFooter.js'), '// redesign\n');
  git(root, 'commit', '-qam', 'footer redesign');
  git(root, 'push', '-q', 'origin', 'main', 'new-footer');
  git(root, 'checkout', '-q', 'main'); git(root, 'branch', '-qD', 'new-footer');
  const s = session(root);
  s.prompt('Hands off the footer.');
  const r = s.sutarta('remember', '--kind', 'hold', '--text', "Don't touch the footer", '--who', 'me', '--why', 'Rasa is rewriting it', '--until', 'the new-footer branch is merged into main', '--paths', 'ui/src/components/footer/**');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /new-footer is merged into main/);
  const edit = { file_path: path.join(root, 'ui/src/components/footer/StatusFooter.js'), old_string: 'a', new_string: 'b' };
  fs.appendFileSync(path.join(root, 'README.md'), 'x\n'); git(root, 'commit', '-qam', 'unrelated');
  s.prompt('Change the footer.'); assert.ok(denied(s.pre('Edit', edit)), 'an unrelated commit on main');
  git(root, 'merge', '-q', '--no-ff', '-m', 'merge', 'origin/new-footer');
  s.prompt('Change the footer.'); assert.ok(!denied(s.pre('Edit', edit)));
});
