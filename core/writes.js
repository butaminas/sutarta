// @ts-check
// Where a program puts what it writes, as its arguments say: one reading, for holds and blocks (bashWrites in rules.js)
// and for the guard on sutarta's own files (writesInto in guards.js). It reads plain commands and is no shell (ADR 8).
import path from 'node:path';

const WRITERS = /^(?:tee|rm|mv|cp|scp|ditto|touch|mkdir|ln|chmod|truncate|dd|install|rsync|unlink)$/;
const COPIES = /^(?:cp|scp|ditto|install|rsync|ln|mv)$/, TAR = /^(?:bsd|g)?tar$/;
// Programs find may start for what it finds, that can change it: code isn't read here.
const CODE = /^(?:(?:ba|z|da|k)?sh|python[\d.]*|node|perl|ruby)$/;
/** What an option is given: -d x, -dx, --dir x, --dir=x; also as the last of several letters (-sLo x). @param {string[]} args @param {string} letter @param {string} long @returns {string|undefined} */
function given(args, letter, long) {
  for (const [i, w] of args.entries()) {
    if (long && w.startsWith(`--${long}=`)) return w.slice(long.length + 3);
    if ((long && w === `--${long}`) || (letter && new RegExp(`^-[A-Za-z]*${letter}$`).test(w))) return args[i + 1];
    if (letter && w.startsWith(`-${letter}`)) return w.slice(2);
  }
}

/**
 * Two readings of the same arguments, as the two askers may be wrong in different ways.
 * The guard's, where a doubt counts as a write: files, under these names (one may be a pattern); trees, a whole folder's
 * content, or an archive's, lands in these.
 * A hold's, where only what the line says counts: sure, these are written; lands, what is in the folder `from` goes into
 * `to` (fresh: only what isn't there yet; all: if its names can't be read, anything in `to` counts), or something not named in the line does (no `from`); gone, these aren't there after it.
 * @typedef {{ files: string[], trees: string[], sure: string[], lands: { from?: string, to: string, fresh?: boolean, all?: boolean }[], gone: string[] }} Written
 */
/** @type {(files: string[], trees?: string[], sure?: string[], lands?: Written['lands'], gone?: string[]) => Written} */
const wrote = (files, trees = [], sure = files, lands = [], gone = []) => ({ files, trees, sure, lands, gone });

/**
 * Does this chmod take from the owner the right to read, or to enter a folder? Any other leaves things working.
 * @param {string[]} args @param {(w: string) => boolean} isDir
 */
export function closes(args, isDir) {
  if (args.some((w) => w.startsWith('--ref'))) return true;
  const [mode = '', ...files] = args.filter((w) => !/^-(?:[RfvchHLPE]+$|-)/.test(w)), dir = args.some((w) => /^-[fvchHLPE]*R/.test(w)) || files.some((w) => isDir(w));
  if (/^[0-7]+$/.test(mode)) { const owner = Number(mode.padStart(3, '0').at(-3)); return !(owner & 4) || (dir && !(owner & 1)); }
  return !mode.split(',').every((part) => {
    const m = /^([ugoa]*)((?:[-+=][rwxXst]*)+)$/.exec(part);
    if (!m || (m[1] && !/[ua]/.test(m[1]))) return !!m;
    return [...m[2].matchAll(/([-+=])([rwxXst]*)/g)].every(([, does, what]) => does === '+' || (does === '-' ? !/r/.test(what) && !(dir && /x/.test(what)) : /r/.test(what) && (!dir || /x/i.test(what))));
  });
}

