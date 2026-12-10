// Which repo a file belongs to and what that repo is called, against real git in temp folders: the
// layout main/packages/{submodule-a,submodule-b,submodule-c} (submodules side by side), worktrees, links, URL
// spellings, forks, shallow clones and submodules that aren't initialised.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmpdir } from '../helpers.mjs';
import { chainOf, rootOf, repoChain, gitDirs, facts, identityOf, submodules, resolveSubmoduleUrl, reposUnder, nearMisses, realish, withoutUser } from '../../core/repos.js';
import { identify } from '../../core/project.js';

const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@x.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@x.invalid', GIT_CONFIG_NOSYSTEM: '1' };
const g = (cwd, ...a) => execFileSync('git', a, { cwd, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const ACME = 'https://example.invalid/acme/';

function repo(dir, files = { 'README.md': '# x\n' }) {
  fs.mkdirSync(dir, { recursive: true });
  g(dir, 'init', '-q', '-b', 'main');
  for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), t); }
  g(dir, 'add', '-A'); g(dir, 'commit', '-qm', 'init');
  return dir;
}

// Bare remotes for main, submodule-a, submodule-b, submodule-c, reached as https://example.invalid/acme/<name>.git
// through a url.insteadOf given only while cloning, so each checkout's origin stays the https URL.
function remotes() {
  const dir = tmpdir();
  const bare = (name, files) => { const w = repo(path.join(tmpdir(), name), files); g(dir, 'clone', '-q', '--bare', w, `${name}.git`); return `${dir}/${name}.git`; };
  for (const n of ['submodule-a', 'submodule-b', 'submodule-c']) bare(n, { 'src/index.js': `// ${n}\n` });
  // main: the three as submodules side by side, by URLs relative to main's own.
  const w = repo(path.join(tmpdir(), 'main'), { 'README.md': '# main\n' });
  g(w, 'remote', 'add', 'origin', `${ACME}main.git`);
  for (const n of ['submodule-a', 'submodule-b', 'submodule-c']) g(w, '-c', 'protocol.file.allow=always', '-c', `url.file://${dir}/.insteadOf=${ACME}`, 'submodule', 'add', '-q', `../${n}.git`, `packages/${n}`);
  g(w, 'commit', '-qm', 'submodules');
  g(dir, 'clone', '-q', '--bare', w, 'main.git');
  return dir;
}
const via = (dir) => ['-c', 'protocol.file.allow=always', '-c', `url.file://${dir}/.insteadOf=${ACME}`];
function checkout(dir, { only = null } = {}) {
  const at = path.join(tmpdir(), 'main');
  g(path.dirname(at), ...via(dir), 'clone', '-q', `${ACME}main.git`, 'main');
  g(at, ...via(dir), 'submodule', 'update', '-q', '--init', ...(only || []).map((n) => `packages/${n}`));
  return at;
}

test('identity: the layout main/packages/{submodule-a,submodule-b,submodule-c}, each submodule its own repo by its origin', () => {
  const r = remotes();
  const main = checkout(r);
  const a0 = path.join(main, 'packages/submodule-a');
  assert.deepEqual(chainOf(path.join(a0, 'src/index.js')), [a0, main]);
  assert.equal(facts(main).key, 'example.invalid/acme/main');
  assert.equal(facts(a0).key, 'example.invalid/acme/submodule-a');
  // A session in submodule-a reaches its siblings by ../submodule-b paths: the file is submodule-b's, inside main.
  assert.deepEqual(chainOf(path.join(a0, '../submodule-b/src/index.js')), [path.join(main, 'packages/submodule-b'), main]);
  // .gitmodules, one git call, relative URLs made whole from main's origin.
  assert.deepEqual(submodules(main).map((s) => [s.path, s.key, s.initialised]), [
    ['packages/submodule-a', 'example.invalid/acme/submodule-a', true],
    ['packages/submodule-b', 'example.invalid/acme/submodule-b', true],
    ['packages/submodule-c', 'example.invalid/acme/submodule-c', true],
  ]);
  // identify() for a session opened in the submodule: the same name.
  assert.equal(identify(a0).origin, 'example.invalid/acme/submodule-a');
});

