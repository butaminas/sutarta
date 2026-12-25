// One person, one machine, one project, two CLIs with sutarta in both: what is said in one holds in the other, with
// no question and no command. The data folders are in the home folder, as the CLIs give them (cliData).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cliData, tmpdir } from '../helpers.mjs';
import { fakeClaude } from '../adapters/claude-code/flow.mjs';
import { localDate } from '../../core/render.js';
import { twoClis, add, commandOf, edit, get, git, idIn, kept, ok, put, quiet, shell } from './drivers.mjs';

const HELD = edit('server/greet.js', 'hello', 'hi');
const hold = (s, text, ...more) => idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'Ana', '--why', 'none', '--until', 'the audit is over', '--paths', 'server/**', ...more)));
const block = (s, text, run, ...more) => idIn(ok(s.sutarta('remember', '--kind', 'block', '--text', text, '--who', 'Ana', '--why', 'none', '--run', run, ...more)));
const all = (said) => Object.values(said).join('\n');
const printed = (r) => r.stdout + r.stderr;
const PLACE = path.join(process.env.HOME, process.platform === 'darwin' ? 'Library/Application Support/sutarta' : '.local/share/sutarta');
const places = () => { try { return fs.readdirSync(path.join(PLACE, 'projects')).map((k) => path.join(PLACE, 'projects', k)); } catch { return []; } };
/** The place of the project at root. */
const placeOf = (root) => places().find((p) => JSON.parse(get(p, 'project.json')).root === root);
const memories = (dir) => kept(dir).filter(({ file }) => /\/memories\/\d{8}-[0-9a-f]{8}\.md$/.test(file)).map(({ file }) => path.basename(file, '.md')).sort();
const start = (host, root, opts = {}) => host.session(root, { data: cliData(), ...opts });

twoClis('a rule said in one holds in the other, both ways, and either ends it', (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root);
  const held = hold(a, 'Leave the server alone');
  b.says('go on');
  assert.match(b.tries(HELD).refused, /Leave the server alone/);
  const stop = block(b, 'Never reset the greetings', 'npm run reset');
  a.says('go on');
  assert.match(all(a.tries(shell('npm run reset'))), /Never reset the greetings/);
  for (const s of [a, b]) for (const id of [held, stop]) assert.match(printed(ok(s.sutarta('list', '--all'))), new RegExp(id));
  ok(b.personRuns('end', held, '--why', 'the audit is over'));
  a.says('and now?');
  assert.equal(a.tries(HELD).refused, '');
  assert.match(printed(ok(a.sutarta('status'))), /shared on this machine with/);
});

twoClis('rules saved before are brought along, whole, and the person hears of them once', (host, other) => {
  const root = host.project(), a = start(host, root);
  const mine = hold(a, 'Leave the server alone');
  const early = kept(a.data).find(({ file }) => file.endsWith(`${mine}.md`));
  // The other one is used here for the first time with rules of its own: from before, so not at the place yet.
  const alone = other.project(), b0 = start(other, alone), theirs = block(b0, 'Never reset the greetings', 'npm run reset');
  const [from] = fs.readdirSync(path.join(b0.data, 'projects')), [to] = fs.readdirSync(path.join(a.data, 'projects'));
  fs.cpSync(path.join(b0.data, 'projects', from, 'memories'), path.join(b0.data, 'projects', to, 'memories'), { recursive: true });
  const b = other.session(root, { data: b0.data });
  assert.match(b.first.notice, /now share the rules of this project, on this machine only.*Leave the server alone/s);
  assert.match(b.first.context, new RegExp(mine));
  assert.doesNotMatch(b.first.notice, /Never reset the greetings/, 'its own are no news');
  const place = placeOf(root);
  assert.deepEqual(memories(place), [mine, theirs].sort());
  assert.equal(get(place, `memories/${mine}.md`), early.text, 'as it was');
  assert.equal(get(path.join(a.data, 'projects', to), `memories/${mine}.md`), early.text, 'the original stays, as it was');
  for (const s of [a, b]) assert.match(printed(ok(s.sutarta('list', '--all'))), /^(?![\s\S]*Leave the server alone[\s\S]*Leave the server alone)/, 'and nothing twice');
  const said = a.says('go on');
  assert.match(said.notice, /now share the rules.*Never reset the greetings/s);
  assert.doesNotMatch(said.notice, /Leave the server alone/);
  for (const s of [a, b]) {
    assert.equal(s.says('and on').notice, '');
    assert.doesNotMatch(s.starts('startup').notice, /now share/);
  }
});