/** null: it isn't known to write any. isDir: is this a folder; noLink: and not a link to one. @param {string} name @param {string[]} args @param {(w: string, noLink?: boolean) => boolean} [isDir] @returns {Written|null} */
export function writtenBy(name, args, isDir = () => true) {
  const has = (/** @type {RegExp} */ re) => args.some((w) => re.test(w)), plain = args.filter((w) => !w.startsWith('-'));
  const under = (/** @type {string} */ dir, /** @type {string} */ from) => `${dir}/${path.basename(from.replace(/^[^/]*:(?!\/\/)/, '').replace(/[?#].*$/, (m) => (/:\/\//.test(from) ? '' : m)))}`;
  if (name === 'dd') return wrote(args.flatMap((w) => (w.startsWith('of=') ? [w.slice(3)] : [])));
  if (/^python[\d.]*$/.test(name) && args[0] === '-m' && args[1] === 'json.tool') { // json.tool [in [out]]
    const io = args.slice(2).filter((w, i, all) => (!w.startsWith('-') || w === '-') && all[i - 1] !== '--indent');
    return wrote(io.slice(1));
  }
  if (name === 'curl' || name === 'wget') {
    const dir = (name === 'curl' ? given(args, '', 'output-dir') : given(args, 'P', 'directory-prefix')) || '.', to = name === 'curl' ? given(args, 'o', 'output') : given(args, 'O', 'output-document');
    const named = name === 'wget' ? !to : has(/^-[A-Za-z]*O|^--remote-name/);
    // A name taken from an address: not from another option's value (-H 'Accept: a/b'), nor for -XPOST or wget -qO-.
    const byName = name === 'wget' ? !to && !has(/^-[A-Za-z]*O-$|^--spider$/) : has(/^-[^-XHduAebFomT]*O|^--remote-name/);
    const urls = plain.filter((w) => /:\/\//.test(w)), from = urls.length ? urls : plain.slice(-1);
    return wrote([...(to ? [to, `${dir}/${to}`] : []), ...(named ? plain.map((w) => under(dir, w)) : [])], [], [...(to && to !== '-' ? [name === 'wget' || path.isAbsolute(to) ? to : `${dir}/${to}`] : []), ...(byName ? from.map((w) => under(dir, w)) : [])]);
  }
  if (TAR.test(name)) {
    const as = args.map((w, i) => (i || w.startsWith('-') ? w : `-${w}`)), does = (/** @type {RegExp} */ re) => as.some((w) => re.test(w));
    const from = given(as, 'C', 'directory') || '.', archive = given(as, 'f', 'file');
    // --remove-files, also shortened: what it packs is deleted.
    if (does(/^--rem/)) return wrote(as.filter((w) => !w.startsWith('-')).flatMap((w) => [w, `${from}/${w}`]));
    if (does(/^-[A-Za-z]*x|^--(?:extract|get)$/)) {
      const shown = does(/^-[xvzjJkp]*O[xvzjJkpf]*$|^--to-stdout$/); // to the screen
      const some = as.filter((w, i) => !w.startsWith('-') && w !== archive && !(/^(?:-C|--directory)$/.test(as[i - 1] || '')));
      // Names after the archive: only these. An option that changes names, or takes a value, leaves them unknown.
      return wrote([], [from], [], shown ? [] : into(from, does(/^--(?!extract$|get$|directory|file|verbose$)|^-[A-Za-z]*[TXsbKNHV]/) ? [] : some));
    }
    const lists = [given(as, 'g', 'listed-incremental'), given(as, '', 'index-file')].flatMap((w) => w || []); // written next to the archive
    return wrote(does(/^-[A-Za-z]*[cru]|^--(?:create|append|update)$/) ? [archive || '', ...lists] : lists);
  }
  if (name === 'find') {
    const at = args.findIndex((w) => /^(?:-[^HLP]|[(!])/.test(w)), starts = args.slice(0, at < 0 ? undefined : at).filter((w) => !/^-[HLP]$/.test(w));
    const changes = args.some((w, i) => {
      if (!/^-(?:exec|ok)(?:dir)?$/.test(w)) return w === '-delete';
      const run = args.slice(i + 1).filter((x) => !/^(?:env|sudo|nice|command|nohup)$/.test(x)), program = path.basename(run[0] || '');
      if (program === 'chmod') { const end = run.findIndex((x) => x === ';' || x === '+'); return closes(run.slice(1, end < 0 ? undefined : end), () => true); }
      return WRITERS.test(program) || CODE.test(program) || (program === 'sed' && run.some((x) => /^(?:-\w*i|--in-place)/.test(x)));
    });
    return wrote(changes ? (starts.length ? starts : ['.']) : []);
  }
  if (name === 'unzip') {
    if (has(/^-[A-Za-z]*[lptvzZ]/)) return wrote([]);
    const to = given(args, 'd', '') || '.', some = args.filter((w, i) => !w.startsWith('-') && !/^-[A-Za-z]*d$/.test(args[i - 1] || '')).slice(1);
    return wrote([], [to], [], into(to, has(/^-[A-Za-z]*[xj]/) ? [] : some));
  }
  if (!WRITERS.test(name) && !(/^(?:sed|perl)$/.test(name) && has(/^(?:-\w*i|--in-place)/))) return null;
  if (name === 'chmod') return wrote(closes(args, isDir) ? args : [], [], args);
  if (!COPIES.test(name)) return wrote(args.flatMap((w) => [w, w.replace(/^[\w-]+=/, '')]));
  const dir = /^(?:cp|mv|ln|install)$/.test(name) ? given(args, 't', 'target-directory') : undefined;
  const words = args.filter((w, i) => !w.startsWith('-') && !(name === 'rsync' && /^(?:-e|-f|--(?:rsh|filter|exclude|include|exclude-from|include-from|files-from))$/.test(args[i - 1] || '')));
  const to = dir ?? (name === 'ln' && words.length === 1 ? '.' : words[words.length - 1]);
  if (!to) return wrote([]);
  const from = dir ? words.filter((w) => w !== dir) : words.length > 1 ? words.slice(0, -1) : words[0] === to ? [] : words;
  const files = [to, ...from.map((w) => under(to, w)), ...(name === 'mv' ? from : [])];
  // A folder goes along whole: under its own name, or what is in it (x/, x/., and always when the target isn't there yet).
  const whole = name !== 'install' && (!/^(?:cp|scp|rsync)$/.test(name) || has(/^-[A-Za-z]*[rRa]|^--(?:recursive|archive)$/));
  const asName = has(/^-[A-Za-z]*T|^--no-target-directory$/), spills = name === 'ditto' || !isDir(to) || asName;
  const spilled = (/** @type {string} */ w) => spills || /(?:^|\/)\.{1,2}\/?$/.test(w) || (/\/$/.test(w) && name !== 'mv');
  const trees = whole ? from.map((w) => (spilled(w) ? to : under(to, w))) : [];

  // What a hold is asked about. rsync -n only shows; with a filter, which files isn't known.
  if (name === 'rsync' && has(/^-[A-Za-z]*n|^--dry-run$/)) return wrote(files, trees, []);
  const gone = name === 'mv' || has(/^--remove-source-files$/) ? from : [];
  if (/^(?:scp|rsync)$/.test(name) && /^[^/]+:/.test(to)) return wrote(files, trees, [...gone]); // to another machine
  if (name === 'ditto' && has(/^-[A-Za-z]*x/)) return wrote(files, trees, [], into(to));
  const some = name === 'rsync' && has(/^-[A-Za-z]*[fFC]|^--(?:filter|exclude|include|files-from|cvs-exclude|existing)/);
  const fresh = has(name === 'rsync' ? /^--ignore-existing$/ : /^-[A-Za-z]*n|^--no-clobber$/);
  const inDir = !(asName && /^(?:cp|mv|ln|install)$/.test(name)) && (dir !== undefined || /\/$/.test(to) || isDir(to, (name === 'ln' && has(/^-[A-Za-z]*[nh]|^--no-dereference$/)) || (name === 'mv' && has(/^-[A-Za-z]*h/))));
  /** @type {string[]} */
  const sure = [...gone];
  /** @type {Written['lands']} */
  const lands = [];
  if (!from.length && !inDir) sure.push(to);
  for (const w of from) {
    const at = inDir ? under(to, w) : to, folder = whole && name !== 'ln' && (isDir(w, name === 'mv') || (/\/\.?$/.test(w)));
    if (!folder) { if (name !== 'rsync' || whole || has(/^--|^-[A-Za-z]*d/) || !isDir(w)) sure.push(at); continue; } // rsync leaves a folder out without -r
    // GNU cp puts x/ there under its own name, the one on macOS what is in it.
    const open = inDir && spilled(w) && !(name === 'cp' && process.platform === 'linux' && !/(?:^|\/)\.{1,2}\/?$/.test(w));
    lands.push({ ...(some ? {} : { from: w }), to: open ? to : at, ...(fresh ? { fresh } : {}), ...(!open || /(?:^|\/)\.{1,2}\/?$/.test(w) ? { all: true } : {}) }); // all: a folder over one of its own name, or x/.
    if (!some && has(/^--del/)) sure.push(`${open ? to : at}/`); // rsync: what isn't in the folder it comes from is deleted
  }
  return wrote(files, trees, sure, lands, name === 'mv' && !fresh ? from : []);
}
/** What an archive puts in a folder: these names, or any. @param {string} dir @param {string[]} [names] @returns {Written['lands']} */
const into = (dir, names = []) => (names.length && !names.some((w) => /[*?[]/.test(w)) ? names.map((w) => ({ to: `${dir}/${w}` })) : [{ to: dir }]);

// The files a patch in the text of a line changes, in the form of the program apply_patch.
/** @param {string} text */
export const patched = (text) => [...text.matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+?)[ \t\r]*$/gm)].map((m) => m[1]);
