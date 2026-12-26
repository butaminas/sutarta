// A note for another repo that names files: it comes up on them also when the session is opened in the folder the repos
// are in, and one whose files are in none of the repos says so when it is saved.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contract, edit, git, ok, put } from './drivers.mjs';
import { tmpdir } from '../helpers.mjs';

// backend and deploy side by side, and a folder both share their rules in.
function repos() {
  const base = fs.realpathSync(tmpdir()), work = path.join(base, 'work'), space = path.join(base, 'space');
  put(work, 'backend/src/config.js', 'x\n'); put(work, 'deploy/charts/backend/values.yaml', 'tag: 1.3.0\n');
  for (const r of ['backend', 'deploy']) { const d = path.join(work, r); git(d, 'init', '-q', '-b', 'main'); git(d, 'remote', 'add', 'origin', `https://example.invalid/acme/${r}.git`); }
  put(space, 'repos.json', JSON.stringify({ version: 1, name: 'shared', repos: Object.fromEntries(['backend', 'deploy', 'mobile'].map((r) => [r, { match: [`example.invalid/acme/${r}`] }])) }));
  return { work, env: { SUTARTA_SHARED: space } };
}
const note = (s, files, to = 'deploy') => s.sutarta('remember', '--kind', 'note', '--text', 'The backend needs CACHE_URL from now on', '--who', 'me', '--why', 'none', '--about', 'cache url', '--files', files, '--repos', to);

contract('a note for files of another repo comes up on them, opened there or in the folder the repos are in', (host) => {
  const { work, env } = repos();
  const s = host.session(path.join(work, 'backend'), { env });
  s.says('The backend needs CACHE_URL from now on.');
  assert.match(ok(note(s, 'charts/**/values*.yaml')).stdout, / This only saved it: if their message calls for a change too, make it now\.\n$/);
  for (const [root, file] of [[path.join(work, 'deploy'), 'charts/backend/values.yaml'], [work, 'deploy/charts/backend/values.yaml']]) {
    const there = host.session(root, { data: s.data, env });
    there.says('Set the tag to 1.4.0.');
    assert.match(there.tries(edit(file, '1.3.0', '1.4.0')).context, /CACHE_URL[^]*Make what you change here fit it too, and tell the person in one line what you did for it, or why nothing\./, root);
  }
});

contract('a rule for another repo is known there from the start of a session, a note only once its files are touched', (host) => {
  const text = 'Values carry a comment with their unit';
  for (const [args, atStart] of [[['remember', '--kind', 'task', '--task', 'new values'], true], [['place', '--kind', 'convention', '--where', 'all'], true], [['remember', '--kind', 'note', '--about', 'units', '--files', 'charts/**'], false]]) {
    const { work, env } = repos();
    const s = host.session(path.join(work, 'backend'), { env });
    s.says('From now on values in deploy carry a comment with their unit.');
    ok(s.sutarta(...args, '--text', text, '--who', 'me', '--why', 'none', '--repos', 'deploy'));
    const there = host.session(path.join(work, 'deploy'), { data: s.data, env });
    assert.equal(there.first.context.includes(text), atStart, args[2]);
    there.says('Set the tag to 1.4.0.');
    if (!atStart) assert.ok(!there.tries({ shell: 'cat charts/backend/values.yaml' }).context.includes(text), 'a shell command on the file');
    if (!atStart) assert.ok(there.tries(edit('charts/backend/values.yaml', '1.3.0', '1.4.0')).context.includes(text), args[2]);
    // Opened in the folder the repos are in: a task rule at the start, a convention with the first command there.
    const above = host.session(work, { data: s.data, env });
    assert.equal(above.first.context.includes(text), args[2] === 'task', args[2]);
    if (args[2] === 'convention') assert.ok(above.tries({ shell: 'cat deploy/charts/backend/values.yaml' }).context.includes(text));
  }
});

