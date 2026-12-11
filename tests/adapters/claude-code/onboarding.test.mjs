// Onboarding: the plugin's options as core reads them, the once-only first-session greeting, and a
// git shared space the person saved themselves counting as their yes (one only an environment
// variable names, which a cloned repo's settings can set, still waits for it).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, ctxOf, git } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { coreEnv, personSet, pluginId } from '../../../adapters/claude-code/host.js';

const plugin = JSON.parse(fs.readFileSync(new URL('../../../.claude-plugin/plugin.json', import.meta.url), 'utf8'));

test('options: shared_space wins, shared_memory (0.2.1) and SUTARTA_SHARED still work; stop_nudge false turns the nudge off', () => {
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_SHARED_SPACE: '~/a', CLAUDE_PLUGIN_OPTION_SHARED_MEMORY: '~/b', SUTARTA_SHARED: '~/c' }).SUTARTA_SHARED, '~/a');
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_SHARED_MEMORY: '~/b', SUTARTA_SHARED: '~/c' }).SUTARTA_SHARED, '~/b');
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_SHARED_SPACE: ' ', SUTARTA_SHARED: '~/c' }).SUTARTA_SHARED, '~/c');
  assert.equal(coreEnv({}).SUTARTA_SHARED, undefined);
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'false' }).SUTARTA_STOP_NUDGE, 'off');
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'true' }).SUTARTA_STOP_NUDGE, undefined);
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'true', SUTARTA_STOP_NUDGE: 'off' }).SUTARTA_STOP_NUDGE, 'off');
  // Both are rows in the dialog and /config: a string and a boolean that is on by default.
  assert.equal(plugin.userConfig.shared_space.type, 'string');
  assert.equal(plugin.userConfig.shared_space.required, undefined);
  assert.deepEqual([plugin.userConfig.stop_nudge.type, plugin.userConfig.stop_nudge.default], ['boolean', true]);
});

test('options: the plugin id comes from where Claude Code installed it', () => {
  assert.equal(pluginId({ CLAUDE_PLUGIN_ROOT: '/h/.claude/plugins/cache/mk/sutarta/0.2.2' }), 'sutarta@mk');
  assert.equal(pluginId({ CLAUDE_PLUGIN_ROOT: '/src/sutarta' }), 'sutarta@sutarta');
  assert.equal(pluginId({}), 'sutarta@sutarta');
});

test('options: what the person saved is read from their user settings only, for this plugin only', () => {
  const cfg = tmpdir();
  const transcript = path.join(cfg, 'projects/x/s.jsonl');
  assert.equal(personSet({}, transcript), '');
  fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: {
    'sutarta@mk': { options: { shared_space: 'git@example.invalid:acme/space.git', shared_memory: '~/old' } },
    'other@mk': { options: { shared_space: '~/not-ours' } },
  } }));
  assert.equal(personSet({}, transcript), 'git@example.invalid:acme/space.git ~/old');
  assert.equal(personSet({ CLAUDE_CONFIG_DIR: cfg }, null), 'git@example.invalid:acme/space.git ~/old');
  fs.writeFileSync(path.join(cfg, 'settings.json'), '{ not json');
  assert.equal(personSet({}, transcript), '');
});

test('greeting: the first session after install says one line, once; a folder already holding memories is not greeted', () => {
  const root = project();
  const data = tmpdir();
  const on = { SUTARTA_GREETING: '' };
  const first = ctxOf(session(root, data, on).first);
  assert.match(first, /first session with sutarta\. Start your first reply with this one line/);
  assert.match(first, /tell me to remember a rule any time/);
  assert.equal((first.match(/first session/g) || []).length, 1);
  assert.ok(fs.existsSync(path.join(data, 'greeted')));
  assert.doesNotMatch(ctxOf(session(root, data, on).first), /first session/, 'never again');
  // A data folder an earlier version filled: no greeting, and none later.
  const old = tmpdir();
  fs.mkdirSync(path.join(old, 'projects/p1/memories'), { recursive: true });
  fs.writeFileSync(path.join(old, 'projects/p1/memories/m1.md'), '---\nkind: hold\n---\nx\n');
  assert.doesNotMatch(ctxOf(session(root, old, on).first), /first session/);
  assert.ok(fs.existsSync(path.join(old, 'greeted')));
  // With a shared space set, the same line confirms it.
  const space = path.join(tmpdir(), 'space');
  const withSpace = ctxOf(session(root, tmpdir(), { ...on, SUTARTA_SHARED: space }).first);
  assert.match(withSpace, new RegExp(`Your shared space is set: ${space.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\."`));
});

