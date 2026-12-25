// A block kept in a repo, on the folder of one of its submodules (--run and --paths together): that folder is a repo
// of its own, and a command is matched there as if the rule were kept in it. Real git repos, on every driver.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contract, edit, ok, shell } from './drivers.mjs';
import { sh, workspace } from '../lib/workspace.mjs';
import { tmpdir } from '../helpers.mjs';
import { checkBlock } from '../../core/enforce.js';
import { realish } from '../../core/repos.js';

const block = (s, run, paths, text = 'Leave that package alone') => ok(s.sutarta('remember', '--kind', 'block', '--text', text, '--who', 'me', '--why', 'its data is real', '--start', 'strict', '--run', run, '--paths', paths));

contract("a block on a script in a submodule's folder stops every spelling of it there, and the command in the other submodules too", (host) => {
  const w = workspace();
  const main = host.session(w.main);
  main.says('Never run the reset in submodule-c.');
  block(main, 'npm run reset', 'packages/submodule-c');
  for (const c of ['npm --prefix packages/submodule-c run reset', 'cd packages/submodule-c && npm run reset', '(cd packages/submodule-c && npm run reset); npm test',
    'pnpm --filter @acme/submodule-c reset', 'node packages/submodule-c/scripts/reset.mjs', "git submodule foreach 'npm run reset'", 'npm run reset --prefix=packages/submodule-c']) assert.ok(main.tries(shell(c)).refused, `from main: ${c}`);
  for (const c of ['cd packages/submodule-b && npm run reset', 'cd packages/submodule-b && pnpm -r run reset']) assert.ok(main.tries(shell(c)).refused, `from main: ${c}`);
  assert.equal(main.tries(shell('npm --prefix packages/submodule-c test')).refused, '');
  const a = host.session(w.a, { data: main.data });
  a.says('Reset things.');
  for (const c of ['npm --prefix ../submodule-c run reset', 'node ../submodule-c/scripts/reset.mjs']) assert.ok(a.tries(shell(c)).refused, `from submodule-a: ${c}`);
  for (const c of ['npm run reset', 'npm run reset --workspaces=true', 'pnpm --recursive=true run reset', 'pnpm -w run reset', 'yarn reset', 'cd src && npm run reset', 'git status && npm run reset']) assert.ok(a.tries(shell(c)).refused, `a script may run anything: ${c}`);
});

contract('a block on git clean in one submodule: there in every spelling, and not in the next one', (host) => {
  const w = workspace();
  const main = host.session(w.main);
  main.says('Never run git clean in submodule-b.');
  block(main, 'git clean', 'packages/submodule-b/**');
  for (const c of ['git -C packages/submodule-b clean -fdx', 'cd packages/submodule-b && git clean -fd', "git submodule foreach 'git clean -fdx'", 'git submodule foreach --recursive git clean -fdx']) assert.ok(main.tries(shell(c)).refused, c);
  for (const c of ['git -C packages/submodule-a clean -fdx', 'cd packages/submodule-a && git clean -fd', 'git -C packages/submodule-b status']) assert.equal(main.tries(shell(c)).refused, '', c);
  // In the repo the rule was said in, the command stays stopped, as does a change to the files there.
  assert.ok(main.tries(shell('git clean -fd')).refused, 'in main itself');
  assert.ok(main.tries(edit('packages/submodule-b/src/user/profile.js', 'name', 'id')).refused, 'an edit there');
  assert.equal(main.tries(edit('packages/submodule-a/src/user/profile.js', 'name', 'id')).refused, '', 'an edit in the next one');
});

contract("a block on a submodule's folder and something else, or the project's root, counts in every submodule", (host) => {
  const w = workspace(), data = tmpdir(), root = realish(w.main);
  const s = host.session(w.main, { data });
  s.says('Never run git clean.');
  block(s, 'git clean', 'packages/submodule-b/**, README.md');
  for (const c of ['git -C packages/submodule-a clean -fdx', 'cd packages/submodule-c && git clean -fd', 'git -C packages/submodule-b clean -fd', 'git clean -fd']) assert.ok(s.tries(shell(c)).refused, c);
  // The root can't be given any more, but a rule saved long ago or by hand may have it.
  const part = (dir) => ({ dir: path.join(root, dir), text: 'git clean -fd' });
  for (const [paths, stops] of [[['packages/submodule-b', '.'], true], [['packages/submodule-b', './'], true], [['packages/submodule-b', '**'], true], [['packages/submodule-b', 'packages/**'], true], [['.'], true], [[], true], [['packages/submodule-b'], false], [['packages/submodule-b', 'packages/submodule-c/'], false]]) {
    const b = { meta: { id: '20261201-aaaaaaaa', kind: 'block', state: 'active', run: ['git clean'], paths, decided_by: ['Ana'], said_at: '2026-12-01' }, body: 'Never run git clean' };
    const hit = checkBlock({ rules: { hold: [], moment: [], task: [], block: [b] }, root, cwd: root, command: 'cd packages/submodule-a && git clean -fd', inner: [part('packages/submodule-a')], session: {}, turnKey: 't' });
    assert.equal(!!hit, stops, JSON.stringify(paths));
  }
});

