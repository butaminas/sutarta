// One id held in two places, for every operation that names a rule by its id. Whatever the pair and
// the kind: the command acts on the one selected place and file, or asks which, and never touches the
// other. The cases are generated (every pair × every kind × every operation, with and without --in),
// run by this checkout alone, and checked against that expectation: 0.3.0 gets many of them wrong.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { World } from './differential.mjs';
import { REPO } from '../helpers.mjs';
import { openStore, markRoomAccepted, readMemory } from '../../core/store.js';
import { identify } from '../../core/project.js';
import { rooms } from '../../core/route.js';
import { pendingFor } from '../../core/pending.js';
import { createHost } from '../../adapters/claude-code/host.js';
import { main } from '../../adapters/cli.js';

// me: this machine's own store. team: the shared space listing the repo best (git, the person said
// yes). second: another shared folder. mine: a folder holding a rule with `audience: me`. open: a git
// space the person hasn't said yes to here.
export const PLACES = ['me', 'team', 'second', 'mine', 'open'];
export const KINDS = ['hold', 'task', 'moment', 'block', 'note', 'convention', 'decision'];
export const PAIRS = PLACES.flatMap((a, i) => PLACES.slice(i + 1).map((b) => [a, b]));
const ID = '20261201-c0c0c0c0';
const KEY = 'example.invalid/acme/shop';
const CONVENTIONS = new Set(['convention', 'decision']);
const OPS = {
  'move --to me': ['move', ID, '--to', 'me'],
  'move --to shared': ['move', ID, '--to', 'shared'],
  'move --to a space': ['move', ID, '--to', 'second'],
  end: ['end', ID, '--why', 'it is over'],
  'place --from': ['place', '--from', ID, '--where', 'all'],
  decline: ['place', '--from', ID, '--decline', 'not wanted here'],
};
const KIND = {
  hold: { paths: ['src/**'], until: 'someone lifts it' },
  task: { task: 'cut a release' },
  moment: { before: 'git commit', run: 'npm test' },
  block: { run: ['npm run reset'], paths: [], state: 'active', breaches: 1 },
  note: { about: 'login' },
  convention: {},
  decision: {},
};

export function cases() {
  const out = [];
  for (const on of [false, true]) for (const pair of PAIRS) for (const kind of KINDS) for (const op of Object.keys(OPS)) {
    // Naming a space as the destination is refused whatever the rule is: one kind is enough.
    if (op === 'move --to a space' && kind !== 'hold') continue;
    for (const within of [null, ...pair]) out.push({ on, pair, kind, op, within, name: `${on ? 'delivery on, ' : ''}${kind} in ${pair.join(' and ')}: ${op}${within ? ` --in ${within}` : ''}` });
  }
  return out;
}

const uuid = () => crypto.randomUUID();
const envFor = (world, on) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|SUTARTA_|NODE_TEST)/.test(k)));
  return { ...env, GIT_CONFIG_GLOBAL: world.gitconfig(), GIT_AUTHOR_NAME: 'Dev One', GIT_AUTHOR_EMAIL: 'd@x.invalid', GIT_COMMITTER_NAME: 'Dev One', GIT_COMMITTER_EMAIL: 'd@x.invalid', CLAUDE_PLUGIN_DATA: world.data, SUTARTA_DATA: world.data, SUTARTA_PROJECT_ROOT: world.repoDir('shop'), SUTARTA_SHARED: world.shared.join(' '), SUTARTA_SHARED_DELIVERY: on ? 'on' : '', SUTARTA_STOP_NUDGE: 'off' };
};
const spawned = (file, args, { input = null, ...opts }) => new Promise((resolve, reject) => {
  const child = spawn(file, args, opts);
  let stdout = '', stderr = '';
  child.stdout.on('data', (d) => { stdout += d; });
  child.stderr.on('data', (d) => { stderr += d; });
  child.on('error', reject);
  child.on('close', (status) => resolve({ status, stdout, stderr }));
  child.stdin.end(input || '');
});
const hook = async (world, on, event, input) => {
  const r = await spawned('sh', [path.join(REPO, 'adapters/claude-code/run.sh'), event], { input: JSON.stringify(input), cwd: world.repoDir('shop'), env: { ...envFor(world, on), CLAUDE_PROJECT_DIR: world.repoDir('shop'), CLAUDE_ENV_FILE: world.path('tmp', 'env') } });
  if (r.status !== 0) throw new Error(`${event} failed (${r.status}): ${r.stderr}`);
  return r.stdout ? JSON.parse(r.stdout) : null;
};

