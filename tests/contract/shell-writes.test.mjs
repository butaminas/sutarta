// Shell commands that write into a held or blocked folder without spelling the file out, on every host. The whole
// table of commands is in tests/core/shell-writes.test.mjs; here is what depends on the way in.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { contract, git, ok, put, shell } from './drivers.mjs';

const hold = (s, paths) => ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave it', '--who', 'Ana', '--why', 'none', '--until', 'Ana says so', '--paths', paths));
const APPLY = (file) => `apply_patch <<'EOF'\n*** Begin Patch\n*** Update File: ${file}\n@@\n-a\n+b\n*** End Patch\nEOF`;
const stops = (s, c) => assert.match(s.tries(shell(c)).refused, /Leave it/, c);
const passes = (s, c) => assert.equal(s.tries(shell(c)).refused, '', c);

contract('a held folder is not written through a link, by a stash or by a patch in the shell', (host) => {
  const root = host.project();
  fs.symlinkSync('docs', path.join(root, 'papers'));
  put(root, 'api.md', 'x\n'); put(root, 'out/api.md', 'x\n');
  const s = host.session(root);
  s.says('Leave the docs alone until I say so.');
  hold(s, 'docs/api.md');
  for (const c of ['cp api.md docs/', 'cp api.md papers/', 'cp -r out/. docs/', 'git stash -- docs/api.md', APPLY('docs/api.md')]) stops(s, c);
  for (const c of ['cp README.md docs/', 'cp docs/api.md out/', 'cp -r docs/. out/', 'git stash -- README.md', APPLY('README.md')]) passes(s, c);
});

contract('a hold covers the same file in another worktree of the repo, and nothing else there', (host) => {
  const root = host.project(), beside = path.join(tmpdir(), 'beside'), inner = path.join(root, '.trees/inner');
  put(root, 'api.md', 'x\n');
  git(root, 'worktree', 'add', '-q', beside); git(root, 'worktree', 'add', '-q', inner);
  const s = host.session(root);
  s.says('Leave the docs alone until I say so.');
  hold(s, 'docs/**');
  for (const at of [beside, '.trees/inner']) {
    for (const c of [`cp api.md ${at}/docs/`, `cd ${at} && echo x > docs/api.md`, `echo x > ${at}/docs/api.md`]) stops(s, c);
    for (const c of [`cp api.md ${at}/`, `cp docs/api.md ${at}/server/`, `cat ${at}/docs/api.md`, `cd ${at} && npm test`, `cd ${at} && git stash`]) passes(s, c);
  }
  const page = 'docs/CONTRIBUTING.md', was = git(root, 'show', `HEAD:${page}`);
  put(inner, page, 'changed\n');
  stops(s, 'cd .trees/inner && git stash');
  // From a worktree inside the checkout, what git does stays there; the checkout around it is reached by its path.
  put(inner, page, was); put(root, page, 'changed\n');
  const t = host.session(inner, { data: s.data });
  t.says('go on');
  passes(t, 'git stash');
  passes(t, 'cp README.md ../../');
  stops(t, 'cp README.md ../../docs/');
});

contract('a worktree can be cleaned up or moved whole, whatever is on hold', (host) => {
  const root = host.project(), top = tmpdir(), beside = path.join(top, 'app-wt'), other = host.project();
  git(root, 'worktree', 'add', '-q', beside); git(root, 'worktree', 'add', '-q', path.join(root, '.trees/inner'));
  const s = host.session(root);
  s.says('Leave the docs alone until I say so.');
  hold(s, 'docs/**,**/*.md');
  for (const c of [`rm -rf ${beside}`, `rm -rf ${beside}/ && git worktree prune`, `mv ${beside} ${top}/app-old`, `cd ${top} && rm -rf app-wt`, 'rm -rf .trees/inner', 'mv .trees/inner .trees/old', `git worktree remove ${beside}`, `rsync -a --delete --exclude .git ./ ${beside}/`]) passes(s, c);
  for (const c of [`rm -rf ${beside}/docs`, `mv ${beside}/docs ${top}/`, `rm -rf ${beside} docs`, `mv ${beside} docs/`, `mv README.md ${beside}/`, `rm -rf ${root}`]) stops(s, c);
  const t = host.session(beside, { data: s.data });
  t.says('go on');
  passes(t, `cd .. && rm -rf ${beside}`);
  stops(t, `rm -rf ${root}`);
  // Another repo isn't a worktree of anything: its rules hold for the whole of it.
  const u = host.session(other, { data: s.data });
  u.says('Leave the docs alone until I say so.');
  hold(u, 'docs/**');
  stops(s, `rm -rf ${other}`);
});

contract('a block on a folder sees the same writes as a hold', (host) => {
  const root = host.project();
  fs.symlinkSync('docs', path.join(root, 'papers'));
  put(root, 'api.md', 'x\n');
  const s = host.session(root);
  s.says('The docs are generated: never write them by hand.');
  ok(s.sutarta('remember', '--kind', 'block', '--text', 'Leave it', '--who', 'Ana', '--why', 'none', '--paths', 'docs/**', '--start', 'strict'));
  for (const c of ['cp api.md papers/', 'tar xf x.tar -C docs', APPLY('docs/api.md')]) stops(s, c);
  for (const c of ['cp docs/api.md .', 'tar xf x.tar -C out', APPLY('README.md')]) passes(s, c);
});

contract('a hold in another repo sees what a line writes there from this one', (host) => {
  const root = host.project(), there = host.project(), data = tmpdir(), at = path.relative(root, there);
  const api = host.session(there, { data });
  api.says('Leave the docs alone until I say so.');
  hold(api, 'docs/api.md');
  put(root, 'made/api.md', 'x\n');
  const s = host.session(root, { data });
  s.says('go on');
  for (const c of [`cp -r made/. ${at}/docs/`, `cd ${at} && ${APPLY('docs/api.md')}`, `cd ${at} && cp ${root}/made/api.md docs`, `tar xf x.tar -C ${at} docs/api.md`]) stops(s, c);
  for (const c of [`cp README.md ${at}/docs/`, `cd ${at} && ${APPLY('README.md')}`, `cp ${at}/docs/api.md .`, `tar xf x.tar -C ${at}`]) passes(s, c);
});
