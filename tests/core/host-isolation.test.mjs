import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { toolEnv } from '../adapters/claude-code/flow.mjs';
import { CORE, gitRepo, tmpdir } from '../helpers.mjs';
import { beforeTool, context } from '../../core/session.js';
import { createHost } from '../../adapters/claude-code/host.js';
import { identify } from '../../core/project.js';
import { Store, openStore, shortHash } from '../../core/store.js';
import { rooms, roomStore, findInRooms, siblings, endedGroups, linkKey } from '../../core/route.js';

// These cases are about shared rules as delivered with the setting shared_delivery on.
process.env.SUTARTA_SHARED_DELIVERY = 'on';

const hostName = 'claude-code';
const other = 'codex';
const hold = { kind: 'hold', paths: ['backend/**'], until: 'review', decided_by: ['me'] };

function fixture() {
  const root = tmpdir(), data = tmpdir(), dir = tmpdir();
  gitRepo(root)('remote', 'add', 'origin', 'https://example.invalid/acme/main.git');
  const project = identify(root);
  fs.writeFileSync(path.join(dir, 'repos.json'), JSON.stringify({ version: 1, name: 'shared', repos: { main: { match: ['example.invalid/acme/main'] } } }));
  const env = { SUTARTA_SHARED: dir, SUTARTA_PROJECT_ROOT: root, SUTARTA_DATA: data };
  const opts = { data, project, hostName };
  const store = new Store(opts);
  env.SUTARTA_TRANSCRIPT = path.join(data, 'turn.jsonl');
  fs.writeFileSync(env.SUTARTA_TRANSCRIPT, JSON.stringify({ type: 'user', sessionId: 's1', promptId: 'p1', message: { role: 'user', content: 'Remove the block.' } }) + '\n');
  store.setSession('s1', { started: Date.now(), transcriptPath: env.SUTARTA_TRANSCRIPT, turn: { p: shortHash('p1'), typed: true } });
  const room = roomStore(rooms(data, env)[0], { ...opts, hostName: other });
  const cli = (sid, ...args) => spawnSync(process.execPath, [path.join(CORE, 'entry.cjs'), 'cli', ...args], {
    cwd: root, encoding: 'utf8', env: { ...process.env, ...env, SUTARTA_SESSION: sid,
      ...sid && toolEnv({ session_id: sid, cwd: root, transcript_path: env.SUTARTA_TRANSCRIPT }, 'p1', args, env) },
  });
  return { data, env, opts, store, room, cli };
}

test('local IDs are invisible to other hosts, even for update, end and removal', () => {
  const { opts, store } = fixture();
  const owner = new Store({ ...opts, hostName: other });
  const { id } = owner.write({ ...hold, for: [other] }, 'private hold').meta;
  const shared = owner.write({ ...hold, for: [hostName, other] }, 'both').meta.id;
  assert.equal(store.read(id), null);
  assert.equal(store.hasOwn(id), false);
  assert.deepEqual(store.listOwn().map((m) => m.meta.id), [shared]);
  assert.equal(new Store({ ...opts, hostName: null }).read(id), null);
  assert.throws(() => store.update(id, { why: 'changed' }), /no memory/);
  assert.throws(() => store.end(id, {}), /no memory/);
  store.remove(id);
  assert.equal(owner.read(id).meta.status, 'active');
  assert.equal(owner.read(id).meta.why, undefined);
  store.end(shared, {});
  assert.equal(owner.read(shared).meta.status, 'ended');
});

test('a room lookup cannot reveal or lift a hidden block, even with permission to lift blocks', () => {
  const { data, env, opts, room, cli } = fixture();
  const { id } = room.write({ kind: 'block', repo: 'main', for: [other], run: ['npm run deploy'] }, 'private block').meta;
  const here = openStore(opts.project, { ...opts, env });
  assert.equal(here.read(id), null);
  assert.equal(findInRooms(data, env, id, hostName), null);
  assert.equal(findInRooms(data, env, id, other).m.body, 'private block');
  assert.throws(() => here.end(id, {}), /no memory/);
  for (const args of [['end', id, '--why', 'done'], ['move', id, '--to', 'me']]) {
    const r = cli('s1', ...args);
    assert.equal(r.status, 2, r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /private block/);
  }
  assert.match(cli(undefined, 'shared', 'show').stdout, /0 in force, 0 ended/);
  assert.equal(room.read(id).meta.status, 'active');
});

test('the shell guard cannot reveal a block for another host or approve a sessionless recording', () => {
  const { env, opts, store, room } = fixture();
  const host = { ...createHost({ env }), name: other };
  const ctx = context(host, { cwd: opts.project.root });
  const shell = (command) => beforeTool(ctx, { kind: 'shell', command });
  for (const target of [store, room]) {
    const { id } = target.write({ kind: 'block', repo: 'main', for: [hostName], run: ['npm run deploy'] }, 'private block').meta;
    assert.equal(ctx.store.read(id), null);
    const denial = shell(`sutarta end ${id} --why done`)?.deny;
    assert.match(denial, /current message/);
    assert.doesNotMatch(denial, /block|private/);
  }
  assert.ok(!shell('sutarta remember --kind hold')?.allow);
});