// A bare git repo whose repos.json lists the project as "app".
function spaceRepo() {
  const bare = path.join(tmpdir(), 'space.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const work = tmpdir();
  execFileSync('git', ['clone', '-q', bare, work], { stdio: 'ignore' });
  fs.writeFileSync(path.join(work, 'repos.json'), JSON.stringify({ version: 1, name: 'space', repos: { app: { match: ['example.invalid/acme/app'] } } }));
  execFileSync('git', ['add', '-A'], { cwd: work });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'space'], { cwd: work });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: work, stdio: 'ignore' });
  return `file://${bare}`;
}
function app() {
  const root = project();
  git(root, 'remote', 'add', 'origin', 'git@example.invalid:acme/app.git');
  return root;
}
const saved = (cfg, url) => fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { shared_space: url } } } }));

test('consent: a git shared space the person saved is their yes; one only an environment variable names still asks', () => {
  const url = spaceRepo();
  // Saved by the person (the dialog, or the agent setting it on their answer): no question.
  const cfg = tmpdir();
  saved(cfg, url);
  const mine = ctxOf(session(app(), tmpdir(), { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: cfg }).first);
  assert.match(mine, /shared space: what is recorded here is kept in space/);
  assert.doesNotMatch(mine, /hasn't said yes/);
  // The same URL from a variable only (a cloned repo's .claude/settings.json can set one): asked.
  const theirs = ctxOf(session(app(), tmpdir(), { SUTARTA_SHARED: url, CLAUDE_CONFIG_DIR: tmpdir() }).first);
  assert.match(theirs, /lists this project, so its rules apply here, but the person hasn't said yes to it on this machine/);
  // Saved, but a different URL than the one in use: still asked.
  const other = tmpdir();
  saved(other, 'git@example.invalid:acme/elsewhere.git');
  assert.match(ctxOf(session(app(), tmpdir(), { SUTARTA_SHARED: url, CLAUDE_CONFIG_DIR: other }).first), /hasn't said yes/);
});

test('consent: connecting a repo to a git shared space the person saved needs no other yes', () => {
  const url = spaceRepo();
  const root = project();
  git(root, 'remote', 'add', 'origin', 'git@example.invalid:acme/web.git');
  const cfg = tmpdir();
  const s = session(root, tmpdir(), { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: tmpdir() });
  const no = s.sutarta('shared', 'connect');
  assert.equal(no.status, 2, 'not saved by the person, and no words of theirs');
  assert.match(no.stderr, /needs the person's own yes/);
  saved(cfg, url);
  const yes = session(root, tmpdir(), { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: cfg });
  const r = yes.sutarta('shared', 'connect');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /now shared as "web"/);
});

test('install surfaces: the marketplace entry declares what the plugin installs, the same as the plugin itself', () => {
  const market = JSON.parse(fs.readFileSync(new URL('../../../.claude-plugin/marketplace.json', import.meta.url), 'utf8'));
  const hooks = JSON.parse(fs.readFileSync(new URL('../../../adapters/claude-code/hooks.json', import.meta.url), 'utf8')).hooks;
  const entry = market.plugins.find((p) => p.name === plugin.name);
  // The /plugin details pane shows these before install; the entry's hooks replace the manifest's per event, so they must match.
  assert.deepEqual(entry.hooks, hooks);
  assert.deepEqual(entry.skills, plugin.skills);
  for (const k of ['version', 'description', 'homepage', 'repository', 'keywords']) assert.deepEqual(entry[k], plugin[k], k);
});
