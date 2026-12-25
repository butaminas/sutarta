// @ts-check
// A block on a command whose --paths are submodules and nothing else is not about the other submodules. That holds for
// `git clean` alone, on a line that plainly runs in one of those: git runs no hook, alias or script for it. Whatever may
// run something else (npm, make, node, a file by its path, git commit) is stopped in every submodule.
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.js';
import { chainOf, gitlinks, realish } from './repos.js';
import { readsOnly, runOf, strictParts } from './strict.js';

const SHOWS = /^(?:head|tail|cat|wc|ls|pwd|echo|true)$/;
const isDir = (/** @type {string} */ p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const folder = (/** @type {string} */ glob) => glob.trim().replace(/^\.\//, '').replace(/\/(?:\*\*(?:\/\*)?)?$/, '');

/**
 * Does this line plainly run the blocked `git clean` in one other submodule of the repo at `root`, and nothing elsewhere?
 * line, cwd: as it was typed, and where. runs, paths: the block's.
 * @param {{ line: string, cwd: string, root: string, runs: string[], paths: string[] }} at
 */
export function plainlyElsewhere({ line, cwd, root, runs, paths }) {
  try {
    if (!paths.length || !runs.every((r) => /^git clean(?: [\w -]*)?$/.test(r.trim())) || /[()~]|\|\||(?:^|[^&>])&(?![&>\d])/.test(line)) return false;
    const parts = strictParts(line);
    // Nothing set, written to a file, wrapped (env, sudo) or known only when it runs ($X), and no way up.
    if (!parts?.length || parts.some((p) => { const r = runOf(p); return p.out.length || r.wrapped || r.sets.length || !r.words.length || p.words.some((w) => w.live || /(?:^|[/=:])\.\.(?:\/|$)/.test(w.text)); })) return false;
    const cmds = parts.map((p) => p.words.map((w) => w.text));
    // One cd at most, first, and over when the next command starts.
    let at = cwd;
    if (cmds[0][0] === 'cd') {
      const to = cmds[0][1];
      if (cmds[0].length !== 2 || /^-/.test(to) || !/^\s*cd\s+(?:'[^'\n]*'|"[^"\n]*"|[^\s;&|'"\\]+)[ \t]*(?:&&|;|\n)/.test(line)) return false;
      at = path.resolve(cwd, to); cmds.shift();
    }
    const top = realish(root), links = gitlinks(top).map((d) => realish(path.join(top, d))), names = paths.map(folder), blocked = names.map((n) => realish(path.join(top, n)));
    if (!cmds.length || !isDir(at) || !blocked.every((b) => links.includes(b)) || names.some((n) => line.toLowerCase().includes(path.basename(n).toLowerCase()))) return false;
    return cmds.every((argv) => {
      if (SHOWS.test(argv[0])) return true;
      if (argv[0] !== 'git') return false;
      const to = argv[1] === '-C', dir = realish(to ? path.resolve(at, argv[2] || '') : at), [sub, ...rest] = argv.slice(to ? 3 : 1), home = chainOf(dir)[0];
      if (!isDir(dir) || !links.includes(home) || blocked.includes(home)) return false;
      if (sub !== 'clean') return /^(?:status|log|diff|show)$/.test(sub) && readsOnly(['git', sub, ...rest]);
      // Its own git setup may name another folder to work in (core.worktree, a .git file copied from the next one).
      if (realish(git(dir, ['rev-parse', '--show-toplevel']) || '/') !== home) return false;
      return rest.every((w) => /^-/.test(w) || `${realish(path.resolve(dir, w))}/`.startsWith(`${home}/`));
    });
  } catch { return false; }
}
