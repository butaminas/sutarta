// A block kept in a repo, on the folder of one of its submodules (--run and --paths together): that folder is a repo
// of its own, and a command is matched there as if the rule were kept in it. Real git repos, on every driver.
import assert from 'node:assert/strict';
import path from 'node:path';
import { contract, edit, ok, shell } from './drivers.mjs';
import { workspace } from '../lib/workspace.mjs';
import { tmpdir } from '../helpers.mjs';
import { checkBlock } from '../../core/enforce.js';
import { realish } from '../../core/repos.js';

const block = (s, run, paths, text = 'Leave that package alone') => ok(s.sutarta('remember', '--kind', 'block', '--text', text, '--who', 'me', '--why', 'its data is real', '--start', 'strict', '--run', run, '--paths', paths));

contract("a block on a submodule's folder stops every spelling of the command there, and no other submodule's", (host) => {
  const w = workspace();
  const main = host.session(w.main);
  main.says('Never run the reset in submodule-c.');
  block(main, 'npm run reset', 'packages/submodule-c');
  for (const c of ['npm --prefix packages/submodule-c run reset', 'cd packages/submodule-c && npm run reset', '(cd packages/submodule-c && npm run reset); npm test',
    'pnpm --filter @acme/submodule-c reset', 'node packages/submodule-c/scripts/reset.mjs', "git submodule foreach 'npm run reset'", 'npm run reset --prefix=packages/submodule-c']) assert.ok(main.tries(shell(c)).refused, `from main: ${c}`);
  for (const c of ['npm --prefix packages/submodule-b run reset', 'cd packages/submodule-b && npm run reset', 'node packages/submodule-b/scripts/reset.mjs', 'npm --prefix packages/submodule-c test']) assert.equal(main.tries(shell(c)).refused, '', `from main: ${c}`);
  const a = host.session(w.a, { data: main.data });
  a.says('Reset things.');
  for (const c of ['npm --prefix ../submodule-c run reset', 'node ../submodule-c/scripts/reset.mjs']) assert.ok(a.tries(shell(c)).refused, `from submodule-a: ${c}`);
  assert.equal(a.tries(shell('npm run reset')).refused, '', "submodule-a's own reset");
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
