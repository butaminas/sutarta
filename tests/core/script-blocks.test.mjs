// A block on a script of the project covers that file: every way to start it, no other file or tool of its name.
// The contract tests (tests/contract/blocks.test.mjs) run a few of these through each CLI; this is the whole table.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkBlock } from '../../core/enforce.js';
import { partsOf } from '../../core/route.js';
import { tmpdir } from '../helpers.mjs';

const FILES = ['scripts/wipe.sh', 'server/scripts/wipe.sh', 'server/wipe.sh', 'node_modules/.bin/wipe.sh', 'vendor/bin/wipe.sh'];
const PACKAGE = { scripts: { wipe: './scripts/wipe.sh', 'wipe:all': 'sh scripts/wipe.sh --all', other: './server/scripts/wipe.sh' } };

function project() {
  const root = fs.realpathSync(tmpdir());
  spawnSync('git', ['init', '-q', root]);
  for (const f of FILES) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), 'true\n'); }
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(PACKAGE));
  return root;
}
const stops = (root, run, command, cwd = root, parts = partsOf(command, cwd)) => {
  const b = { body: 'Never wipe', meta: { id: 'b', kind: 'block', state: 'active', start: 'strict', run: [].concat(run) } };
  return !!checkBlock(/** @type {any} */ ({ rules: { block: [b] }, root, cwd, command, parts, session: {}, turnKey: 't' }));
};

test('every way to start it is stopped, however the block was written', () => {
  const root = project();
  const ways = [
    './scripts/wipe.sh', 'scripts/wipe.sh', './scripts/../scripts/wipe.sh', `${root}/scripts/wipe.sh`, 'sh scripts/wipe.sh', 'sh ./scripts/wipe.sh', 'bash scripts/wipe.sh', 'bash -x scripts/wipe.sh --all',
    'bash -eo pipefail scripts/wipe.sh', '/bin/zsh scripts/wipe.sh', `dash ${root}/scripts/wipe.sh`, 'cd scripts && ./wipe.sh', 'cd scripts && sh wipe.sh', '(cd server && ls) && ./scripts/wipe.sh', 'cd server && sh ../scripts/wipe.sh',
    "bash -c './scripts/wipe.sh'", 'true; FORCE=1 ./scripts/wipe.sh', 'npm run wipe', 'pnpm wipe:all',
    '. scripts/wipe.sh', '. ./scripts/wipe.sh --all', 'source scripts/wipe.sh', 'cd scripts && . ./wipe.sh', "bash -c 'source scripts/wipe.sh'", 'set -e; source scripts/wipe.sh && ls',
  ];
  for (const run of ['./scripts/wipe.sh', 'scripts/wipe.sh', 'sh scripts/wipe.sh', 'bash scripts/wipe.sh', 'source scripts/wipe.sh', 'npm run wipe']) for (const c of ways) assert.equal(stops(root, run, c), true, `${run} | ${c}`);
  assert.equal(stops(root, 'scripts/wipe.sh', './wipe.sh', path.join(root, 'scripts')), true, 'from the folder the session is in');
  assert.equal(stops(root, 'scripts/wipe.sh', 'bash scripts/wipe.sh', root, undefined), true, 'without parts');
});

test('another file of that name, and a tool of that name, run', () => {
  const root = project(), other = project();
  fs.cpSync(other, path.join(root, '.claude/other'), { recursive: true }); // another repo, inside this one
  const others = [
    'server/scripts/wipe.sh', 'sh server/scripts/wipe.sh', 'cd server && ./scripts/wipe.sh', 'cd server && sh scripts/wipe.sh', './server/wipe.sh', 'cd server && ./wipe.sh', 'node_modules/.bin/wipe.sh', './vendor/bin/wipe.sh',
    `${other}/scripts/wipe.sh`, `sh ${other}/scripts/wipe.sh`, `./.claude/other/scripts/wipe.sh`, 'bash -n scripts/wipe.sh', 'sh -xn ./scripts/wipe.sh', 'bash -c "cat scripts/wipe.sh"', 'npm run other', 'cat scripts/wipe.sh', 'ls scripts', 'bash -n', 'sh', '. server/scripts/wipe.sh', 'cd server && source scripts/wipe.sh', 'source .env', '.',
  ];
  for (const run of ['./scripts/wipe.sh', 'sh scripts/wipe.sh']) for (const c of others) assert.equal(stops(root, run, c), false, `${run} | ${c}`);
  // Also with arguments, which used to make the bare name enough.
  for (const c of others.slice(0, 10)) assert.equal(stops(root, './scripts/wipe.sh --all', `${c} --all`), false, c);
  assert.equal(stops(root, './scripts/wipe.sh', './wipe.sh', path.join(root, 'server')), false);
});