test('place --from cannot place or decline a hidden pending rule', () => {
  const { room, cli } = fixture();
  const { id } = room.write({ kind: 'convention', pending: ['main'], repo: 'backend', decided_by: ['me'], for: [other] }, 'Use the deploy script').meta;
  for (const args of [['--where', 'all'], ['--decline', 'no']]) {
    const r = cli('s1', 'place', '--from', id, ...args);
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /not a convention or decision kept for this repo/);
    assert.doesNotMatch(r.stdout + r.stderr, /Use the deploy script/);
  }
  assert.equal(room.read(id).meta.declined, undefined);
});

test('ending a split rule skips hidden siblings and ignores hidden ends at session start', () => {
  const { data, env, opts, room, cli } = fixture();
  const part = (link, scope) => room.write({ ...hold, repo: 'main', link, for: scope }, 'split hold').meta.id;
  const first = part('group-a'), visible = part('group-a'), hidden = part('group-a', [other]);
  const ended = part('group-b', [other]);
  room.end(ended, { why: 'private end' });
  assert.deepEqual(siblings(data, env, 'group-a', first, hostName).map(({ m }) => m.meta.id), [visible]);
  assert.equal(endedGroups(data, env, opts).has(linkKey(room.read(ended).meta)), false);
  assert.equal(endedGroups(data, env, { ...opts, hostName: other }).has(linkKey(room.read(ended).meta)), true);
  const r = cli('s1', 'end', first, '--why', 'done');
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, new RegExp(hidden));
  assert.equal(room.read(visible).meta.status, 'ended');
  assert.equal(room.read(hidden).meta.status, 'active');
});

test('ending a hold cannot lift a linked block without the person asking', () => {
  const { room, cli } = fixture();
  const { id } = room.write({ ...hold, repo: 'main', link: 'group-a' }, 'hold').meta;
  const block = room.write({ kind: 'block', repo: 'main', link: 'group-a', run: ['npm run deploy'] }, 'block').meta;
  const r = cli('s1', 'end', id, '--why', 'done');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(room.read(block.id).meta.status, 'active');
});

const remember = ['remember', '--kind', 'hold', '--text', 'Leave backend alone', '--who', 'me', '--until', 'review', '--paths', 'backend/**'];
test('changes require a started session, even for --why none and sharing aliases', () => {
  const { cli, store, room } = fixture();
  const { id } = store.write(hold, 'local hold').meta;
  for (const args of [
    [...remember, '--why', 'none'], ['place', '--kind', 'decision'], ['end', id, '--why', 'done'], ['move', id, '--to', 'shared'],
    ['team', 'connect'], ...['connect', 'accept', 'use', 'cover', 'about', 'remove'].map((sub) => ['shared', sub, 'shared']),
    ['stats', 'on'], ['stats', 'off'], ['hook', 'install'], ['hook', 'remove'],
  ]) {
    const r = cli(undefined, ...args);
    assert.equal(r.status, 4, args.join(' ') + r.stderr);
    assert.match(r.stderr, /session/);
  }
  for (const sid of ['', ' ', 'unknown']) assert.equal(cli(sid, 'end', id, '--why', 'done').status, 4);
  assert.equal(store.read(id).meta.status, 'active');
  assert.equal(room.listOwn().length, 0);
  for (const args of [
    ['list'], ['team'], ['shared', 'status'], ['shared', 'show'], ['status'], ['why', 'backend/index.js'],
    ['report'], ['stats'], ['stats', '--all'], ['check', '--staged'], ['hook', 'status'],
  ]) {
    const r = cli(undefined, ...args);
    assert.equal(r.status, 0, args.join(' ') + r.stderr);
  }
  assert.equal(cli('s1', 'end', id, '--why', 'done').status, 0);
});

test('a session alone cannot vouch for a reason, or turn a non-person message into a rule', () => {
  const { cli, store, room } = fixture();
  for (const args of [remember, ['place', '--kind', 'decision', '--text', 'Use the deploy script', '--who', 'me', '--where', 'all']]) {
    const r = cli('s1', ...args, '--why', 'pending review');
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /reason/);
  }
  store.setSession('s2', { started: Date.now(), turn: { typed: false } });
  assert.equal(cli('s2', ...remember, '--why', 'none').status, 4);
  assert.equal(room.listOwn().length, 0);
  const ok = cli('s1', ...remember, '--why', 'none');
  assert.equal(ok.status, 0, ok.stderr);
});
