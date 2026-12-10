// A shared memory in a folder on this machine: no remote, no yes beyond being listed, and every
// memory of a listed repo kept in the folder, where every agent on this machine reads it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, denied, ctxOf, git } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { syncRoot } from '../../../core/transports/folder.js';

function at(origin) { const root = project(); git(root, 'remote', 'add', 'origin', origin); return root; }
const memories = (dir) => { const m = path.join(dir, 'memories'); return fs.existsSync(m) ? fs.readdirSync(m).map((f) => fs.readFileSync(path.join(m, f), 'utf8')) : []; };
const hold = (s, text, paths, ...more) => s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'me', '--why', 'none', '--until', 'the person says so', '--paths', paths, ...more);
const idOf = (stdout) => stdout.match(/\b(\d{8}-[0-9a-f]{6,8})\b/)[1];

test('folder: connect needs no yes and says nothing leaves; every memory of the repo is kept in the folder, for every agent', () => {
  const mem = path.join(tmpdir(), 'sutarta-memory');
  const env = { SUTARTA_SHARED: mem };
  const apiRoot = at('https://example.invalid/acme/api.git');
  const api = session(apiRoot, tmpdir(), env);
  assert.ok(!fs.existsSync(mem), 'a session start makes no folder');
  assert.doesNotMatch(ctxOf(api.first), /lists this project/);

  // Recorded before the repo is added: kept in this agent's own store.
  api.prompt('Leave the docs alone for now.');
  const early = hold(api, 'Leave docs alone', 'docs/**');
  assert.equal(early.status, 0, early.stderr);
  assert.equal(memories(mem).length, 0);

  const c = api.sutarta('team', 'connect');
  assert.equal(c.status, 0, c.stderr);
  assert.match(c.stdout, new RegExp(`uses the shared memory in ${mem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} as "api"`));
  assert.match(c.stdout, /stays on this machine/);
  assert.doesNotMatch(c.stdout, /Everyone with access/);
  assert.ok(fs.existsSync(path.join(mem, 'README')));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(mem, 'repos.json'), 'utf8')).repos.api.match, ['example.invalid/acme/api']);
  assert.match(api.sutarta('team', 'status').stdout, /this project: shared as "api"/);

  // Shared or "just for me", both go to the folder.
  api.prompt('Nobody changes the export code until Jonas sends the list.');
  const r = hold(api, 'Nobody changes the export code', 'server/api/**');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Kept in the shared memory in /);
  const mine = hold(api, 'Keep my commits to one file each', 'ui/**', '--audience', 'me');
  assert.equal(mine.status, 0, mine.stderr);
  assert.equal(memories(mem).length, 2);
  assert.ok(memories(mem).every((m) => /repo: "api"/.test(m)));

  // Moving the early one in; moving one "to me" has nothing to do.
  const m = api.sutarta('move', idOf(early.stdout), '--to', 'team');
  assert.equal(m.status, 0, m.stderr);
  assert.equal(memories(mem).length, 3);
  const back = api.sutarta('move', idOf(r.stdout), '--to', 'me');
  assert.equal(back.status, 0, back.stderr);
  assert.match(back.stdout, /already in the shared memory/);
  assert.equal(memories(mem).length, 3);

  // Another agent on this machine (its own data folder) has all three.
  const other = session(apiRoot, tmpdir(), env);
  other.prompt('Add a notes field to the export.');
  assert.ok(denied(other.pre('Edit', { file_path: path.join(apiRoot, 'server/api/checks.js'), old_string: 'a', new_string: 'b' })));
  assert.ok(denied(other.pre('Edit', { file_path: path.join(apiRoot, 'ui/a.js'), old_string: 'a', new_string: 'b' })), 'a "just for me" rule is the person\'s, in every agent');
  assert.ok(denied(other.pre('Edit', { file_path: path.join(apiRoot, 'docs/a.md'), old_string: 'a', new_string: 'b' })));

  // "Uninstall": the agent's data folder goes; the folder stays, and a new data folder reads it.
  fs.rmSync(api.data, { recursive: true, force: true });
  assert.equal(memories(mem).length, 3);
  const again = session(apiRoot, tmpdir(), env);
  again.prompt('Change the export.');
  assert.ok(denied(again.pre('Edit', { file_path: path.join(apiRoot, 'server/api/x.js'), old_string: 'a', new_string: 'b' })));
});

test('folder: a repo listed in repos.json by hand needs no connect; notes reach the other repos it lists', () => {
  const mem = path.join(tmpdir(), 'mem');
  fs.mkdirSync(mem);
  fs.writeFileSync(path.join(mem, 'repos.json'), JSON.stringify({ version: 1, repos: { api: { match: ['example.invalid/acme/api'] }, web: { match: ['example.invalid/acme/*'] } } }));
  const env = { SUTARTA_SHARED: mem };
  const api = session(at('https://example.invalid/acme/api.git'), tmpdir(), env);
  assert.match(ctxOf(api.first), /shared memory: what is recorded here is kept in/, 'listed: in use at once');
  api.prompt('Sessions now expire after 15 minutes. The UI should warn people before logout.');
  const n = api.sutarta('remember', '--kind', 'note', '--text', 'Sessions now expire after 15 minutes; the UI should warn before logout', '--who', 'me', '--why', 'none', '--about', 'login, logout, user session');
  assert.equal(n.status, 0, n.stderr);
  const web = session(at('https://example.invalid/acme/web.git'), tmpdir(), env);
  assert.match(ctxOf(web.prompt('Fix the login page.')) || '', /expire after 15 minutes/);
  const h = hold(web, 'Leave the header alone', 'ui/header/**');
  assert.equal(h.status, 0, h.stderr);
  assert.match(h.stdout, /Kept in the shared memory/);
  assert.equal(memories(mem).length, 2);
});

test('folder: status warns about a folder a sync tool copies, and one inside the project', () => {
  const home = '/home/ana';
  assert.equal(syncRoot(path.join(home, 'Dropbox', 'memory'), home), 'Dropbox');
  assert.equal(syncRoot(path.join(home, 'Library/Mobile Documents/com~apple~CloudDocs/m'), home), 'Library/Mobile Documents');
  assert.equal(syncRoot(path.join(home, 'Dropboxes'), home), null);
  assert.equal(syncRoot(path.join(home, 'sutarta-memory'), home), null);

  const root = at('https://example.invalid/acme/api.git');
  const s = session(root, tmpdir(), { SUTARTA_SHARED: path.join(root, '.memory') });
  assert.match(s.sutarta('team', 'status').stdout, /inside this project's repo/);
});