test('identity: a submodule left empty (no access) belongs to main until it is initialised, mid-session', () => {
  const r = remotes();
  const main = checkout(r, { only: ['submodule-a', 'submodule-b'] });
  const b = path.join(main, 'packages/submodule-c');
  assert.ok(fs.existsSync(b) && fs.readdirSync(b).length === 0, 'an empty folder');
  assert.equal(rootOf(path.join(b, 'src/index.js')), main);
  assert.deepEqual(submodules(main).find((s) => s.path === 'packages/submodule-c'), { name: 'packages/submodule-c', path: 'packages/submodule-c', url: `${ACME}submodule-c.git`, key: 'example.invalid/acme/submodule-c', initialised: false });
  g(main, ...via(r), 'submodule', 'update', '-q', '--init', 'packages/submodule-c');
  assert.equal(rootOf(path.join(b, 'src/index.js')), b, 'never cached: the same path now belongs to submodule-c');
  assert.equal(facts(b).key, 'example.invalid/acme/submodule-c');
});

test('identity: a submodule two levels down has the whole chain', () => {
  const r = remotes();
  const lib = repo(path.join(tmpdir(), 'lib'));
  const a = path.join(checkout(r), 'packages/submodule-b');
  g(a, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'vendor/lib');
  const main = path.dirname(path.dirname(a));
  assert.deepEqual(chainOf(path.join(a, 'vendor/lib/README.md')), [path.join(a, 'vendor/lib'), a, main]);
  // Its origin is a folder on this machine: no remote, so its first commit names it.
  assert.match(facts(path.join(a, 'vendor/lib')).key, /^root:[0-9a-f]{12}$/);
});

test('identity: a worktree is the same repo; a symlink and a pnpm link belong to the repo they point into', () => {
  const r = remotes();
  const main = checkout(r);
  const a = path.join(main, 'packages/submodule-b');
  const wt = path.join(tmpdir(), 'wt');
  g(a, 'worktree', 'add', '-q', wt);
  assert.equal(rootOf(path.join(wt, 'src/index.js')), wt);
  assert.equal(gitDirs(wt).common, gitDirs(a).common);
  assert.equal(facts(wt).key, 'example.invalid/acme/submodule-b');
  // submodule-a/node_modules/@acme/submodule-b → ../../../submodule-b (pnpm's workspace link).
  const a0 = path.join(main, 'packages/submodule-a');
  fs.mkdirSync(path.join(a0, 'node_modules/@acme'), { recursive: true });
  fs.symlinkSync('../../../submodule-b', path.join(a0, 'node_modules/@acme/submodule-b'));
  assert.equal(rootOf(path.join(a0, 'node_modules/@acme/submodule-b/src/index.js')), a);
  assert.equal(rootOf(path.join(a0, 'node_modules/@acme/submodule-b/src/new-file.js')), a, 'also a file not written yet');
  const link = path.join(tmpdir(), 'link');
  fs.symlinkSync(main, link);
  assert.equal(realish(path.join(link, 'README.md')), path.join(main, 'README.md'));
  assert.equal(rootOf(path.join(link, 'packages/submodule-c/src/index.js')), path.join(main, 'packages/submodule-c'));
});

test('identity: ssh, https and ssh:// spellings are one repo; a host alias is another, said as a near miss', () => {
  const keys = ['git@github.com:acme/app.git', 'https://github.com/acme/app', 'ssh://git@github.com/acme/app.git'].map((u) => {
    const d = repo(path.join(tmpdir(), 'app')); g(d, 'remote', 'add', 'origin', u); return facts(d).key;
  });
  assert.deepEqual(new Set(keys), new Set(['github.com/acme/app']));
  const alias = repo(path.join(tmpdir(), 'app')); g(alias, 'remote', 'add', 'origin', 'git@github-work:acme/app.git');
  assert.equal(facts(alias).key, 'github-work/acme/app');
  const repos = { app: { match: ['github.com/acme/app'] }, web: { match: ['github.com/acme/web'] }, all: { match: ['github.com/acme/*'] } };
  assert.deepEqual(nearMisses(repos, facts(alias).key), [{ name: 'app', entry: 'github.com/acme/app' }]);
  assert.deepEqual(nearMisses(repos, 'github.com/acme/app'), [], 'a listed one is no miss');
  // url.insteadOf: get-url applies it, so a short spelling is read as the URL it stands for.
  const short = repo(path.join(tmpdir(), 'app'));
  g(short, 'config', 'url.git@github.com:.insteadOf', 'gh:');
  g(short, 'remote', 'add', 'origin', 'gh:acme/app.git');
  assert.equal(facts(short).key, 'github.com/acme/app');
});

