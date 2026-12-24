// @ts-check
// Git calls with a hard time limit and no prompts. A hook must never wait on git.
// Nor may it start a program for the repo it looks at: a hook can run outside the sandbox its agent is
// in, and that agent can write the repo's config. What a config can name, from git's own pages
// (git-config, gitattributes, githooks, git-hook, git), and what stops it here:
//   core.fsmonitor                      off
//   hooks, core.hooksPath               none (/dev/null); hook.<name>.command: that hook off
//   filter.<name>.clean, smudge, process   that filter off (below)
//   diff.external, diff.<name>.command  --no-ext-diff
//   diff.<name>.textconv                --no-textconv
//   gpg.program and its kin             log.showSignature off
//   a submodule's own config            --ignore-submodules=dirty: git doesn't go in to look
//   a partial clone's remote (its upload-pack, ssh, proxy, credential and ext:: commands)
//                                       no fetch of a missing object, no protocol allowed
//   core.pager, pager.<command>         --no-pager
// Aliases can't replace git's own commands, and nothing here opens an editor, merges or signs.
import { execFileSync } from 'node:child_process';

const ENV = {
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_NO_LAZY_FETCH: '1',
  GIT_ALLOW_PROTOCOL: 'none',
};
// An empty core.fsmonitor is off in every git; `false` is a program's name to those before 2.36.
const SAFE = ['--no-pager', '-c', 'core.fsmonitor=', '-c', 'log.showSignature=false'];
const NO_HOOKS = ['-c', 'core.hooksPath=/dev/null'];
const DIFF = ['--no-ext-diff', '--no-textconv', '--submodule=short', '--ignore-submodules=dirty'];
/** @type {Record<string, string[]>} */
const FLAGS = { diff: DIFF, log: DIFF, show: DIFF, stash: DIFF, status: ['--ignore-submodules=dirty'] };
// These start nothing, and are asked what the repo's own settings are (core.hooksPath too).
const ASKS = new Set(['config', 'rev-parse']);
const READS = new Set(['for-each-ref', 'symbolic-ref', 'merge-base', 'rev-list', 'reflog', 'cherry', 'log', 'show', 'stash', 'ls-files', 'remote']);

// Filters and hooks have names of their own, so they are switched off by name. Filters go off whoever
// set them, git-lfs too: it runs what the repo's config says (lfs.extension.*). The price: a file git-lfs
// keeps, touched but not changed, counts as changed; a hold then asks once more than it had to.
/** @type {Map<string, string[]|null>} */
const named = new Map();
/** @param {string} cwd @returns {string[]|null} null: can't tell, or can't be switched off */
function namedOff(cwd) {
  const had = named.get(cwd);
  if (had !== undefined) return had;
  /** @type {string[]|null} */
  let off = null;
  try {
    const keys = execFileSync('git', [...SAFE, 'config', '--list', '--name-only', '-z'], { cwd, timeout: 3000, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...ENV } }).split('\0');
    const set = new Set(keys.flatMap((k) => {
      const [, kind, name, key] = /^(filter|hook)\.(.+)\.([^.]+)$/s.exec(k) || [];
      return !kind ? [] : [kind === 'hook' ? `hook.${name}.enabled=false` : `filter.${name}.${key}=${key === 'required' ? 'false' : ''}`];
    }));
    // `-c filter.a=b.clean=` would set `filter.a`: a name with = in it can't be switched off this way.
    if (![...set].some((s) => /=.*=/s.test(s))) off = [...set].flatMap((s) => ['-c', s]);
  } catch {}
  named.set(cwd, off);
  return off;
}

// The arguments for a git call that starts no program the config names; null: there is no such call.
/** @param {string} cwd @param {string[]} args @returns {string[]|null} */
export function harmless(cwd, args) {
  const [cmd, ...rest] = args;
  if (ASKS.has(cmd)) return [...SAFE, ...args];
  const off = READS.has(cmd) ? [] : namedOff(cwd);
  const sub = cmd === 'stash' ? rest.splice(0, 1) : [];
  return off && [...SAFE, ...NO_HOOKS, ...off, cmd, ...sub, ...(FLAGS[cmd] || []), ...rest];
}

// Returns trimmed stdout, or null on any failure (not a repo, timeout, missing git).
/** @param {string} cwd @param {string[]} args @param {{ timeout?: number }} [opts] @returns {string|null} */
export function git(cwd, args, { timeout = 3000 } = {}) {
  try {
    const safe = harmless(cwd, args);
    return safe && execFileSync('git', safe, {
      cwd, timeout, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, ...ENV },
    }).replace(/\s+$/, '');
  } catch {
    return null;
  }
}