test('arguments count, and a block on a program still covers it by its name', () => {
  const root = project();
  assert.equal(stops(root, './scripts/wipe.sh all', 'bash scripts/wipe.sh --now all'), true);
  assert.equal(stops(root, './scripts/wipe.sh all', 'bash scripts/wipe.sh one'), false);
  for (const c of ['rails db:drop', 'bin/rails db:drop', 'cd server && rails db:drop']) assert.equal(stops(root, 'rails db:drop', c), true, c);
  for (const c of ['rails db:drop', 'bin/rails db:drop']) assert.equal(stops(root, 'bin/rails db:drop', c), true, c);
  assert.equal(stops(root, 'node_modules/.bin/jest --all', './node_modules/.bin/jest --all'), true);
  assert.equal(stops(root, 'sh scripts/wipe.sh', 'docker compose exec app sh scripts/wipe.sh'), true, 'in a container');
});

// Only a path known to be another file goes free. A tool of the project, blocked with an argument, was stopped by its
// name before blocks looked at files: with something unknown in the path it still is.
test('with something unknown in the path, a file of that name is stopped', () => {
  const root = project();
  for (const [run, name] of [['bin/tool sub', 'bin/tool'], ['./scripts/wipe.sh', 'scripts/wipe.sh'], ['sh scripts/wipe.sh', 'scripts/wipe.sh']]) {
    const end = run.startsWith('bin') ? ' sub' : '';
    for (const c of [`"$CLAUDE_PROJECT_DIR"/${name}`, `$PWD/${name}`, `"$(git rev-parse --show-toplevel)/${name}"`, `$(git rev-parse --show-toplevel)/${name}`, `"\`pwd\`/${name}"`, `sh "$ROOT/${name}"`,
      `. "\${ROOT}/${name}"`, `cd "$ROOT" && ./${name}`, `cd "$ROOT/x" && ./${path.basename(name)}`, `./*/${path.basename(name)}`, `bash -eu "$ROOT"/${name}`]) assert.equal(stops(root, run, c + end), true, `${run} | ${c}${end}`);
    for (const c of ['"$TOOL"', '"$ROOT/bin/other"', 'sh "$ROOT/scripts/other.sh"', `cat "$ROOT/${name}"`, `bash -n "$ROOT/${name}"`, `bash -c 'cat "$ROOT/${name}"'`]) assert.equal(stops(root, run, c + end), false, `${run} | ${c}${end}`);
  }
  assert.equal(stops(root, 'bin/tool sub', '"$ROOT"/bin/tool other'), false, 'another argument');
});

test('the same file in a worktree, by a symlink, or in a checkout made in the same line is stopped', () => {
  const root = project(), out = path.join(fs.realpathSync(tmpdir()), 'wt');
  const git = (...a) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { cwd: root }).status, 0);
  git('add', '-A', '-f'); git('commit', '-qm', 'x');
  git('worktree', 'add', '-q', '.claude/worktrees/x'); git('worktree', 'add', '-q', out);
  fs.symlinkSync('scripts/wipe.sh', path.join(root, 'w'));
  for (const run of ['./scripts/wipe.sh all', 'sh scripts/wipe.sh']) {
    for (const c of ['.claude/worktrees/x/scripts/wipe.sh', 'sh ./.claude/worktrees/x/scripts/wipe.sh', 'cd .claude/worktrees/x && ./scripts/wipe.sh', `${out}/scripts/wipe.sh`, `cd ${out}/scripts && sh wipe.sh`, './w', 'bash w',
      'git worktree add .claude/worktrees/y && .claude/worktrees/y/scripts/wipe.sh']) assert.equal(stops(root, run, `${c} all`), true, `${run} | ${c}`);
    for (const c of ['.claude/worktrees/x/server/scripts/wipe.sh', `cd ${out}/server && ./scripts/wipe.sh`]) assert.equal(stops(root, run, `${c} all`), false, `${run} | ${c}`);
    assert.equal(stops(out, run, `${root}/scripts/wipe.sh all`), true, 'from a worktree, the main checkout');
  }
});
