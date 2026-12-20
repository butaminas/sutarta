// Secrets are also read from .env files that are links, and from the repo's other worktrees. What is
// already stored is never rewritten because of it, and no rule stops less than it did.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, write, git, denied } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { openStore } from '../../../core/store.js';
import { identify } from '../../../core/project.js';
import { envSecrets, storeSecrets, guardSecrets } from '../../../core/secrets.js';

const KEY = 'Zq8vN3kT1wYb6RmP4xHc9LdF';
const open = (root, data = tmpdir(), env = {}) => openStore(identify(root), { data, env, push: 'none', hostName: 'claude-code' });
const values = (list) => new Set(list.map((e) => e.value));
const worktree = (root) => { const at = path.join(tmpdir(), 'wt'); git(root, 'worktree', 'add', '-q', '-b', 'side', at); return fs.realpathSync(at); };
const link = (target, at) => fs.symlinkSync(target, at);
const outside = (text) => { const f = path.join(tmpdir(), 'the-env'); fs.writeFileSync(f, text); return f; };

test('a .env that is a link is read', () => {
  const root = project();
  link(outside(`API_TOKEN=${KEY}\n`), path.join(root, '.env'));
  const store = open(root);
  assert.ok(values(store.envValues).has(KEY));
  assert.ok(values(store.guardValues).has(KEY));
  assert.ok(!store.cleanText(`the value is ${KEY}`).includes(KEY));
});

test('the .env of another worktree is read, from the main checkout and from a worktree', () => {
  const root = project(), wt = worktree(root);
  write(wt, '.env', `API_TOKEN=${KEY}\n`);
  assert.ok(values(open(root).envValues).has(KEY), 'main checkout');
  fs.rmSync(path.join(wt, '.env'));
  write(root, '.env', 'DEPLOY_PASSWORD=hunter2\n');
  assert.ok(values(open(wt).guardValues).has('hunter2'), 'from the worktree');
});

test('a linked .env in a worktree, deep in it, is read too', () => {
  const root = project(), wt = worktree(root);
  fs.mkdirSync(path.join(wt, 'apps/api'), { recursive: true });
  link(outside(`API_TOKEN=${KEY}\n`), path.join(wt, 'apps/api/.env'));
  assert.ok(values(open(root).envValues).has(KEY));
});

test('links never take the place of a file that was read before', () => {
  const root = project();
  const target = outside('LINKED_TOKEN=LinkedValue12345678\n');
  for (let i = 0; i < 45; i++) link(target, path.join(root, `.env.a${String(i).padStart(2, '0')}`));
  for (let i = 0; i < 40; i++) write(root, `.env.z${String(i).padStart(2, '0')}`, `API_TOKEN=Zq8vN3kT1wYb6RmP4x${String(i).padStart(2, '0')}\n`);
  const got = values(envSecrets(root));
  for (let i = 0; i < 40; i++) assert.ok(got.has(`Zq8vN3kT1wYb6RmP4x${String(i).padStart(2, '0')}`), `file ${i}`);
  assert.ok(got.has('LinkedValue12345678'));
});

test('a broken link, a link to a folder and a deleted worktree are passed over', () => {
  const root = project(), wt = worktree(root);
  link(path.join(tmpdir(), 'nothing'), path.join(root, '.env'));
  link(tmpdir(), path.join(root, '.env.local'));
  fs.rmSync(wt, { recursive: true, force: true });
  assert.deepEqual(storeSecrets(root), []);
  assert.deepEqual(guardSecrets(root), []);
});

// --- what is already stored -----------------------------------------------------------------------

const rule = (store) => store.write({ kind: 'hold', paths: ['src/billing/**'], until: 'someone lifts it' }, 'Leave the billing screens to Marlowe');
const laterSecret = (root) => write(worktree(root), '.env', 'ADMIN_PASSWORD=Marlowe\n');

test('a rule that holds a value found later keeps its words, and can be ended', () => {
  const root = project(), data = tmpdir();
  const { meta } = rule(open(root, data));
  laterSecret(root);
  const store = open(root, data);
  assert.ok(values(store.envValues).has('Marlowe'));
  store.end(meta.id, { by: 'Dev One', why: 'done' });
  const file = fs.readFileSync(store.memoryFile(meta.id), 'utf8');
  assert.match(file, /Leave the billing screens to Marlowe/);
  assert.match(file, /status: "?ended/);
});

test('new words that hold it are still refused', () => {
  const root = project(), data = tmpdir();
  const { meta } = rule(open(root, data));
  laterSecret(root);
  assert.throws(() => open(root, data).end(meta.id, { by: 'Dev One', why: 'Marlowe said so' }), /secret/);
});

test('a shared rule that holds it can be ended and is not rewritten', () => {
  const root = project(), space = tmpdir(), data = tmpdir();
  const env = { SUTARTA_SHARED: space };
  write(space, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { app: { match: [`dir:${path.basename(root)}`] } } }));
  const s = session(root, data, env);
  s.prompt('Record it for everyone.');
  assert.equal(s.sutarta('shared', 'connect', '--name', 'app').status, 0);
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the billing screens to Marlowe', '--who', 'me', '--why', 'none', '--paths', 'src/billing/**', '--until', 'someone lifts it').status, 0);
  const dir = path.join(space, 'memories');
  const file = path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.md')));
  laterSecret(root);
  s.prompt('The billing hold is over, end it.');
  const r = s.sutarta('end', path.basename(file, '.md'), '--why', 'it is over');
  assert.equal(r.status, 0, r.stderr);
  assert.match(fs.readFileSync(file, 'utf8'), /Leave the billing screens to Marlowe/);
});

test('a shared rule keeps stopping a path that holds another worktree\'s value', () => {
  const root = project(), space = tmpdir(), data = tmpdir();
  const env = { SUTARTA_SHARED: space };
  const s = session(root, data, env);
  s.prompt('Record it for everyone.');
  assert.equal(s.sutarta('shared', 'connect', '--name', 'app').status, 0);
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the ledger alone', '--who', 'me', '--why', 'none', '--paths', 'src/marlowe/**', '--until', 'someone lifts it').status, 0);
  write(worktree(root), '.env', 'ADMIN_PASSWORD=marlowe-7\nAPI_SECRET=marlowe\n');
  const t = session(root, data, env);
  t.prompt('change the ledger');
  assert.ok(denied(t.pre('Write', { file_path: path.join(root, 'src/marlowe/a.js'), content: 'x\n' })));
});

test('move refuses a rule that holds a value now known to be secret, and leaves it', () => {
  const root = project(), space = tmpdir(), data = tmpdir();
  git(space, 'init', '-q', '--bare', '-b', 'main');
  const env = { SUTARTA_SHARED: `file://${space}` };
  const s = session(root, data, env);
  s.prompt('Share with the team space.');
  assert.equal(s.sutarta('shared', 'connect', '--name', 'app').status, 0);
  s.prompt('Keep this one just for me.');
  const made = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the billing screens to Marlowe', '--who', 'me', '--why', 'none', '--paths', 'src/billing/**', '--until', 'someone lifts it', '--audience', 'me');
  assert.equal(made.status, 0, made.stderr);
  const id = /Recorded hold (\S+)/.exec(made.stdout)[1];
  laterSecret(root);
  s.prompt('Share the billing hold.');
  const r = s.sutarta('move', id, '--to', 'shared');
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.match(r.stderr, /stays as it is/);
  assert.match(s.sutarta('list').stdout, new RegExp(id));
});
