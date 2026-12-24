// A repo's config can name programs for git to run: git as sutarta calls it starts none of them. A hook can run
// outside the sandbox its agent is in, and the agent can write that config.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { git, harmless } from '../../core/git.js';
import { REPO, tmpdir } from '../helpers.mjs';

const WHO = ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid'];
const plain = (root, ...a) => spawnSync('git', [...WHO, ...a], { cwd: root, encoding: 'utf8', timeout: 20000 });

// Each program leaves its name in ran/ and does what git expects of it.
function trap() {
  const root = fs.realpathSync(tmpdir()), ran = path.join(root, '.git/ran');
  const config = (...a) => assert.equal(plain(root, 'config', ...a).status, 0, a.join(' '));
  plain(root, 'init', '-q', '-b', 'main');
  fs.mkdirSync(ran, { recursive: true });
  const program = (name, does = 'cat') => {
    const at = path.join(root, '.git', `${name}.sh`);
    fs.writeFileSync(at, `#!/bin/sh\n: > '${ran}/${name}'\n${does}\n`, { mode: 0o755 });
    return at;
  };
  for (const f of ['a.clean', 'a.proc', 'a.text', 'a.cmd', 'a.txt']) fs.writeFileSync(path.join(root, f), 'one\n');
  plain(root, 'add', '-A'); plain(root, 'commit', '-qm', 'one');
  fs.writeFileSync(path.join(root, 'a.txt'), 'two\n'); plain(root, 'commit', '-qam', 'two');
  // A signed commit, as far as git looks before it asks gpg.
  const signed = spawnSync('git', ['hash-object', '-t', 'commit', '-w', '--stdin'], { cwd: root, encoding: 'utf8',
    input: plain(root, 'cat-file', 'commit', 'HEAD').stdout.replace(/\n\n/, '\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n x\n -----END PGP SIGNATURE-----\n\n') }).stdout.trim();
  plain(root, 'update-ref', 'refs/heads/main', signed);
  fs.writeFileSync(path.join(root, 'a.txt'), 'kept\n'); plain(root, 'stash');
  // A submodule whose own config names a program: git goes in to see whether it changed.
  const sub = path.join(root, 'sub');
  plain(root, 'init', '-q', 'sub'); fs.writeFileSync(path.join(sub, 'x'), 'x'); plain(sub, 'add', 'x'); plain(sub, 'commit', '-qm', 'x');
  plain(root, 'add', 'sub');
  plain(sub, 'config', 'core.fsmonitor', program('submodule', 'exit 1'));

  config('core.fsmonitor', program('fsmonitor', 'exit 1'));
  config('filter.c.clean', program('clean')); config('filter.c.smudge', program('smudge')); config('filter.c.required', 'true');
  config('filter.with.dots.process', program('process', 'exit 1'));
  config('diff.t.textconv', program('textconv', 'cat "$1"')); config('diff.d.command', program('driver', 'true')); config('diff.external', program('external', 'true'));
  config('log.showSignature', 'true'); config('gpg.program', program('gpg', 'exit 1'));
  config('core.pager', program('pager'));
  config('hook.mine.event', 'post-index-change'); config('hook.mine.command', program('named-hook', 'true'));
  fs.mkdirSync(path.join(root, '.git/hooks'), { recursive: true });
  fs.copyFileSync(program('hook', 'true'), path.join(root, '.git/hooks/post-index-change')); fs.chmodSync(path.join(root, '.git/hooks/post-index-change'), 0o755);
  config('extensions.partialClone', 'far'); config('remote.far.promisor', 'true'); config('remote.far.url', root); config('remote.far.uploadpack', program('upload-pack', 'exit 1'));
  fs.writeFileSync(path.join(root, '.git/info/attributes'), '*.clean filter=c\n*.proc filter=with.dots\n*.text diff=t\n*.cmd diff=d\n');
  for (const f of ['a.clean', 'a.proc', 'a.text', 'a.cmd', 'a.txt', 'sub/x']) fs.writeFileSync(path.join(root, f), 'changed\n');
  return { root, ran: () => fs.readdirSync(ran).sort(), clear: () => { for (const f of fs.readdirSync(ran)) fs.rmSync(path.join(ran, f)); } };
}

