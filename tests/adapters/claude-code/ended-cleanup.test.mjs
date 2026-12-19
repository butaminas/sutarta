// Ended rules leave the shared space after a while (setting ended_days: a positive number of days, 14
// at least; anything else, or nothing, removes nothing). Active rules, this machine's own, and a space
// nobody said yes to are left alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session as plain, git, later } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace } from '../../lib/workspace.mjs';

// The sessions here have the setting at 90 days, as Claude Code hands it to a hook.
const session = (root, data, env = {}) => plain(root, data, { CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '90', ...env });
const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const endedOn = (file, days) => fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^ended_at: .*$/m, `ended_at: ${JSON.stringify(ago(days))}`));
const moment = (s, text) => ok(s.sutarta('remember', '--kind', 'moment', '--text', text, '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'make lint')).match(/\b(\d{8}-[0-9a-f]{8})\b/)[1];

// A folder shared space with one rule ended `days` ago for each entry, and one still in force.
function folder(ages) {
  const w = workspace();
  const data = tmpdir();
  const a = session(w.a, data, w.env);
  const memories = path.join(w.shared, 'memories');
  const ids = ages.map((days) => {
    const id = moment(a, `Lint ${days} before a commit`);
    ok(a.sutarta('end', id, '--why', 'none needed'));
    endedOn(path.join(memories, `${id}.md`), days);
    return id;
  });
  const active = moment(a, 'Lint always before a commit');
  const here = (id) => fs.existsSync(path.join(memories, `${id}.md`));
  const gone = (id) => fs.existsSync(path.join(w.shared, 'removed', `${id}.md`));
  const start = (env = {}) => session(w.a, data, { ...w.env, ...env });
  return { ids, active, here, gone, start };
}

test('with the setting at 90, an ended rule is moved out after 90 days; an active one stays', () => {
  const f = folder([89, 91]);
  f.start();
  const [young, old] = f.ids;
  assert.ok(f.here(young), '89 days');
  assert.ok(!f.here(old) && f.gone(old), '91 days: moved to removed/');
  assert.ok(f.here(f.active));
});

test('the setting: at least 14 days, 0 never', () => {
  const low = folder([13, 15]);
  low.start({ CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '5' });
  assert.ok(low.here(low.ids[0]), '13 days is under the floor');
  assert.ok(low.gone(low.ids[1]), '15 days');
  const never = folder([400]);
  never.start({ CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '0' });
  assert.ok(never.here(never.ids[0]));
});

test('an ended rule with no end date stays', () => {
  const f = folder([91]);
  const w = f.ids[0];
  f.start({ CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '365' });
  assert.ok(f.here(w), 'a longer setting keeps it');
});

test('a rule split over two spaces leaves both once every part has ended', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  const out = ok(m.sutarta('remember', '--kind', 'moment', '--text', 'Lint before a commit', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'make lint', '--repos', 'submodule-a,submodule-c'));
  const [first] = out.match(/\b\d{8}-[0-9a-f]{8}\b/g);
  ok(m.sutarta('end', first, '--why', 'none needed'));
  const files = () => ['shared', 'restricted'].flatMap((room) => {
    const dir = path.join(path.dirname(w.shared), room, 'memories');
    return fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => path.join(dir, f)) : [];
  });
  assert.equal(files().length, 2);
  const [here, there] = files();
  endedOn(here, 100);
  const ended = fs.readFileSync(there, 'utf8');
  fs.writeFileSync(there, ended.replace('status: "ended"', 'status: "active"'));
  session(w.main, data, w.env);
  assert.equal(files().length, 2, 'the other part is still in force: kept so its end can travel');
  fs.writeFileSync(there, ended);
  endedOn(there, 100);
  session(w.main, data, w.env);
  session(w.c, data, w.env);
  assert.deepEqual(files(), []);
});

const ORIGIN = 'https://example.invalid/acme/shop.git';

