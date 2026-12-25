// @ts-check
// A block on a command whose --paths are submodules and nothing else is not about the other submodules. Whether a line
// plainly runs in one of those, and nowhere else, is told here: from its words alone, by a short list of what is
// known to stay there. Anything else (a variable, eval, xargs, a git option that names another folder, a script that
// leaves its folder) is no, and the command is stopped as in any other repo inside this one.
import fs from 'node:fs';
import path from 'node:path';
import { chainOf, gitlinks, realish } from './repos.js';
import { partsOf } from './route.js';
import { expand, scriptName } from './shell.js';
import { inlineCode, onlyShows, readsOnly, runOf, runsText, setsSpecial, strictParts } from './strict.js';

const KEYWORD = /^(?:if|then|elif|else|fi|do|done|while|until|for|case|esac|select|function|time|!|\{|\})$/;
// Words that make a command run, or act, somewhere else.
const LEADS_AWAY = /^(?:-exec(?:dir)?|-ok(?:dir)?|submodule|worktree|foreach|--recurse-submodules.*|--git-dir.*|--work-tree.*|--namespace.*|--super-prefix.*|--separate-git-dir.*|--exec-path.*|--config-env.*)$/;
const RUNNERS = /^(?:eval|exec|source|\.|xargs|env|sudo|doas|command|builtin|nohup|nice|time|timeout|parallel|find|fd|ssh|su|chroot|pushd|popd|cd|docker|podman|(?:ba|z|da|k|fi|c|tc)?sh)$/;

const isDir = (/** @type {string} */ p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const folder = (/** @type {string} */ glob) => glob.trim().replace(/^\.\//, '').replace(/\/(?:\*\*(?:\/\*)?)?$/, '');
/** Can these words lead out of the submodule `home`, run from `dir` in it? names: how the blocked folders are called. @param {string[]} argv @param {string} dir @param {string} home @param {RegExp} names */
function leads(argv, dir, home, names) {
  if (RUNNERS.test(path.basename(argv[0] || ''))) return true;
  return argv.some((w) => {
    if (LEADS_AWAY.test(w) || names.test(w) || /[$`~]/.test(w) || /GIT_/i.test(w)) return true;
    // Each piece that may be a path (--prefix=x, core.x=y, -Cx): inside, also through a link.
    return w.split(/[=:,;\s]+/).flatMap((p) => [p, p.replace(/^-+[A-Za-z]/, '')]).some((p) => {
      if (!p) return false;
      if (/(?:^|\/)\.\.(?:\/|$)/.test(p)) return true;
      const at = realish(path.resolve(dir, p));
      return at !== home && !at.startsWith(home + path.sep);
    });
  });
}

/**
 * Does this line plainly run in one other submodule of the repo at `root`, and nowhere else? line, cwd: as it was typed, and
 * where. paths: the block's. hits: is this one of the block's commands, there?
 * @param {{ line: string, cwd: string, root: string, paths: string[], hits: (text: string, dir: string) => boolean }} at
 */
export function plainlyElsewhere({ line, cwd, root, paths, hits }) {
  try {
    if (!paths.length || /[()]|\|\||(?:^|[^&>])&(?![&>\d])/.test(line)) return false;
    const parts = strictParts(line), runs = parts?.map(runOf);
    if (!parts || !runs || parts.some((p) => p.out.length || p.words.some((w) => w.live) || KEYWORD.test(p.words[0]?.raw || ''))) return false;
    if (runs.some((r) => r.wrapped || r.sets.length || !r.words.length || runsText(r) || setsSpecial(r))) return false;
    // Out of the folder it is in, or into somebody's home: also in what an option is given, as typed.
    if (parts.some((p) => p.words.some((w) => /~|(?:^|[\/=:,])\.\.(?:\/|$)|^-+\w\.\.(?:\/|$)/.test(w.text)))) return false;
    // One cd at most, before everything else, that is over when the next command starts.
    let at = realish(cwd), rest = runs;
    if (runs[0].name === 'cd') {
      if (runs[0].words.length !== 2 || /^[-~]/.test(runs[0].words[1].text) || !/^\s*cd\s+(?:'[^'\n]*'|"[^"\n]*"|[^\s;&|'"\\]+)[ \t]*(?:&&|;|\n)/.test(line)) return false;
      at = realish(path.resolve(cwd, runs[0].words[1].text)); rest = runs.slice(1);
      if (!isDir(at)) return false; // it fails, and the rest may run where the line began
    }
    if (!rest.length || rest.some((r) => r.name === 'cd')) return false;
    // Where everything runs, as the folders of the line are read elsewhere too.
    const top = realish(root), all = partsOf(line.replace(/ 2>&1(?=[\s|;]|$)/g, ''), cwd), homes = new Set(all.map((p) => chainOf(realish(p.dir))[0] || ''));
    if (homes.size !== 1 || all.length !== rest.length || all.some((p) => p.every || !isDir(p.dir))) return false;
    const home = [...homes][0], links = gitlinks(top).map((d) => realish(path.join(top, d)));
    const blocked = paths.map((g) => realish(path.join(top, folder(g))));
    if (!links.includes(home) || paths.some((g, i) => /[*?{[]/.test(folder(g)) || !links.includes(blocked[i]))) return false;
    if (blocked.some((b) => home === b || home.startsWith(b + path.sep))) return false;
    const called = [...new Set([...blocked, ...paths.map(folder)].map((b) => path.basename(b)))].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const names = new RegExp(`(?:^|[^\\w-])(?:${called.join('|')})(?![\\w-])`, 'i');
    if (names.test(line)) return false;
    // -C and --prefix are read by partsOf, from the folder the line is in: that has to be inside, too, or be the way in.
    return all.every(({ dir, text }, i) => {
      const argv = strictParts(text)?.map(runOf)[0]?.words.map((w) => w.text) || [], inside = realish(dir), run = rest[i];
      if (!argv.length || (at !== inside && at !== top && !`${at}/`.startsWith(`${home}/`))) return false;
      if (leads(argv, inside, home, names)) return false;
      if (argv[0] === 'git' && /^-/.test(argv[1] || '') && !/^(?:--no-pager|-P|--no-optional-locks)$/.test(argv[1])) return false;
      if (!hits(text, inside)) return onlyShows(argv) && (argv[0] !== 'git' || readsOnly(argv));
      // The command itself; a script of a package, or the one npm runs before or after it, may leave its folder.
      const script = scriptName(argv), around = script ? ['pre', 'post'].flatMap((x) => expand(`npm run ${x}${script}`, inside).slice(1)) : [];
      return !inlineCode(run) && [...expand(text, inside).slice(1), ...around].every((c) => !leads(c.argv, inside, home, names) && !names.test(c.text || '') && !/[$`()]|GIT_|\.\.(?:\/|\s|$)/.test(c.text || ''));
    });
  } catch { return false; }
}