contract('a block on a command and on a file: each by itself, in a submodule too', (host) => {
  const w = workspace();
  const main = host.session(w.main);
  main.says('Never reset, and never touch the data of submodule-c.');
  block(main, 'npm run reset', 'packages/submodule-c/data/app.db');
  assert.ok(main.tries(shell('npm --prefix packages/submodule-c run reset')).refused, 'the command where the file is');
  assert.ok(main.tries(shell('cd packages/submodule-a && npm run reset')).refused, 'a file limits no command');
  assert.ok(main.tries(shell('rm packages/submodule-c/data/app.db')).refused);
  assert.equal(main.tries(edit(path.join('packages', 'submodule-c', 'src/user/profile.js'), 'name', 'id')).refused, '');
});

// Only a line that plainly runs in another submodule, and nowhere else, is let go; in doubt it is stopped.
contract('a line in another submodule that could lead to the blocked one is stopped', (host) => {
  const w = workspace(), link = path.join(w.base, 'to-b');
  fs.symlinkSync(w.b, link);
  const main = host.session(w.main);
  main.says('Never run git clean in submodule-b.');
  block(main, 'git clean', 'packages/submodule-b');
  const a = host.session(w.a, { data: main.data });
  a.says('Clean up.');
  const away = ['env -C ../submodule-b git clean -fd', 'eval "cd ../submodule-b && git clean -fd"', 'echo ../submodule-b | xargs -I{} git -C {} clean -fd', 'GIT_DIR=../submodule-b/.git GIT_WORK_TREE=../submodule-b git clean -fd',
    'git --git-dir=$B/.git --work-tree=$B clean -fd', `git --git-dir=${link}/.git --work-tree=${link} clean -fd`, `git -c core.worktree=${link} clean -fd`, 'git -C ~/b clean -fd', 'sh -c "cd $B; git clean -fd"', 'cd $B; git clean -fd', 'cd nowhere; git clean -fd',
    `git config core.worktree ${link} && git clean -fd`, 'export GIT_DIR=x && git clean -fd', 'git clean -fd node_modules/@acme/submodule-b', 'git clean -fd && sh x.sh', 'for d in x; do git clean -fd; done', 'git clean -fd $(cat x)', 'cd ../submodule-c && git clean -fd'];
  for (const c of away) {
    assert.ok(a.tries(shell(c)).refused, `from submodule-a: ${c}`);
    if (!c.startsWith('cd ')) assert.ok(main.tries(shell(`cd packages/submodule-a && ${c}`)).refused, `from main: ${c}`);
  }
  for (const c of ['cd packages/submodule-a || git clean -fd', 'cd packages/submodule-a | git clean -fd', 'cd packages/submodule-a & git clean -fd']) assert.ok(main.tries(shell(c)).refused, c);
  for (const c of ['git clean -fd', 'git clean -fd src 2>&1 | tail -5', 'git status && git clean -fd']) assert.equal(a.tries(shell(c)).refused, '', `from submodule-a: ${c}`);
  for (const c of [`cd ${w.a} && git clean -fd`, 'cd packages/submodule-a; git clean -fdx', `git -C '${w.a}' clean -fd`]) assert.equal(main.tries(shell(c)).refused, '', `from main: ${c}`);
});