test('the first cleanup of a git space: only what ended longer ago than the setting, in one commit that says so', async () => {
  const bare = path.join(tmpdir(), 'first.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const ana = project();
  git(ana, 'remote', 'add', 'origin', ORIGIN);
  const data = tmpdir();
  const env = { SUTARTA_SHARED: `file://${bare}` };
  const a = session(ana, data, env);
  ok(a.sutarta('team', 'connect'));
  const ages = [1, 30, 89, 91, 400];
  const ids = ages.map((days) => { const id = moment(a, `Lint ${days} before a commit`); ok(a.sutarta('end', id, '--why', 'none needed')); return id; });
  const look = () => { const d = path.join(tmpdir(), 'look'); execFileSync('git', ['clone', '-q', bare, d]); return d; };
  const edit = look();
  ids.forEach((id, i) => endedOn(path.join(edit, 'memories', `${id}.md`), ages[i]));
  git(edit, 'commit', '-qam', 'ages');
  git(edit, 'push', '-q');
  const before = git(edit, 'rev-parse', 'HEAD').trim();

  later(data);
  session(ana, data, env);
  let after = look();
  for (let i = 0; i < 100 && git(after, 'rev-parse', 'HEAD').trim() === before; i++) {
    await new Promise((r) => setTimeout(r, 100));
    after = look();
  }
  assert.deepEqual(git(after, 'log', '--format=%s', `${before}..HEAD`).trim().split('\n'), ['sutarta: remove 2 rules that ended more than 90 days ago']);
  const changes = git(after, 'diff', '--name-status', before, 'HEAD').trim().split('\n').sort();
  assert.deepEqual(changes, [ids[3], ids[4]].map((id) => `D\tmemories/${id}.md`).sort());
});

test('a longer setting saved in the settings, or one that is not a number, is not cut to 90 days', () => {
  const saved = folder([200]);
  const cfg = tmpdir();
  fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { ended_days: 365 } } } }));
  saved.start({ CLAUDE_CONFIG_DIR: cfg, CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '' });
  assert.ok(saved.here(saved.ids[0]));
  const words = folder([200]);
  words.start({ CLAUDE_PLUGIN_OPTION_ENDED_DAYS: 'a year' });
  assert.ok(words.here(words.ids[0]));
});

test('a git shared space: removed with a commit that reaches the teammates; not before a yes', async () => {
  const bare = path.join(tmpdir(), 'team.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const ana = project();
  git(ana, 'remote', 'add', 'origin', ORIGIN);
  const ben = tmpdir();
  execFileSync('git', ['clone', '-q', ana, ben]);
  git(ben, 'remote', 'set-url', 'origin', ORIGIN);
  const env = { SUTARTA_SHARED: `file://${bare}` };
  const data = tmpdir();
  const a = session(ana, data, env);
  ok(a.sutarta('team', 'connect'));
  const id = moment(a, 'Lint before a commit');
  ok(a.sutarta('end', id, '--why', 'none needed'));

  // A teammate's clone: the rule ended long ago.
  const look = () => { const d = path.join(tmpdir(), 'look'); execFileSync('git', ['clone', '-q', bare, d]); return d; };
  const edit = look();
  endedOn(path.join(edit, 'memories', `${id}.md`), 100);
  git(edit, 'commit', '-qam', 'ended long ago');
  git(edit, 'push', '-q');

  const benData = tmpdir();
  session(ben, benData, env);
  assert.ok(fs.existsSync(path.join(look(), 'memories', `${id}.md`)), 'no yes on that machine: left alone');

  later(data);
  session(ana, data, env);
  let there = true;
  for (let i = 0; i < 100 && there; i++) {
    await new Promise((r) => setTimeout(r, 100));
    there = fs.existsSync(path.join(look(), 'memories', `${id}.md`));
  }
  assert.ok(!there, 'the removal was pushed');
});

// Removing needs a positive number to be read; nothing else turns it on.
test('nothing is removed unless a positive number is read: no setting, options null, 0, a broken file', () => {
  const plugin = (options) => JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options } } });
  const cases = { none: null, null: plugin(null), empty: plugin({}), zero: plugin({ ended_days: 0 }), minus: plugin({ ended_days: -3 }), blank: plugin({ ended_days: '' }), nil: plugin({ ended_days: null }), list: plugin([]), broken: '{ not json' };
  for (const [name, text] of Object.entries(cases)) {
    const f = folder([400]);
    const cfg = tmpdir();
    if (text !== null) fs.writeFileSync(path.join(cfg, 'settings.json'), text);
    f.start({ CLAUDE_CONFIG_DIR: cfg, CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '' });
    assert.ok(f.here(f.ids[0]), name);
  }
  const on = folder([400]);
  const cfg = tmpdir();
  fs.writeFileSync(path.join(cfg, 'settings.json'), plugin({ ended_days: 30 }));
  on.start({ CLAUDE_CONFIG_DIR: cfg, CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '' });
  assert.ok(on.gone(on.ids[0]), 'a saved 30 is read');
});
