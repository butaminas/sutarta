import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
// The plugin lives at the repo root; these are the folders it ships.
export const PLUGIN = REPO;
export const PLUGIN_PARTS = ['.claude-plugin', 'adapters', 'core', 'scripts', 'package.json'];
// The plugin's code: core (host-agnostic) and the adapters.
export const CORE = path.join(PLUGIN, 'core');
export const CODE = [CORE, path.join(PLUGIN, 'adapters')];

// A test never inherits a session's sutarta settings: inside a Claude Code session with the plugin
// on, SUTARTA_DATA is the real data folder, and it overrides the temp one a test gives the hooks.
for (const k of Object.keys(process.env)) if (/^SUTARTA_(?!NODE$)|^CLAUDE_PLUGIN_(?:DATA|ROOT|OPTION_)|^CLAUDE_ENV_FILE$|^CLAUDE_PROJECT_DIR$|^CLAUDECODE$|^CLAUDE_PID$|^CLAUDE_CODE_(?:ENTRYPOINT|SESSION_ATTENDED|SESSION_ID|CHILD_SESSION)$/.test(k)) delete process.env[k];
// The once-only first-session greeting would show in every fresh data folder; its own test turns it on.
process.env.SUTARTA_GREETING = 'off';
// A loaded machine can take longer than a hook's git limit (3 s) to start git: tests allow ten times as long.
process.env.SUTARTA_TIMEOUT_SCALE = '10';
// No test asks a model: the background judge is a stand-in that answers from the words (a test may set its own).
process.env.SUTARTA_JUDGE = `node '${path.join(REPO, 'tests/fake-judge.mjs')}'`;

// Nothing a test runs reads the person's own folders: the home folder (and so ~/.claude, ~/.gitconfig)
// is a temp folder of its own, made once per test file.
delete process.env.CLAUDE_CONFIG_DIR;
process.env.HOME = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sutarta-home-')));

export function tmpdir(prefix = 'sutarta-unit-') {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

export function gitRepo(dir, { commitDate = '2026-12-01T10:00:00Z' } = {}) {
  const env = { ...process.env, GIT_AUTHOR_DATE: commitDate, GIT_COMMITTER_DATE: commitDate,
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  const g = (...a) => execFileSync('git', a, { cwd: dir, env, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), '# x\n');
  g('add', '.');
  g('commit', '-q', '-m', 'init');
  return g;
}
