// @ts-check
// Two spellings of one file. On most disks of macOS and Windows SRC/Footer.js is src/footer.js, and on macOS é is one
// name whether it is written as one character or as two; on Linux these are two files. Every path that is compared
// with a rule goes through here. What counts is what the disk does at that place, not the name of the system: it is
// asked, and only when another spelling would make a path meet a rule, so a path that meets none costs nothing.
import fs from 'node:fs';
import path from 'node:path';

/** The real path of p, with links followed and each name as the disk has it, also when p or its end doesn't exist yet. @param {string} p */
export function realPath(p) {
  let cur = path.resolve(p);
  /** @type {string[]} */
  const rest = [];
  for (;;) {
    // .native: the other one gives the names back as they were typed.
    try { return path.join(fs.realpathSync.native(cur), ...rest.reverse()); } catch { /* not there yet */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.push(path.basename(cur));
    cur = up;
  }
}

/** A name as it is compared. @typedef {(name: string) => string} Spelling */
/** @type {Spelling} */
const exact = (s) => s;
// By way of upper case, which makes one of what a disk takes for one (ẞ, ß and ss; σ and ς). The ı without a dot is a letter of its own.
/** @type {Spelling} */
const oneCase = (s) => (/^[\x00-\x7f]*$/.test(s) ? s.toLowerCase() : s.split('ı').map((x) => x.toLowerCase().toUpperCase().toLowerCase()).join('ı').replace(/ς/g, 'σ'));
/** @type {Spelling} */
const oneForm = (s) => s.normalize('NFC');
/** @type {Spelling} */
const loose = (s) => oneForm(oneCase(s.normalize('NFD')));

/** @param {string} p */
const statOf = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
/** @type {Spelling} */
const otherCase = (s) => s.replace(/[a-z]+|[A-Z]+/g, (x) => (x < 'a' ? x.toLowerCase() : x.toUpperCase()));
/** @type {Spelling} */
const otherForm = (s) => (s.normalize('NFC') === s ? s.normalize('NFD') : s.normalize('NFC'));


/** Whether names that differ in case, or in the form of an accented letter, are one; null: nothing there tells. @typedef {{ cases: boolean|null, forms: boolean|null }} Loose */
/** Does the disk find this name in the folder under its other spelling too? null: it has none, or isn't there. @param {string} dir @param {string} name @param {Spelling} other */
function alsoAs(dir, name, other) {
  const as = other(name), one = as === name ? null : statOf(path.join(dir, name));
  if (!one) return null;
  const two = statOf(path.join(dir, as));
  return !!two && two.dev === one.dev && two.ino === one.ino;
}
// Asked once for each folder: a commit of thousands of files asks about a few.
/** @type {Map<string, Loose & { above?: Loose }>} */
const known = new Map();
/** How the disk takes the names in this folder, asked by this one (or by the folder's own name). @param {string} dir @param {string} [name] @returns {Loose} */
function inside(dir, name) {
  const had = known.get(dir), k = had || { cases: null, forms: null };
  if (!had) { if (known.size > 5000) known.clear(); known.set(dir, k); }
  const ask = (/** @type {string} */ n) => { k.cases ??= alsoAs(dir, n, otherCase); k.forms ??= alsoAs(dir, n, otherForm); };
  if (name) ask(name);
  if ((k.cases === null || k.forms === null) && !k.above) {
    const up = path.dirname(dir);
    k.above = { cases: null, forms: null };
    if (up !== dir && statOf(up)?.dev === statOf(dir)?.dev) k.above = inside(up, path.basename(dir));
    else { // another disk begins here, and the folder's own name is on the one above: a name in it tells
      ask('.git');
      if (k.cases === null) { try { for (const n of fs.readdirSync(dir)) { ask(n); if (k.cases !== null) break; } } catch { /* can't be told */ } }
    }
  }
  return { cases: k.cases ?? k.above?.cases ?? null, forms: k.forms ?? k.above?.forms ?? null };
}

/** How names are compared at this place (a folder: in it): two that the disk takes for one come out the same. @param {string} abs @returns {Spelling} */
export function spellingAt(abs) {
  let at = path.resolve(abs), s = statOf(at);
  while (!s && at !== path.dirname(at)) { at = path.dirname(at); s = statOf(at); }
  const { cases, forms: f } = s?.isDirectory() ? inside(at) : inside(path.dirname(at), path.basename(at));
  // With no accented name on the way there is nothing to ask about, and macOS does it on every disk of its own.
  const forms = f ?? process.platform === 'darwin';
  return cases && forms ? loose : cases ? oneCase : forms ? oneForm : exact;
}
/** Does it take two cases of a name for one? @param {Spelling} as */
export const foldsCase = (as) => as('A') === 'a';
/** And the two forms of an accented letter? @param {Spelling} as */
export const foldsForm = (as) => as('e\u0301') !== 'e\u0301';

/** Does this hold of two names as they are written, or of the names the disk at abs takes them for? @param {string} abs @param {string} a @param {string} b @param {(a: string, b: string) => boolean} test */
export function meets(abs, a, b, test) {
  if (test(a, b)) return true;
  if (!test(loose(a), loose(b))) return false;
  const as = spellingAt(abs);
  return test(as(a), as(b));
}

/** The path as the disk spells it; one that is another path (through a link), or not there, as it is. @param {string} abs */
export function asSpelled(abs) {
  const real = realPath(abs);
  return real !== abs && loose(real) === loose(abs) ? real : abs;
}