test('identity: no remote, a fork, a shallow clone, a local origin', () => {
  const plain = repo(path.join(tmpdir(), 'plain'));
  assert.match(facts(plain).key, /^root:[0-9a-f]{12}$/);
  // A fork: the same history under another owner is another repo, never matched by its first commit.
  const up = repo(path.join(tmpdir(), 'up')); g(up, 'remote', 'add', 'origin', 'https://github.com/acme/app.git');
  const fork = path.join(tmpdir(), 'fork'); g(path.dirname(fork), 'clone', '-q', up, path.basename(fork));
  g(fork, 'remote', 'set-url', 'origin', 'https://github.com/someone/app.git');
  assert.equal(facts(fork).key, 'github.com/someone/app');
  assert.equal(facts(fork).rootCommit, null);
  assert.notEqual(facts(fork).key, facts(up).key);
  // A shallow clone from a folder: no usable origin and no trustworthy first commit, so no name.
  const bare = path.join(tmpdir(), 'b.git'); g(path.dirname(bare), 'clone', '-q', '--bare', plain, path.basename(bare));
  const shallow = path.join(tmpdir(), 'sh'); g(path.dirname(shallow), 'clone', '-q', '--depth', '1', `file://${bare}`, path.basename(shallow));
  const f = facts(shallow);
  assert.equal(f.shallow, true);
  assert.equal(f.origin, null);
  assert.equal(f.key, null);
  assert.equal(identify(shallow).shallow, true);
  // A full clone from a folder: the folder is no remote; the first commit names it.
  const full = path.join(tmpdir(), 'full'); g(path.dirname(full), 'clone', '-q', bare, path.basename(full));
  assert.equal(facts(full).key, facts(plain).key);
});

test('identity: cached per root, read again when the repo\'s git config changes', () => {
  const d = repo(path.join(tmpdir(), 'app')); g(d, 'remote', 'add', 'origin', 'https://github.com/acme/app.git');
  const data = tmpdir();
  assert.equal(identityOf(d, data).key, 'github.com/acme/app');
  assert.equal(fs.readdirSync(path.join(data, 'cache')).filter((f) => f.startsWith('root-')).length, 1);
  g(d, 'remote', 'set-url', 'origin', 'https://github.com/acme/renamed.git');
  const cfg = path.join(d, '.git/config'); const later = new Date(Date.now() + 5000); fs.utimesSync(cfg, later, later);
  assert.equal(identityOf(d, data).key, 'github.com/acme/renamed');
});

test('identity: relative submodule URLs, as git resolves them', () => {
  assert.equal(resolveSubmoduleUrl('../submodule-b.git', 'https://example.invalid/acme/main.git'), 'https://example.invalid/acme/submodule-b.git');
  assert.equal(resolveSubmoduleUrl('../../other/x.git', 'https://example.invalid/acme/main.git'), 'https://example.invalid/other/x.git');
  assert.equal(resolveSubmoduleUrl('../submodule-b.git', 'git@github.com:acme/main.git'), 'git@github.com:acme/submodule-b.git');
  assert.equal(resolveSubmoduleUrl('./sub.git', 'https://example.invalid/acme/main'), 'https://example.invalid/acme/main/sub.git');
  assert.equal(resolveSubmoduleUrl('https://x/y.git', null), 'https://x/y.git');
  assert.equal(resolveSubmoduleUrl('../a.git', null), null);
});

test('identity: a folder that is not a repo holds repos, found two levels down', () => {
  const ws = tmpdir();
  repo(path.join(ws, 'backend')); repo(path.join(ws, 'deploy/charts')); repo(path.join(ws, 'a/b/too-deep'));
  assert.deepEqual(reposUnder(ws).map((p) => path.relative(ws, p)), ['backend', 'deploy/charts']);
  assert.equal(rootOf(path.join(ws, 'notes.md')), null);
  assert.equal(identify(ws).git, false);
});