// One world for many cases: the repo and the four shared spaces, with no rule in them yet.
async function makeWorld() {
  const world = new World();
  world.repo('shop');
  world.gitSpace('team', ['shop'], []);
  world.space('second', ['shop'], 'second', () => 'example.invalid/acme/*');
  world.space('mine', ['shop'], 'mine', () => 'example.invalid/acme/*');
  world.gitSpace('open', ['shop'], [], () => 'example.invalid/acme/*');
  const sid = uuid();
  await hook(world, false, 'SessionStart', { session_id: sid, cwd: world.repoDir('shop'), transcript_path: world.path('tmp', `${sid}.jsonl`), source: 'startup' });
  // Nothing leaves in the background while cases are put back.
  fs.appendFileSync(world.gitconfig(), '[url "file:///nowhere/"]\n\tpushInsteadOf = https://example.invalid/spaces/\n');
  const found = new Map(rooms(world.data, envFor(world, false)).map((r) => [r.name, r]));
  markRoomAccepted(world.data, found.get('team').id);
  const own = world.path(world.ownStore());
  const dirs = { me: path.join(own, 'memories') };
  for (const n of PLACES.slice(1)) dirs[n] = path.join(found.get(n).dir, 'memories');
  return { world, own, dirs, ids: Object.fromEntries(PLACES.slice(1).map((n) => [n, found.get(n).id])), instructions: fs.readFileSync(path.join(world.repoDir('shop'), 'CLAUDE.md'), 'utf8') };
}

function reset(w, c) {
  for (const d of [...Object.values(w.dirs), path.join(w.own, 'state'), path.join(w.own, 'cache'), path.join(w.own, 'sessions')]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5 });
  for (const d of Object.values(w.dirs)) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(w.world.repoDir('shop'), 'CLAUDE.md'), w.instructions);
  for (const at of c.pair) {
    const scope = at === 'me' ? { audience: 'me' } : {
      audience: at === 'mine' ? 'me' : 'team', repo: at === 'team' ? 'shop' : KEY,
      ...(CONVENTIONS.has(c.kind) ? { pending: ['*'] } : { repos: ['*'] }),
    };
    w.world.memory(path.relative(w.world.dir, path.dirname(w.dirs[at])), ID, { kind: c.kind, ...KIND[c.kind], ...scope, why: 'so' }, `Rule kept in ${at}`);
  }
}

// The command as the person runs it at a terminal (no session, both ends a terminal), in this process:
// a process of its own for each of the thousands of cases would take minutes.
async function atTerminal(args, root, env) {
  const had = { env: { ...process.env }, out: process.stdout.write, err: process.stderr.write };
  let stdout = '', stderr = '';
  for (const k of Object.keys(process.env)) if (!(k in env)) delete process.env[k];
  Object.assign(process.env, env);
  process.chdir(root);
  process.stdin.isTTY = true; process.stdout.isTTY = true;
  process.stdout.write = (t) => { stdout += t; return true; };
  process.stderr.write = (t) => { stderr += t; return true; };
  try { return { status: await main(args, process.env), stdout, stderr }; } finally {
    process.stdout.write = had.out; process.stderr.write = had.err;
    for (const k of Object.keys(process.env)) if (!(k in had.env)) delete process.env[k];
    Object.assign(process.env, had.env);
  }
}

