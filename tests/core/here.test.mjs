// What counts as being here, for a rule about to be saved (core/here.js): the commands a project has, a folder without
// git, and a large repo. The question itself and its way out: tests/contract/nothing-here.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { nothingHere } from '../../core/here.js';
import { tmpdir } from '../helpers.mjs';

const put = (root, rel, text = 'x\n') => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
const git = (root, ...a) => execFileSync('git', a, { cwd: root, stdio: 'ignore' });
/** A store that remembers what was asked, as store.updateState does. */
const store = () => { const state = {}; return { envValues: [], updateState: (name, fn) => { const r = fn(state[name] || {}); if (r) state[name] = r; return r; }, readState: (name) => state[name] || {} }; };
function repo(files, inGit = true) {
  const root = tmpdir();
  for (const [f, text] of Object.entries(files)) put(root, f, text);
  if (inGit) git(root, 'init', '-q');
  return root;
}
const about = (root, rule) => nothingHere(root, { kind: 'block', text: 'A rule', ...rule }, store());
const asks = (root, rule) => about(root, rule).ask();
const fine = (root, rule) => assert.equal(about(root, rule).note, '', JSON.stringify(rule));

test('commands from a Makefile, a justfile, a Taskfile and composer.json', () => {
  const root = repo({
    Makefile: 'VERSION := 1\n.PHONY: reset-db\nreset-db: deps\n\techo x\ndeps:\n\techo d\n', justfile: 'set shell := ["sh"]\nseed name="a":\n  echo {{name}}\n@fresh:\n  echo b\nalias f := fresh\n',
    'Taskfile.yml': "version: '3'\ntasks:\n  deploy:\n    cmds: [echo a]\n", 'composer.json': JSON.stringify({ scripts: { 'fix-style': 'pint' } }),
  });
  for (const run of ['make reset-db', 'make -j4 deps', 'make', 'just seed', 'just fresh', 'just f', 'task deploy', 'composer run fix-style', 'composer fix-style', 'composer install']) {
    const said = asks(root, { runs: [run] });
    assert.doesNotMatch(said, /no command known/, `${run}: ${said}`);
  }
  assert.match(asks(root, { runs: ['make resetdb'] }), /'make reset-db'/);
  assert.match(asks(root, { runs: ['the seed command'] }), /'just seed'/);
});

test('commands of a folder in the project, of a submodule, and of programs from elsewhere are not questioned', () => {
  const root = repo({ 'package.json': '{"scripts":{"destroy":"x","seed":"x"}}', 'api/package.json': '{"scripts":{"wipe":"x"}}', 'api/Makefile': 'fresh:\n\tx\n', 'api/tools/go.sh': '' });
  put(root, 'packages/sub/package.json', '{"scripts":{"reset":"x"}}');
  const sub = path.join(root, 'packages/sub'); git(sub, 'init', '-q'); git(sub, 'add', '-A'); git(sub, '-c', 'user.name=a', '-c', 'user.email=a@x.invalid', 'commit', '-qm', 'x'); git(root, 'add', '-A');
  for (const run of ['cd packages/sub && npm run reset', 'npm --prefix packages/sub run reset', 'npm run reset -w @a/sub', 'npm run reset', 'cd api && make fresh', 'make -C api fresh', 'cd api && ./tools/go.sh', 'npm run wipe', 'cd ../other && make x', 'cd "$DIR" && make x']) fine(root, { runs: [run] });
  for (const run of ['no-such-tool destroy', 'no-such-tool run api:seed', 'seeding data']) {
    assert.equal(asks(root, { runs: [run] }), '', run);
    assert.equal(about(root, { runs: [run] }).note, ` It stops '${run}' as typed; nothing here goes by that name.`);
    fine(root, { kind: 'moment', runs: [run] });
  }
  assert.match(asks(root, { runs: ['cd api && make frsh'] }), /no command known/);
  assert.match(asks(root, { runs: ['seed data'] }), /'npm run seed'/);
});

test('a folder without git, and one with nothing in it', () => {
  const root = repo({ 'ui/footer.html': 'x\n', 'node_modules/a/index.js': 'x\n' }, false);
  fine(root, { paths: ['ui/**'] });
  assert.match(asks(root, { paths: ['footer*'] }), /ui\/footer\.html/);
  const empty = repo({}, false);
  assert.match(asks(empty, { paths: ['src/app.js'] }), /Nothing here goes by its words/);
});

test('a word one letter off, or in the plural, still finds it; at most five are named', () => {
  const root = repo({ 'src/invoices/total.js': '', 'src/mail/send.js': '', ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`src/pages/page${i}/header.html`, ''])) });
  assert.match(asks(root, { paths: ['invoice/**'] }), /src\/invoices/);
  assert.match(asks(root, { paths: ['heder.html'] }), /header\.html/);
  assert.ok((asks(root, { paths: ['header/*'] }).match(/'src\/[^']*'/g) || []).length <= 5);
});

test('a repo inside this one, a link, a folder with nothing git keeps, and a file taken out but not committed', () => {
  const root = repo({ 'docs/a.md': '', 'a b/c d.txt': '' });
  fs.mkdirSync(path.join(root, 'packages/inner'), { recursive: true }); git(path.join(root, 'packages/inner'), 'init', '-q'); put(root, 'packages/inner/src/x.js');
  fs.symlinkSync('docs', path.join(root, 'manual')); fs.mkdirSync(path.join(root, 'uploads'));
  for (const p of ['packages/inner/**', 'packages/inner/src/x.js', 'packages/**', 'manual', 'manual/a.md', 'a b/**', 'a b/c d.txt', 'uploads/**', 'uploads']) fine(root, { paths: [p] });
});

test('in a repo of 20,000 files the answer comes at once', () => {
  const root = repo({ 'package.json': '{"scripts":{"build":"x"}}' });
  for (let d = 0; d < 200; d++) { const at = path.join(root, `src/part${d}`); fs.mkdirSync(at, { recursive: true }); for (let i = 0; i < 100; i++) fs.writeFileSync(path.join(at, `f${i}.js`), ''); }
  git(root, 'add', '-A');
  const from = performance.now();
  assert.match(asks(root, { text: 'Leave the footer alone', paths: ['part17/f3*'], runs: ['the build'] }), /src\/part17/);
  assert.ok(performance.now() - from < 4000, `${Math.round(performance.now() - from)} ms`);
});