test('identity: an empty or broken .git is not a root; a worktree inside its own checkout is one repo in the chain', () => {
  const r = remotes();
  const main = checkout(r);
  const broken = path.join(main, 'packages/submodule-a/tmp-clone');
  fs.mkdirSync(path.join(broken, '.git'), { recursive: true });
  assert.equal(rootOf(path.join(broken, 'x.js')), path.join(main, 'packages/submodule-a'), 'an interrupted clone (empty .git) is not a root');
  const nofile = path.join(main, 'packages/submodule-a/half');
  fs.mkdirSync(nofile, { recursive: true }); fs.writeFileSync(path.join(nofile, '.git'), 'not a gitdir line\n');
  assert.equal(rootOf(path.join(nofile, 'x.js')), path.join(main, 'packages/submodule-a'), 'a .git file with no gitdir is not a root');
  const b = path.join(main, 'packages/submodule-b');
  g(b, 'worktree', 'add', '-q', 'wt', '-b', 'side');
  const chain = repoChain(path.join(b, 'wt/src/index.js'), tmpdir());
  assert.deepEqual(chain.map((f) => [f.root, f.key]), [[path.join(b, 'wt'), 'example.invalid/acme/submodule-b'], [main, 'example.invalid/acme/main']], 'the checkout around its own worktree is not counted twice; nearest wins');
});

test('identity: cached with an origin even in a shallow clone; credentials never kept; an initialised submodule is its own origin', () => {
  const r = remotes();
  const data = tmpdir();
  const shallow = path.join(tmpdir(), 'shallow');
  g(path.dirname(shallow), ...via(r), 'clone', '-q', '--depth', '1', `file://${r}/submodule-b.git`, 'shallow');
  g(shallow, 'remote', 'set-url', 'origin', 'https://ana:tok3n-x9@example.invalid/acme/submodule-b.git');
  const f = identityOf(shallow, data);
  assert.equal(f.key, 'example.invalid/acme/submodule-b');
  assert.equal(f.rawOrigin, 'https://example.invalid/acme/submodule-b.git', 'the user part is stripped');
  const cached = fs.readdirSync(path.join(data, 'cache')).filter((x) => x.startsWith('root-'));
  assert.equal(cached.length, 1, 'cached although shallow: the key comes from the origin');
  assert.doesNotMatch(fs.readFileSync(path.join(data, 'cache', cached[0]), 'utf8'), /tok3n|ana:/);
  assert.equal(withoutUser('git@example.invalid:acme/x.git'), 'git@example.invalid:acme/x.git', 'scp-style user is not a credential');

  const main = checkout(r);
  g(path.join(main, 'packages/submodule-b'), 'remote', 'set-url', 'origin', 'https://example.invalid/acme/submodule-b-moved.git');
  const subs = submodules(main, data);
  assert.equal(subs.find((x) => x.path === 'packages/submodule-b').key, 'example.invalid/acme/submodule-b-moved', 'what it really is, not what .gitmodules says');
  assert.ok(fs.readdirSync(path.join(data, 'cache')).some((x) => x.startsWith('modules-')), '.gitmodules cached');
  assert.equal(resolveSubmoduleUrl('../../../../x.git', 'https://example.invalid/acme/main.git'), null, 'more ../ than path parts never eats the host');
  assert.equal(resolveSubmoduleUrl('../../x.git', 'git@example.invalid:main.git'), null);
});

test('identity: entries an older version wrote (a folder, a first commit) are near misses, never matches', () => {
  const d = repo(path.join(tmpdir(), 'app'));
  const first = g(d, 'rev-list', '--max-parents=0', 'HEAD').slice(0, 12);
  g(d, 'remote', 'add', 'origin', 'https://example.invalid/acme/app.git');
  const key = facts(d).key;
  const repos = { app: { match: ['/Users/someone/src/app'] }, old: { match: [`root:${first}`] }, other: { match: ['~/src/web'] } };
  assert.deepEqual(nearMisses(repos, key, { rootCommit: first }), [{ name: 'app', entry: '/Users/someone/src/app' }, { name: 'old', entry: `root:${first}` }]);
  assert.deepEqual(nearMisses(repos, key), [{ name: 'app', entry: '/Users/someone/src/app' }], 'without the first commit known, only the folder');
});