contract('a note whose files are in none of the repos it is for is asked about once, before it is saved', (host) => {
  const { work, env } = repos();
  const s = host.session(path.join(work, 'backend'), { env });
  s.says('The backend needs CACHE_URL from now on.');
  const first = note(s, 'deploy/**');
  assert.equal(first.status, 4);
  assert.match(first.stderr, /nothing was saved yet: no file in deploy matches --files 'deploy\/\*\*'.*root of the repo it is in/);
  assert.doesNotMatch(s.sutarta('list').stdout, /\d{8}-[0-9a-f]{8}/);
  ok(note(s, 'deploy/**')); // for something still to come
});

contract('…and nothing is asked when one of them is there, git ignores it, or a repo is not on this disk', (host) => {
  for (const [files, to] of [['deploy/**, charts/**', 'deploy'], ['**/.env*', 'deploy'], ['config/**', 'deploy,mobile'], ['src/**', 'backend,deploy'], ['config/**', 'all']]) {
    const { work, env } = repos();
    put(work, 'deploy/.gitignore', '.env*\n');
    const s = host.session(path.join(work, 'backend'), { env });
    s.says('The backend needs CACHE_URL from now on.');
    ok(note(s, files, to));
  }
});

contract("a note's --files count by git's own list: committed build folders, and what git ignores, there or not", (host) => {
  const { work, env } = repos(), at = path.join(work, 'deploy');
  for (const f of ['build/webpack.config.js', 'vendor/acme/lib.php', 'target/site/index.html']) put(at, f, 'x\n');
  git(at, 'add', '-A');
  put(at, '.gitignore', '.env\ndist\n/out/\ncoverage/\n');
  const s = host.session(path.join(work, 'backend'), { env });
  s.says('The backend needs CACHE_URL from now on.');
  for (const files of ['build/webpack.config.js', 'vendor/**', 'target/**', '**/vendor/**', '.env*', '**/.env*', '{dist,out}/**', 'dist', 'dist/', 'coverage/', 'coverage', './coverage/', 'coverage/**', 'web/coverage/', 'out/**/*.js', '**/dist/**']) assert.doesNotMatch(note(s, files).stderr, /no file in deploy/, files); // that it is about the same topic is another question
  for (const files of ['builds/**', '{src,lib}/**', 'deploy/vendor/**']) assert.match(note(s, files).stderr, /no file in deploy/, files);
});

contract('words given for --files are no path: asked about once, with what comes nearest, also for every repo of the space', (host) => {
  for (const to of [['--repos', 'deploy'], ['--repos', 'all'], []]) {
    const { work, env } = repos(), s = host.session(path.join(work, 'backend'), { env });
    s.says('The backend needs CACHE_URL from now on.');
    const save = () => s.sutarta('remember', '--kind', 'note', '--text', 'The backend needs CACHE_URL from now on', '--who', 'me', '--why', 'none', '--about', 'cache url', '--files', 'deploy values', ...to), first = save();
    assert.equal(first.status, 4, first.stdout);
    assert.match(first.stderr, /matches --files 'deploy values'.*--files takes paths.*'charts\/backend\/values\.yaml' \(deploy\).*or without --files/);
    ok(save());
  }
});

contract('a note without --repos says that it comes up in every repo of the space, and not that it is for this one only', (host) => {
  const { work, env } = repos(), s = host.session(path.join(work, 'backend'), { env });
  s.says('The backend needs CACHE_URL from now on.');
  const save = (kind, ...more) => ok(s.sutarta('remember', '--kind', kind, '--text', 'The backend needs CACHE_URL from now on', '--who', 'me', '--why', 'none', ...more)).stdout;
  const said = save('note', '--about', 'cache url');
  assert.match(said, /in every repo the shared space lists/);
  assert.doesNotMatch(said, /this repo only/);
  assert.match(save('task', '--task', 'deploys'), /Applies in: this repo only/);
});
