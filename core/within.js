// @ts-check
// The paths of a rule, as this project's rules are read: from its root. A person writes /ui/footer.html, ~/shop/ui/** or
// ../shop/ui/** too; what is in the project becomes the path from its root, and what isn't can't be covered by a rule here.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chainOf, realish } from './repos.js';

/** globs: as the rule keeps them; moved: those of them that were given in another way; no: why one can't be kept. @typedef {{ globs: string[], moved: string[], no: string }} FromHere */

/** The folder or file a pattern names before its first wildcard. A [ may stand in a name. @param {string} g */
const literal = (g) => { const at = g.search(/[*?{]/); return at < 0 ? g : g.slice(0, g.lastIndexOf('/', at) + 1); };
/** @param {string} root @param {string} abs @returns {string|null} */
function inside(root, abs) {
  const start = literal(abs), r = path.relative(realish(root), realish(start || '/'));
  if (r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r)) return null;
  return path.posix.join(r.split(path.sep).join('/'), abs.slice(start.length)).replace(/^\.$/, '**');
}

/** @param {string[]} globs @param {{ root: string, names?: string[], far?: boolean }} at names: this repo's in its shared space; far: the rule is for other repos too (--repos) @returns {FromHere} */
export function fromHere(globs, { root, names = [], far = false }) {
  /** @type {FromHere} */
  const out = { globs: [], moved: [], no: '' };
  const is = (/** @type {string[]} */ ...p) => fs.existsSync(path.join(...p));
  const keep = (/** @type {string} */ g) => { out.globs.push(g); };
  const move = (/** @type {string} */ g) => { keep(g); out.moved.push(g); };
  const never = (/** @type {string} */ why) => { out.no ||= why; };
  for (const g of globs) {
    const named = /^([a-z0-9._-]{1,40}):(.+)$/.exec(g), up = /(?:^|\/)\.\.(?:\/|$)/.test(g), home = /^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/.exec(g);
    if (named && !is(root, literal(g) || g)) {
      if (far) keep(g); else if (names.includes(named[1])) keep(named[2]);
      else never(`'${g}' is about a repo called ${named[1]}, and without --repos a rule is for this repo only. For that one: --repos ${named[1]}. Is it a path of this repo, leave out ${named[1]}:`);
      continue;
    }
    if (!up && !path.isAbsolute(g) && (!home || is(root, home[0]))) { keep(g); continue; }
    const abs = home ? path.join(os.homedir(), g.slice(home[0].length)) : path.resolve(root, g), mine = inside(root, abs);
    if (mine !== null) { move(mine); continue; }
    if (far && chainOf(realish(literal(abs))).length) { keep(home ? abs : g); continue; } // another repo's: route.js names it
    if (!up && !home) {
      // '/ui/footer.html' is meant from the project's root, unless there is such a path on this machine.
      const own = g.replace(/^\/+/, ''), start = literal(own), top = own.split('/')[0];
      if (is(root, start) || (!is('/', start) && (is(root, top) || !is('/', top)))) { move(own || '**'); continue; }
    }
    never(`'${g}' is outside this project (${root}), and a rule covers only what is in it, so it can't be held. Leave it out, and tell the person sutarta can't protect it${up && !far ? '; if it is in another repo that shares rules with this one, use --repos <its name>' : ''}`);
  }
  return out;
}