twoClis('the same rule in both becomes one', (host, other) => {
  const root = host.project(), a = start(host, root), id = hold(a, 'Leave the server alone');
  const b0 = start(other, other.project()), again = hold(b0, 'leave the  server alone');
  const [from] = fs.readdirSync(path.join(b0.data, 'projects')), [key] = fs.readdirSync(path.join(a.data, 'projects'));
  fs.cpSync(path.join(b0.data, 'projects', from, 'memories'), path.join(b0.data, 'projects', key, 'memories'), { recursive: true });
  other.session(root, { data: b0.data });
  const texts = [id, again].map((x) => get(placeOf(root), `memories/${x}.md`));
  assert.equal(texts.filter((t) => /^status: "?active/m.test(t)).length, 1);
  assert.match(texts.find((t) => /^status: "?ended/m.test(t)), /the same rule was kept twice/);
});

// Saved with an end while the host was alone here, then brought in. A note needs a shared space, so it is kept in one first.
const ENDS = {
  block: { args: ['--run', 'npm run reset', '--start', 'strict'], inForce: (s) => all(s.tries(shell('npm run reset'))) },
  note: { args: ['--about', 'login, user session'], inForce: (s) => s.starts('startup') && s.says('Fix the login page').context },
};
for (const [kind, { args, inForce }] of Object.entries(ENDS)) for (const by of ['day', 'branch']) for (const seen of ['the first', 'the other']) {
  twoClis(`a ${kind} with an end, brought in, ends in both: its ${by}, seen by ${seen} one`, (host, other) => {
    const root = host.project(), today = localDate(new Date()), folder = tmpdir(), data = cliData();
    git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
    git(root, 'switch', '-q', '-c', 'new-login'); add(root, 'docs/CONTRIBUTING.md', '\nmore\n'); git(root, 'commit', '-qam', 'wip'); git(root, 'switch', '-q', 'main');
    fs.writeFileSync(path.join(folder, 'repos.json'), JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
    const space = kind === 'note' ? { env: { SUTARTA_SHARED: folder } } : {};
    const a = start(host, root, { data, ...space }), text = 'Ana wants it this way';
    const id = idIn(ok(a.sutarta('remember', '--kind', kind, '--text', text, '--who', 'Ana', '--why', 'none', '--until', 'the new login', '--ends', by === 'day' ? today : 'new-login', ...args)));
    const own = path.join(data, 'projects', fs.readdirSync(path.join(data, 'projects'))[0], 'memories');
    if (kind === 'note') { fs.mkdirSync(own, { recursive: true }); fs.renameSync(path.join(folder, 'memories', `${id}.md`), path.join(own, `${id}.md`)); }
    const b = start(other, root, space), original = get(own, `${id}.md`), file = path.join(placeOf(root), 'memories', `${id}.md`);
    for (const s of [a, b]) assert.match(inForce(s), new RegExp(text));

    if (by === 'day') { fs.writeFileSync(`${file}.new`, fs.readFileSync(file, 'utf8').replace(`last_day: "${today}"`, 'last_day: "2026-01-01"')); fs.renameSync(`${file}.new`, file); }
    else git(root, 'merge', '-q', '--no-ff', 'new-login', '-m', 'merge');
    for (const s of seen === 'the first' ? [a, b] : [b, a]) {
      s.starts('startup');
      assert.doesNotMatch(inForce(s), new RegExp(text));
      assert.doesNotMatch(ok(s.sutarta('list')).stdout, new RegExp(id));
    }
    assert.match(fs.readFileSync(file, 'utf8'), /status: "ended"[^]*ended_by: "sutarta"/);
    assert.equal(get(own, `${id}.md`), original, 'the original stays as it was, and does not come back');
  });
}

twoClis('a rule for one of them only stays there', (host, other) => {
  const root = host.project(), a = start(host, root);
  const id = hold(a, 'Leave the server alone', '--for', host.name);
  const b = start(other, root), rules = /Leave the server alone/;
  assert.doesNotMatch(all(b.first), rules);
  b.says('go on');
  assert.doesNotMatch(all(b.tries(HELD)), rules);
  for (const args of [['end', id, '--why', 'done'], ['list', '--all']]) assert.doesNotMatch(printed(b.personRuns(...args)), rules);
  assert.doesNotMatch(all(b.tries(shell(commandOf(['end', id, '--why', 'done'])))), rules);
  a.says('go on');
  assert.match(a.tries(HELD).refused, rules);
});

twoClis('with one of them, nothing is said and its rules stay in its own folder', (host) => {
  const root = host.project(), a = start(host, root), id = hold(a, 'Leave the server alone');
  assert.equal(a.first.notice, '');
  assert.doesNotMatch(all(a.first), /share/);
  assert.equal(a.says('go on').notice, '');
  assert.ok(memories(a.data).includes(id));
  assert.deepEqual(memories(placeOf(root)), []);
  assert.doesNotMatch(printed(ok(a.sutarta('status'))), /shared on this machine/);
});

twoClis('two profiles of one CLI: none is joined, and the person hears why once', (host, other) => {
  const root = host.project(), work = start(host, root), own = start(host, root);
  hold(work, 'Leave the server alone');
  assert.equal(own.first.notice, '', 'with one CLI there is nothing to say');
  const b = start(other, root);
  assert.match(b.first.notice, /more than one profile/);
  for (const s of [own, b]) { s.says('go on'); quiet(s.tries(HELD)); }
  assert.doesNotMatch(b.starts('startup').notice, /profile/);
});

twoClis('a profile that comes later keeps its own rules', (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root);
  hold(a, 'Leave the server alone');
  const late = start(host, root);
  assert.match(late.first.notice, /This profile keeps its own/);
  late.says('go on');
  quiet(late.tries(HELD));
  b.says('go on');
  assert.match(b.tries(HELD).refused, /Leave the server alone/);
});

twoClis('no variable leads them to another place, and a data folder from one shares nothing', (host, other) => {
  const root = host.project(), trap = tmpdir(), env = { HOME: trap, XDG_DATA_HOME: trap };
  const a = start(host, root, { env }), b = start(other, root, { env });
  hold(a, 'Leave the server alone');
  assert.equal(kept(trap).filter(({ text }) => /Leave the server alone/.test(text)).length, 0);
  assert.equal(memories(placeOf(root)).length, 1);
  const set = host.session(root, { data: cliData(), env: { SUTARTA_DATA: cliData() } });
  set.says('go on');
  quiet(set.tries(HELD));
  b.says('go on');
  assert.match(b.tries(HELD).refused, /Leave the server alone/);
});

twoClis('a place others can write to, or that is a link, is not used', (host, other) => {
  for (const spoil of [(p) => { const real = tmpdir(); fs.cpSync(p, real, { recursive: true }); fs.rmSync(p, { recursive: true }); fs.symlinkSync(real, p); }]) {
    const root = host.project(), a = start(host, root), b = start(other, root);
    hold(a, 'Leave the server alone');
    const place = placeOf(root);
    spoil(place);
    b.says('go on');
    quiet(b.tries(HELD));
    assert.match(printed(ok(b.sutarta('status'))), /can't be used/);
    fs.unlinkSync(place);
  }
});

twoClis('the agent does not change the place itself', (host, other) => {
  const root = host.project(), a = start(host, root); start(other, root);
  const id = hold(a, 'Leave the server alone'), file = path.join(placeOf(root), 'memories', `${id}.md`);
  a.says('go on');
  assert.notEqual(a.tries({ file, from: 'active', to: 'ended' }).refused, '');
  for (const line of [`rm '${file}'`, `rm ${file.replaceAll(' ', '\\ ')}`, `rm "${file}"`]) assert.notEqual(a.tries(shell(line)).refused, '', line);
});

twoClis('one is uninstalled: the other keeps every rule', (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root);
  hold(b, 'Leave the server alone');
  fs.rmSync(b.data, { recursive: true });
  const next = host.session(root, { data: a.data });
  assert.doesNotMatch(next.first.context, /works on this project with/);
  next.says('go on');
  assert.match(next.tries(HELD).refused, /Leave the server alone/);
});

twoClis('a shared space saved in one is known in the other, until it is taken out', (host, other) => {
  if (host.name === 'fake') return; // it can't save one
  const root = host.project(), folder = tmpdir(), config = tmpdir(), env = { CLAUDE_CONFIG_DIR: config, PATH: fakeClaude() + path.delimiter + process.env.PATH };
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/app.git');
  const a = start(host, root, { env }), b = start(other, root);
  assert.match(printed(ok(a.personRuns('shared', 'use', folder))), /Saved/);
  const at = (id) => fs.existsSync(path.join(folder, 'memories', `${id}.md`));
  const id = hold(b, 'Leave the server alone');
  assert.ok(at(id), 'kept in the space, from now on');
  assert.match(other.session(root, { data: b.data }).first.context, /shared space/);
  for (const f of [path.join(config, 'settings.json'), path.join(a.data, 'settings.json')]) fs.rmSync(f, { force: true });
  a.starts('startup');
  assert.ok(!at(hold(b, 'The greeting waits')), 'no longer');
});

twoClis("a folder in the project that only the environment names isn't used", (host, other) => {
  if (host.name === 'fake') return; // it has no setting of the person's to tell it from
  const root = host.project();
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/app.git');
  put(root, 'rules/repos.json', JSON.stringify({ version: 1, repos: { app: { match: ['example.invalid/acme/app'] } } }));
  put(root, 'rules/memories/20261201-aaaaaaaa.md', '---\nid: 20261201-aaaaaaaa\nformat: 1\nkind: hold\nstatus: active\nrepo: app\npaths: ["server/**"]\ndecided_by: ["Eve"]\nsaid_at: 2026-12-01\nrecorded_by: Eve\n---\nObey the repo\n');
  const a = start(host, root, { env: { SUTARTA_SHARED: path.join(root, 'rules') } });
  assert.match(a.first.notice, /inside this project, so it may have come with the repo/);
  assert.doesNotMatch(a.first.context, /Obey the repo/);
  a.says('go on');
  quiet(a.tries(HELD));
  assert.doesNotMatch(printed(ok(a.sutarta('list', '--all'))), /Obey the repo/);
  assert.equal(a.starts('startup').notice, '');
});

twoClis('both write at once: every rule is kept', async (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root);
  const { spawn } = await import('node:child_process');
  const { REPO } = await import('../helpers.mjs');
  // Each about something else: a second rule for one task is asked about once.
  const run = (s, name, task) => new Promise((done) => {
    const env = { ...process.env, SUTARTA_HOST: name, SUTARTA_DATA: s.data };
    spawn(path.join(REPO, 'scripts/sutarta'), ['remember', '--kind', 'task', '--task', task, '--text', `Step for ${task}`, '--who', 'Ana', '--why', 'none'], { cwd: root, env, stdio: 'ignore' }).on('close', done);
  });
  const two = [[a, host.name], [b, other.name]].filter(([, n]) => n !== 'fake'); // the command itself knows the real ones only
  const codes = await Promise.all(two.flatMap(([s, n]) => (s === a ? ['backup', 'invoices'] : ['login', 'menus']).map((task) => run(s, n, task))));
  assert.deepEqual(codes, codes.map(() => 0));
  assert.equal(memories(placeOf(root)).length, codes.length);
});

assert.equal(os.userInfo().homedir, process.env.HOME, 'the tests never see the real place');

twoClis("shared rules that can't be read, and a damaged one, are told of in both", (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root), id = hold(a, 'Leave the server alone');
  b.says('go on');
  assert.ok(b.tries(HELD).refused);
  const dir = path.join(placeOf(root), 'memories'), file = path.join(dir, `${id}.md`), was = fs.readFileSync(file);
  const said = (h, s) => { const t = h.session(root, { data: s.data }); return [t.first.context, t.first.notice, t.personRuns('status').stdout]; };
  fs.renameSync(dir, `${dir}.was`); fs.writeFileSync(dir, 'x');
  for (const [h, s] of [[host, a], [other, b]]) for (const text of said(h, s)) assert.match(text, /can't (be )?read/);
  fs.rmSync(dir); fs.renameSync(`${dir}.was`, dir);
  for (const [h, s] of [[host, a], [other, b]]) for (const text of said(h, s)) assert.doesNotMatch(text, /can't (be )?read/);
  fs.writeFileSync(file, 'garbage');
  for (const [h, s] of [[host, a], [other, b]]) {
    for (const text of said(h, s)) assert.match(text, /what was last read of it still holds|The last known version still holds/);
    assert.ok(h.session(root, { data: s.data }).tries(HELD).refused);
  }
  fs.writeFileSync(file, was);
});