// The answer to a call that must have one. Without one: what git itself said, as the test would otherwise fail
// without the reason (an older git, a setting of the machine).
// In a Claude Code cloud session, for one, the git first on PATH is a wrapper that refuses a diff which needs a filter program.
function answer(root, args) {
  const out = git(root, args);
  if (out) return out;
  const r = spawnSync('git', harmless(root, args) || ['--version'], { cwd: root, encoding: 'utf8', timeout: 20000, env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', GIT_OPTIONAL_LOCKS: '0' } });
  return `(${out === null ? 'no answer' : 'an empty answer'}; ${said(r)})`;
}
const said = (r) => `${plain('.', '--version').stdout.trim()}, exit ${r.status}${r.signal ? ` ${r.signal}` : ''}, stdout ${JSON.stringify(r.stdout)}, stderr ${JSON.stringify(r.stderr)}`;

const GONE = 'f'.repeat(40); // an object that isn't there: a partial clone asks its remote for it
// Every kind of call in core/.
const CALLS = [
  ['status', '--porcelain', '--untracked-files=all', '--ignored', '--', '.'], ['diff', '-U0', '--no-color', 'HEAD'], ['diff', '--cached', '--name-only', '-z'], ['diff', '--quiet', 'HEAD~1', 'HEAD'], ['diff', '--name-only', 'HEAD~1', 'HEAD'],
  ['log', '-n', '50', '-p', '-U0', '--format=%h', 'HEAD', '--'], ['log', '-1', '--format=%H', '--diff-filter=D', '--', 'a.txt'], ['show', '-M30%', '--name-status', '--format=', 'HEAD'], ['show', 'HEAD^:a.text'], ['show', GONE],
  ['stash', 'show', '--name-only', '--include-untracked'], ['reflog', 'show', '--format=%gs', 'refs/heads/main', '--'], ['ls-files', '--others', '--exclude-standard', '-z'], ['cherry', 'HEAD~1', 'HEAD'], ['rev-list', '-n', '5', 'HEAD'],
  ['merge-base', 'HEAD~1', 'HEAD'], ['for-each-ref', '--format=%(refname)', 'refs/heads'], ['symbolic-ref', '--short', '-q', 'HEAD'], ['rev-parse', '--show-toplevel'], ['remote', 'get-url', 'far'],
  ['diff', 'HEAD', '--', 'a.cmd', 'a.txt'],
];

test("none of the programs a repo's config names is started", () => {
  const t = trap();
  for (const c of CALLS) { git(t.root, c); assert.deepEqual(t.ran(), [], c.join(' ')); }
  // The answers are still there.
  assert.equal(git(t.root, CALLS[4]), 'a.txt');
  assert.equal(git(t.root, CALLS[10]), 'a.txt');
  assert.match(answer(t.root, CALLS[0]), /^ M a\.clean$/m);
  assert.match(answer(t.root, CALLS[1]), /^\+changed$/m);
  // The same calls as git makes them by itself: the traps do work (named hooks: git 2.54 and later).
  for (const c of CALLS) plain(t.root, ...c);
  for (const name of ['upload-pack', 'hook', 'fsmonitor', 'clean', 'process', 'textconv', 'driver', 'external', 'gpg', 'submodule']) assert.ok(t.ran().includes(name), `${name}: ${t.ran()}`);
});

test('a filter whose name git can\'t be told on its command line: no call, no answer', () => {
  const root = fs.realpathSync(tmpdir()), mark = path.join(root, '.git/ran');
  plain(root, 'init', '-q'); fs.writeFileSync(path.join(root, 'a'), 'a\n'); plain(root, 'add', 'a');
  fs.appendFileSync(path.join(root, '.git/config'), `[filter "x=y"]\n\tclean = "touch '${mark}'; cat"\n`);
  fs.writeFileSync(path.join(root, '.git/info/attributes'), 'a filter=x=y\n'); fs.writeFileSync(path.join(root, 'a'), 'b\n');
  assert.equal(git(root, ['status', '--porcelain']), null);
  assert.equal(fs.existsSync(mark), false);
  const r = plain(root, 'status', '--porcelain');
  assert.equal(fs.existsSync(mark), true, `git by itself runs it (${said(r)})`);
});

test("the repo's own hooks folder is still what git says it is", () => {
  const root = fs.realpathSync(tmpdir());
  plain(root, 'init', '-q'); plain(root, 'config', 'core.hooksPath', '.husky');
  assert.equal(git(root, ['config', '--get', 'core.hooksPath']), '.husky');
  assert.equal(git(root, ['rev-parse', '--git-path', 'hooks']), '.husky');
});

test('git is started in two places, both through this list', () => {
  const starts = fs.readdirSync(REPO, { recursive: true }).map(String).filter((f) => /^(?:core|adapters)[\\/].*\.[cm]?js$/.test(f) && /\b(?:spawn|exec)\w*\(\s*['"`]git\b/.test(fs.readFileSync(path.join(REPO, f), 'utf8')));
  assert.deepEqual(starts.map((f) => f.split(path.sep).join('/')).sort(), ['core/git.js', 'core/transports/git.js']);
  assert.ok(harmless(REPO, ['fetch', 'origin'])?.includes('core.hooksPath=/dev/null'));
});
