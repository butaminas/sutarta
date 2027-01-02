import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tempDir } from './lib/temp.mjs';

export const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
// The plugin lives at the repo root; these are the folders it ships.
export const PLUGIN = REPO;
export const PLUGIN_PARTS = ['.claude-plugin', '.codex-plugin', 'adapters', 'core', 'scripts', 'package.json'];
// The plugin's code: core (host-agnostic) and the adapters.
export const CORE = path.join(PLUGIN, 'core');
export const CODE = [CORE, path.join(PLUGIN, 'adapters')];

// A test never inherits a session's sutarta settings: inside a Claude Code session with the plugin
// on, SUTARTA_DATA is the real data folder, and it overrides the temp one a test gives the hooks.
for (const k of Object.keys(process.env)) if (/^SUTARTA_(?!NODE$)|^CLAUDE_PLUGIN_(?:DATA|ROOT|OPTION_)|^CLAUDE_ENV_FILE$|^CLAUDE_PROJECT_DIR$|^CLAUDECODE$|^CODEX_TOOL_CALL_ID$|^PI_SESSION_ID$|^CLAUDE_CODE_(?:ENTRYPOINT|SESSION_ATTENDED|PLUGIN_DIRS|EXECPATH)$/.test(k)) delete process.env[k];
// Nor its sutarta: a plugin's session start puts its scripts folder on PATH, and a test that found that
// one passed on a developer's machine and failed in CI. (tests/lib/clean-env.sh does both for the shell
// harness; tests/core/isolation.test.mjs checks them.)
const isFile = (f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile() === true;
const dirs = (process.env.PATH || '').split(path.delimiter).filter((d) => !(isFile(path.join(d, 'sutarta')) && isFile(path.join(d, '../core/entry.cjs'))));
process.env.PATH = dirs.join(path.delimiter);
const other = dirs.find((d) => isFile(path.join(d, 'sutarta')));
if (other !== undefined) throw new Error(`another sutarta is on PATH (${path.join(other, 'sutarta')}), so this would not test the one in this repo. It is in a folder with other programs: take it out of there, or that folder off PATH.`);
// The once-only first-session greeting would show in every fresh data folder; its own test turns it on.
process.env.SUTARTA_GREETING = 'off';
// No test asks a model: the background judge is a stand-in that answers from the words (a test may set its own).
process.env.SUTARTA_JUDGE = `node '${path.join(REPO, 'tests/fake-judge.mjs')}'`;

// Nothing a test runs reads the person's own folders: the home folder (and so ~/.claude, ~/.gitconfig)
// is a temp folder of its own, made once per test file.
delete process.env.CLAUDE_CONFIG_DIR;
process.env.HOME = tempDir('sutarta-home-');
// The system's record of it too, here and in every Node a test starts.
const USER_HOME = path.join(REPO, 'tests/lib/user-home.cjs');
process.env.TEST_USER_HOME = process.env.HOME;
// One day for the whole run, whenever it starts and however long it takes.
const PRELOAD = [USER_HOME, path.join(REPO, 'tests/lib/clock.cjs')];
process.env.NODE_OPTIONS = PRELOAD.map((f) => `--require "${f}"`).join(' ');
for (const f of PRELOAD) createRequire(import.meta.url)(f);
/** What a process needs of that when a test gives it an environment of its own. */
export const PRELOADED = Object.fromEntries(['NODE_OPTIONS', 'TEST_USER_HOME', 'TEST_CLOCK_AHEAD'].map((k) => [k, process.env[k]]));
/** The person's own terminal, for a command they run. */
export const inTerminal = (env = process.env) => ({ NODE_OPTIONS: `${env.NODE_OPTIONS || ''} --require "${path.join(REPO, 'tests/lib/terminal.cjs')}"` });
/** A data folder as a CLI gives one: in the home folder. (tmpdir() is outside it, so nothing kept there is shared.) */
export const cliData = () => fs.mkdtempSync(path.join(process.env.HOME, '.cli-'));

/** A temp folder, removed when this process ends (lib/temp.mjs). Make nothing beside it: that would stay. */
export const tmpdir = (prefix = 'sutarta-unit-') => tempDir(prefix);

/** How long this process has worked, in ms. The clock also counts what other processes do on a busy machine, which failed tests by chance. */
export const worked = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };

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
