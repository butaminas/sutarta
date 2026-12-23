// Nothing from one person's machine is in the repo: no symlink that leaves it, no installed packages, no
// path of a real home folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO, tmpdir } from '../helpers.mjs';

// Made-up people, for paths in tests and examples.
const MADE_UP = new Set(['someone', 'ana']);
// /Users/<name>, /home/<name>, C:\Users\<name>, and -Users-<name>- as Claude Code names a project's folder.
const HOME = /(?<![\w.}])(?:\/Users\/|\/home\/|[A-Za-z]:\\{1,2}Users\\{1,2})(\w[\w.-]*)|(?<!\w)-(?:Users|home)-([A-Za-z0-9]+)-/g;

/** What is wrong with the files git tracks in this repo. @param {string} root @returns {string[]} */
function problems(root) {
  const found = [];
  for (const entry of execFileSync('git', ['ls-files', '-s', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean)) {
    const [, mode, file] = /^(\d+) \w+ \d\t([^]*)$/.exec(entry) || [], abs = path.join(root, file);
    if (/(?:^|\/)node_modules(?:\/|$)/.test(file)) found.push(`${file}: installed packages are not tracked`);
    if (mode === '160000' || !fs.lstatSync(abs, { throwIfNoEntry: false })) continue; // a submodule, or deleted and not committed yet
    const link = mode === '120000', text = link ? fs.readlinkSync(abs) : fs.readFileSync(abs, 'utf8');
    if (link && (path.isAbsolute(text) || path.relative(root, path.resolve(path.dirname(abs), text)).split(path.sep)[0] === '..')) found.push(`${file}: a symlink that points outside the repo`);
    for (const m of `${file}\n${text}`.matchAll(HOME)) {
      if (!MADE_UP.has(m[1] ?? m[2])) { found.push(`${file}: the path of a home folder (${m[0]}); in an example use a made-up name: ${[...MADE_UP].join(', ')}`); break; }
    }
  }
  return found;
}

test('no tracked file comes from one person\'s machine', () => {
  assert.deepEqual(problems(REPO), []);
});

test('the check finds each of them, and lets made-up names and links inside the repo be', () => {
  const root = tmpdir(), put = (f, text) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); };
  const home = (dir, name) => ['', dir, name, 'code'].join('/');
  execFileSync('git', ['init', '-q', root]);
  put('ok.md', `${home('Users', 'someone')} ${home('home', 'ana')} src/home/page.js "$D/home/.claude"`);
  put('docs/a.md', 'x'); fs.symlinkSync('../ok.md', path.join(root, 'docs/inside'));
  put('mac.md', `see ${home('Users', 'jdoe')}`); put('linux.md', `file://${home('home', 'jdoe')}`); put('windows.md', ['C:', 'Users', 'jdoe'].join('\\')); put('project.md', ['~/.claude/projects/', 'Users', 'jdoe', 'code'].join('-'));
  put('web/node_modules/x/index.js', '');
  fs.symlinkSync('../elsewhere', path.join(root, 'up')); fs.symlinkSync(home('Users', 'jdoe'), path.join(root, 'node_modules'));
  execFileSync('git', ['add', '-Af'], { cwd: root });
  assert.deepEqual(problems(root).map((p) => p.split(/[:;(]/).slice(0, 2).join(':')).sort(), [
    'linux.md: the path of a home folder ', 'mac.md: the path of a home folder ', 'node_modules: a symlink that points outside the repo', 'node_modules: installed packages are not tracked', 'node_modules: the path of a home folder ',
    'project.md: the path of a home folder ', 'up: a symlink that points outside the repo', 'web/node_modules/x/index.js: installed packages are not tracked', 'windows.md: the path of a home folder ',
  ]);
});
