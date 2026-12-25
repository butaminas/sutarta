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
// Upper case first: it makes one of what a disk takes for one (ß and ss, σ and ς). The ı without a dot is a letter of its own.
/** @type {Spelling} */
const oneCase = (s) => (/^[\x00-\x7f]*$/.test(s) ? s.toLowerCase() : s.split('ı').map((x) => x.toUpperCase().toLowerCase()).join('ı').replace(/ς/g, 'σ'));
/** @type {Spelling} */
const oneForm = (s) => s.normalize('NFC');
/** @type {Spelling} */
const loose = (s) => oneForm(oneCase(s.normalize('NFD')));

/** @param {string} p */
const idOf = (p) => { try { const s = fs.lstatSync(p); return `${s.dev}:${s.ino}`; } catch { return null; } };
// Does the disk find the nearest thing there is under another spelling too? null: no name on the way has one.
/** @param {string} abs @param {Spelling} other */
function alsoAs(abs, other) {
  for (let p = path.resolve(abs); p !== path.dirname(p); p = path.dirname(p)) {
    const name = path.basename(p), as = other(name), id = as === name ? null : idOf(p);
    if (id) return idOf(path.join(path.dirname(p), as)) === id;
  }
  return null;
}
/** @type {Spelling} */
const otherCase = (s) => s.replace(/[a-z]+|[A-Z]+/g, (x) => (x < 'a' ? x.toLowerCase() : x.toUpperCase()));
/** @type {Spelling} */
const otherForm = (s) => (s.normalize('NFC') === s ? s.normalize('NFD') : s.normalize('NFC'));

/** How names are compared at this place: two that the disk takes for one come out the same. @param {string} abs @returns {Spelling} */
export function spellingAt(abs) {
  const cases = alsoAs(abs, otherCase) === true;
  // With no accented name on the way there is nothing to ask about, and macOS does it on every disk of its own.
  const forms = alsoAs(abs, otherForm) ?? process.platform === 'darwin';
  return cases && forms ? loose : cases ? oneCase : forms ? oneForm : exact;
}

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