// What there is now: every rule file, what each of the two reads as here, and which are still to be placed.
function look(w, c) {
  const files = new Map();
  for (const [at, dir] of Object.entries(w.dirs)) {
    for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (f.endsWith('.md')) files.set(`${at}/${f}`, fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  const env = envFor(w.world, c.on);
  const root = w.world.repoDir('shop');
  w.project ||= identify(root);
  const store = openStore(w.project, { data: w.world.data, env, push: 'none', hostName: 'claude-code' });
  const state = {};
  for (const at of c.pair) {
    if (at === 'me') { const m = readMemory(store.memDir, ID, 'claude-code'); state[at] = m ? m.meta.status : 'gone'; continue; }
    const room = store.rooms.find((r) => r.id === w.ids[at]);
    const m = room.store.read(ID);
    state[at] = m ? store.fromRoom(room, m, { scoped: false })?.meta.status || 'hidden' : 'gone';
  }
  const pending = new Set(pendingFor(store, root, createHost({ env })).map((p) => PLACES.find((n) => w.ids[n] === p.room.id)));
  return { files, state, pending };
}

async function command(w, c) {
  const args = [...OPS[c.op], ...(c.within ? ['--in', c.within] : [])];
  const root = w.world.repoDir('shop');
  // The edit `place --from` prints has to land for the rule to count as placed: a whole turn then.
  const selects = c.within ? c.within !== 'me' : c.pair.includes('me');
  if (c.op !== 'place --from' || !CONVENTIONS.has(c.kind) || !selects) {
    return atTerminal(args, root, envFor(w.world, c.on));
  }
  const sid = uuid(), pid = uuid(), transcript = w.world.path('tmp', `${sid}.jsonl`);
  const base = { session_id: sid, cwd: root, transcript_path: transcript, prompt_id: pid };
  await hook(w.world, c.on, 'SessionStart', { ...base, source: 'startup' });
  fs.writeFileSync(transcript, JSON.stringify({ type: 'user', sessionId: sid, promptId: pid, message: { role: 'user', content: 'put that rule in' } }) + '\n');
  await hook(w.world, c.on, 'UserPromptSubmit', { ...base, prompt: 'put that rule in' });
  const quoted = ['sutarta', args[0], ...args.slice(1).map((a) => `'${a}'`)].join(' ');
  const before = await hook(w.world, c.on, 'PreToolUse', { ...base, tool_use_id: uuid(), tool_name: 'Bash', tool_input: { command: quoted } });
  const grant = /^SUTARTA_TOKEN=(\S+) /.exec(before?.hookSpecificOutput?.updatedInput?.command)?.[1] || '';
  const env = { ...envFor(w.world, c.on), SUTARTA_SESSION: sid, SUTARTA_TRANSCRIPT: transcript, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: sid };
  env.SUTARTA_TOKEN = grant;
  const r = await spawned(path.join(REPO, 'scripts/sutarta'), args, { cwd: root, env });
  const line = r.stdout.split('\n').map((l) => l.trim()).find((l) => /^- Rule kept in /.test(l));
  if (r.status === 0 && line) {
    const file = path.join(root, 'CLAUDE.md');
    fs.appendFileSync(file, `\n${line}\n`);
    await hook(w.world, c.on, 'PostToolUse', { ...base, tool_name: 'Edit', tool_input: { file_path: file, old_string: '# shop\n', new_string: `# shop\n\n${line}\n` }, tool_response: {} });
  }
  return r;
}

/** What is wrong with one case's result, as sentences ([] when it is as it should be). */
function judge(c, was, now, r) {
  const wrong = [];
  const conventional = CONVENTIONS.has(c.kind);
  // Which of the two the command can act on at all, then which one it was asked to.
  const can = (at) => (c.op === 'move --to a space' ? false : c.op === 'place --from' || c.op === 'decline' ? conventional && at !== 'me' : true);
  const fit = c.pair.filter(can);
  const target = c.within ? (can(c.within) ? c.within : null) : fit.length === 1 ? fit[0] : null;
  const changed = [...new Set([...was.files.keys(), ...now.files.keys()])].filter((k) => was.files.get(k) !== now.files.get(k));
  const created = changed.filter((k) => !was.files.has(k));
  const stateChanged = c.pair.filter((at) => was.state[at] !== now.state[at]);
  const placedNow = [...was.pending].filter((at) => !now.pending.has(at));
  const nothing = () => {
    if (changed.length) wrong.push(`nothing was to change; files changed: ${changed.join(', ')}`);
    if (stateChanged.length) wrong.push(`nothing was to change; now reads differently: ${stateChanged.join(', ')}`);
    if (placedNow.length) wrong.push(`nothing was to change; no longer to be placed: ${placedNow.join(', ')}`);
  };
  if (!target) {
    nothing();
    if (!c.within && fit.length > 1 && !(r.status !== 0 && r.stderr.includes('--in '))) wrong.push('it was ambiguous: it had to ask which, naming --in');
    else if (r.status === 0 && c.op !== 'move --to a space') wrong.push('there was nothing to act on, and it said it did');
    return wrong;
  }
  const other = c.pair.find((at) => at !== target);
  const theirs = `${other}/${ID}.md`, file = `${target}/${ID}.md`;
  if (now.files.get(theirs) !== was.files.get(theirs)) wrong.push(`the other rule's file changed: ${theirs}`);
  if (now.state[other] !== was.state[other]) wrong.push(`the other rule now reads ${now.state[other]} (was ${was.state[other]})`);
  if (placedNow.includes(other)) wrong.push(`the other rule is no longer to be placed: ${other}`);
  const extra = changed.filter((k) => k !== file && k !== theirs && !created.includes(k));
  if (extra.length) wrong.push(`other files changed: ${extra.join(', ')}`);
  const ok = () => { if (r.status !== 0) wrong.push(`exit ${r.status}: ${r.stderr.trim()}`); };
  const untouched = () => { if (changed.length || stateChanged.length) wrong.push(`there was nothing to do; changed: ${[...changed, ...stateChanged].join(', ')}`); };
  if (c.op === 'end') {
    ok();
    if (now.state[target] !== 'ended') wrong.push(`the selected rule still reads ${now.state[target]}`);
    if (created.length) wrong.push(`new files: ${created.join(', ')}`);
  } else if (c.op === 'move --to me') {
    ok();
    if (target === 'me' || target === 'mine') untouched();
    else {
      if (now.state[target] !== 'ended') wrong.push(`the selected rule still reads ${now.state[target]}`);
      if (created.length !== 1 || !created[0].startsWith('me/') || !now.files.get(created[0]).includes(`Rule kept in ${target}`)) wrong.push(`a personal copy of the selected rule was to be made; new files: ${created.join(', ') || 'none'}`);
    }
  } else if (c.op === 'move --to shared') {
    if (target === 'me' || target === 'mine') {
      // Copied into the project's space; a file of this store is taken out, one of another space stays.
      if (c.pair.includes('team')) { if (r.status === 0) wrong.push('the shared space holds another rule under this id: it had to refuse'); untouched(); }
      else {
        ok();
        if (created.join() !== `team/${ID}.md` || !now.files.get(`team/${ID}.md`)?.includes(`Rule kept in ${target}`)) wrong.push(`the personal rule was to be in the team space; changed: ${changed.join(', ')}`);
        if (target === 'me' ? now.files.has(file) : now.files.get(file) !== was.files.get(file)) wrong.push(target === 'me' ? 'the moved file was to go' : 'the file in the other space was to stay as it is');
      }
    } else { ok(); untouched(); }
  } else if (c.op === 'decline' && target === 'open') {
    if (r.status === 0) wrong.push('the person has not said yes to that space: it had to refuse');
    untouched();
    if (placedNow.length) wrong.push(`no longer to be placed: ${placedNow.join(', ')}`);
  } else {
    ok();
    if (now.pending.has(target)) wrong.push('the selected rule is still to be placed');
    if (created.length) wrong.push(`new files: ${created.join(', ')}`);
  }
  return wrong;
}

// A worker: one world, one case at a time, asked over the channel.
async function serve() {
  const w = await makeWorld();
  process.on('disconnect', () => { process.chdir(os.tmpdir()); w.world.remove(); });
  process.on('message', async (c) => {
    let wrong;
    try {
      reset(w, c);
      const was = look(w, c);
      const r = await command(w, c);
      wrong = judge(c, was, look(w, c), r);
      if (wrong.length) wrong.push(`said: ${(r.stdout + r.stderr).trim().slice(0, 300)}`);
    } catch (e) { wrong = [String(e.stack || e)]; }
    process.send({ name: c.name, wrong });
  });
  process.send({ ready: true });
}
if (process.argv[2] === 'serve-collisions' && process.send) await serve();

/** Every case, several worlds at once. → [{ name, wrong: string[] }] */
export async function runCollisions(list = cases()) {
  const results = new Array(list.length);
  let next = 0;
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^NODE_TEST/.test(k)));
  const worker = () => new Promise((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url), ['serve-collisions'], { env, execArgv: [] });
    let at = -1;
    child.on('message', (m) => {
      if (!m.ready) results[at] = m;
      if (next < list.length) { at = next++; child.send(list[at]); } else child.disconnect();
    });
    child.on('error', reject);
    child.on('exit', (code) => (code ? reject(new Error(`a collision worker stopped (${code})`)) : resolve()));
  });
  await Promise.all(Array.from({ length: Math.min(8, os.availableParallelism()) }, worker));
  return results;
}