contract('only git clean by itself is let go: what runs a script, a task or a hook is stopped in every submodule', (host) => {
  const w = workspace(), wipe = path.join(w.a, 'wipe.sh');
  fs.writeFileSync(wipe, 'git clean -fd\n', { mode: 0o755 });
  fs.writeFileSync(path.join(w.a, 'Makefile'), 'wipe:\n\tgit clean -fd\n');
  fs.writeFileSync(path.join(w.a, 'package.json'), JSON.stringify({ name: '@acme/submodule-a', scripts: { wipe: 'git clean -fd', all: 'pnpm -r run wipe', prewipe: 'npm run away', away: 'cd ../submodule-b && git clean -fd' } }));
  // The rules by themselves: one on git clean, and one on a commit, which runs hooks.
  const root = realish(w.main), at = realish(w.a);
  const hit = (run, command, text = command) => !!checkBlock({ rules: { hold: [], moment: [], task: [], block: [{ meta: { id: '20261201-aaaaaaaa', kind: 'block', state: 'active', run, paths: ['packages/submodule-b'], decided_by: ['Ana'], said_at: '2026-12-01' }, body: 'Never' }] }, root, cwd: root, command: `cd packages/submodule-a && ${command}`, inner: [{ dir: at, text }], session: {}, turnKey: 't' });
  assert.equal(hit(['git clean'], 'git clean -fd'), false);
  for (const [run, c] of [['git commit', 'git commit -m x'], ['git reset --hard', 'git reset --hard'], ['git push', 'git push'], ['npm run wipe', 'npm run wipe'], ['npm run wipe', 'pnpm -w run wipe'], ['make wipe', 'make wipe'], ['./wipe.sh', './wipe.sh'], ['node x.js', 'node x.js'], ['npx lerna run wipe', 'npx lerna run wipe'], ['turbo run wipe', 'turbo run wipe']]) assert.ok(hit([run], c), c);
  assert.ok(hit(['git clean', 'npm run wipe'], 'npm run wipe'), 'one of two');
  assert.ok(hit(['git clean'], 'git clean -fd && npm install'), 'a package has hooks');
  const main = host.session(w.main);
  main.says('Never run git clean in submodule-b.');
  block(main, 'git clean', 'packages/submodule-b');
  for (const c of ['npm run wipe && git clean -fd', 'git clean -fd && npm install']) assert.ok(main.tries(shell(`cd packages/submodule-a && ${c}`)).refused, c);
});

contract("a submodule whose own git setup points at the blocked one is no other submodule", (host) => {
  const FORMS = ['cd packages/submodule-a && git clean -fd', 'git -C packages/submodule-a clean -fd', 'cd packages/submodule-a/src && git clean -fd'];
  for (const [how, point] of [
    ['core.worktree', (w) => sh(w.a, 'config', 'core.worktree', realish(w.b))],
    ['a copied .git file', (w) => fs.copyFileSync(path.join(w.b, '.git'), path.join(w.a, '.git'))],
    ['a .git file that names nothing', (w) => fs.writeFileSync(path.join(w.a, '.git'), 'gitdir: ../nowhere\n')],
  ]) {
    const w = workspace(), main = host.session(w.main);
    main.says('Never run git clean in submodule-b.');
    block(main, 'git clean', 'packages/submodule-b');
    for (const c of FORMS) assert.equal(main.tries(shell(c)).refused, '', `before: ${c}`);
    point(w);
    for (const c of FORMS) assert.ok(main.tries(shell(c)).refused, `${how}: ${c}`); // only asked, never run
  }
});

contract('a link to another repo, or a clone that only lies there, is no submodule: the block counts everywhere', (host) => {
  const w = workspace(), root = realish(w.main);
  fs.symlinkSync(w.backend, path.join(w.main, 'linked'));
  sh(w.main, 'clone', '-q', w.backend, 'nested');
  const inner = [{ dir: path.join(root, 'packages/submodule-a'), text: 'git clean -fd' }];
  for (const [paths, stops] of [[['linked'], true], [['nested/**'], true], [['nested', 'packages/submodule-c'], true], [['packages/submodule-c'], false]]) {
    const b = { meta: { id: '20261201-aaaaaaaa', kind: 'block', state: 'active', run: ['git clean'], paths, decided_by: ['Ana'], said_at: '2026-12-01' }, body: 'Never clean' };
    assert.equal(!!checkBlock({ rules: { hold: [], moment: [], task: [], block: [b] }, root, cwd: root, command: 'cd packages/submodule-a && git clean -fd', inner, session: {}, turnKey: 't' }), stops, JSON.stringify(paths));
  }
  const s = host.session(w.main);
  s.says('Never clean the nested one.');
  block(s, 'git clean', 'nested/**');
  assert.ok(s.tries(shell('cd packages/submodule-a && git clean -fd')).refused);
});
