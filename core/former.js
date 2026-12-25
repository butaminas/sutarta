// @ts-check
// The rules of a project whose key changed. Up to 0.9.2 the key came from the path as it was typed or noted; now it
// comes from the path as the disk spells it. Where the two differ, what was kept under the former key is copied to the
// present one, the project's own rules and those its agents share. The originals stay: another agent that isn't updated
// yet goes on with them, and what it adds or ends there comes along the next time.
import fs from 'node:fs';
import path from 'node:path';
import { FORMAT, ID_RE, LOCKED, codeOf, copyKept, dirLock, messageOf, newId, privateDir, writeChecked } from './store.js';
import { NOTE, foldersOf, joinedAt, lookAt } from './machine.js';
import { parse, serialize } from './frontmatter.js';
import { CERTAIN } from './secrets.js';

/** @import { Project } from './types.js' */

const TAKEN = 'former-key.json';
/** @param {string} file @returns {any} */
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const isThere = (/** @type {string} */ p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
/** The files of rules in a folder; none where there is no folder. Throws when it can't be read. @param {string} dir @returns {string[]} */
const rulesIn = (dir) => { try { return fs.readdirSync(dir).filter((f) => f.endsWith('.md') && ID_RE.test(f.slice(0, -3)) && f !== `${NOTE}.md`).map((f) => path.join(dir, f)); } catch (e) { if (/** @type {NodeJS.ErrnoException} */ (e).code === 'ENOENT') return []; throw e; } };
/** Two rules, and not two states of one? (An id is a day and a random number.) @param {string} a @param {string} b */
function apart(a, b) {
  try { const [x, y] = [a, b].map((f) => parse(fs.readFileSync(f, 'utf8')).meta); return x.recorded_at !== y.recorded_at || x.kind !== y.kind; } catch { return false; }
}

/** A file that isn't at the present key yet. fix: what the person can do, '' when it settles by itself. busy: another process is at work there, so it may be there by now. @typedef {{ file: string, why: string, fix: string, busy?: boolean }} Left */
/** @param {unknown} e @param {string} to @returns {Omit<Left, 'file'>} */
function whyNot(e, to) {
  const code = codeOf(e), said = messageOf(e);
  if (said === LOCKED) return { why: "another session is working on this project's rules", fix: '', busy: true };
  if (said === NEWER) return { why: 'kept by a newer version of sutarta', fix: 'update sutarta' };
  if (said === LINK) return { why: 'it is a link', fix: 'put the file itself in its place' };
  const at = String(/** @type {NodeJS.ErrnoException} */ (e)?.path || to);
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') return { why: `sutarta has no access to ${at}, or can't write there`, fix: 'give your user access to it again' };
  return { why: said, fix: '' };
}
const NEWER = 'kept by a newer version', LINK = 'a link';

// What an agent that works on the rule changes in its file: with nothing else changed it is the rule that was copied.
const KEPT_COUNT = new Set(['format', 'status', 'ended_at', 'ended_by', 'ended_why', 'ended_host', 'state', 'active_since', 'breaches', 'breach_host', 'declined', 'placed']);
/** @param {import('./types.js').Memory} m */
const says = ({ meta, body }) => JSON.stringify([body.trim(), Object.entries(meta).filter(([k, v]) => !KEPT_COUNT.has(k) && v != null).sort(([a], [b]) => (a < b ? -1 : 1))]);
/** A rule that was copied and then ended under the former key, by an agent that isn't updated yet, is over here too. @param {string} from @param {string} at */
function endToo(from, at) {
  let a, b;
  try { [a, b] = [from, at].map((f) => parse(fs.readFileSync(f, 'utf8'))); } catch { return; }
  if (a.meta.status !== 'ended' || b.meta.status !== 'active' || says(a) !== says(b)) return;
  const ended = Object.fromEntries(Object.entries(a.meta).filter(([k]) => k === 'status' || k.startsWith('ended_')));
  writeChecked(at, serialize({ ...b.meta, ...ended }, b.body), [], CERTAIN);
}
/** @param {string} f */
const changedAt = (f) => { try { return fs.lstatSync(f).mtimeMs; } catch { return 0; } };

// A start waits this often (20 ms each) for another one's lock, and once: what isn't done is tried again.
const TRIES = 25;
let waited = false;

/** Copy what is kept under the former key and wasn't taken yet, and end what was ended there since. @param {Project} project @param {string} data @returns {Left[]} what couldn't be brought over yet, to be told */
export function takeOver({ key, was }, data) {
  if (!was || was === key) return [];
  const old = path.join(data, 'projects', was), own = path.join(data, 'projects', key), shared = joinedAt(data, was);
  if (!shared && !isThere(old)) return [];
  const to = joinedAt(data, key)?.dir || own, memories = path.join(to, 'memories');
  /** @type {Left[]} */
  const left = [];
  /** @param {string} dir @returns {string[]} */
  const list = (dir) => { try { return rulesIn(dir); } catch (e) { left.push({ file: dir, ...whyNot(e, dir) }); return []; } };
  // Once an agent shares a project's rules, those in its own folder are what they were that day, but for newer files.
  const note = path.join(old, 'memories', `${NOTE}.md`), since = isThere(note) ? Date.parse(String(writtenAt(note))) || 0 : null;
  if (since !== null && !shared) { const { bad } = lookAt(was); if (bad) left.push({ file: path.join(foldersOf(was)?.[2] || old, 'memories'), why: bad, fix: '' }); }
  /** By name; where both have one, the shared one counts. @type {Map<string, string>} */
  const files = new Map([...list(path.join(old, 'memories')).filter((f) => since === null || newer(f, since)), ...(shared ? list(path.join(shared.dir, 'memories')) : [])].map((f) => [path.basename(f), f]));
  const marks = [to, own].map((d) => path.join(d, 'state', TAKEN)).filter((f) => Array.isArray(json(f)?.[was]));
  const taken = new Set(marks.flatMap((f) => json(f)[was])), looked = marks.length ? changedAt(marks[0]) : 0;
  const due = [...files].filter(([name]) => !taken.has(name));
  // Only a file changed since the last look can have ended since; two seconds, for a clock that counts in whole ones.
  const again = [...files].filter(([name, f]) => taken.has(name) && changedAt(f) > looked - 2000 && isThere(path.join(memories, name)));
  if (!due.length && !again.length) return left;
  /** @param {string} name @param {string} f */
  const isHere = (name, f) => { const at = path.join(memories, name); return isThere(at) && !apart(f, at); };
  /** @param {string} name @param {string} f @param {unknown} e */
  const missing = (name, f, e) => { if (!isHere(name, f) && !isOver(f)) left.push({ file: f, ...whyNot(e, to) }); };
  try {
    if ([old, own, to].some((d) => (json(path.join(d, 'project.json'))?.format || 0) > FORMAT)) throw new Error(NEWER);
    dirLock(path.join(to, '.lock'), () => {
      privateDir(memories);
      for (const [name, f] of due) {
        const at = path.join(memories, name);
        try {
          if (fs.lstatSync(f).isSymbolicLink()) throw new Error(LINK);
          if (!isThere(at)) copyKept(f, at);
          else if (!apart(f, at)) endToo(f, at);
          else { const { meta, body } = parse(fs.readFileSync(f, 'utf8')), id = newId(); writeChecked(path.join(memories, `${id}.md`), serialize({ ...meta, id }, body), [], CERTAIN); }
          taken.add(name);
        } catch (e) { missing(name, f, e); }
      }
      for (const [name, f] of again) { const at = path.join(memories, name); if (!apart(f, at)) endToo(f, at); }
      if (!marks.length) { bringState(path.join(old, 'state'), path.join(own, 'state')); if (shared) bringState(path.join(shared.dir, 'state'), path.join(to, 'state')); }
      const file = path.join(to, 'state', TAKEN);
      if (due.some(([name]) => taken.has(name)) || again.some(([, f]) => changedAt(f) > looked)) writeChecked(file, JSON.stringify({ ...json(file), [was]: [...taken] }) + '\n', [], CERTAIN);
    }, { tries: waited ? 0 : TRIES });
  } catch (e) {
    if (messageOf(e) === LOCKED) waited = true;
    for (const [name, f] of due) if (!left.some((l) => l.file === f)) missing(name, f, e);
  }
  return left;
}
/** @param {string} file */
const isOver = (file) => { try { return parse(fs.readFileSync(file, 'utf8')).meta.status === 'ended'; } catch { return false; } };
/** When the note beside an agent's own rules was written. @param {string} file */
const writtenAt = (file) => { try { return parse(fs.readFileSync(file, 'utf8')).meta.recorded_at; } catch { return ''; } };
/** @param {string} f @param {number} since */
const newer = (f, since) => { try { return fs.lstatSync(f).mtimeMs > since; } catch { return true; } };
// What else is remembered of the project, where the present key has nothing yet; and the person's own changes to shared
// rules, each. The counts of the usage stats stay where they are: they are added up over all keys.
/** @param {string} from @param {string} to */
function bringState(from, to) {
  let names;
  try { names = fs.readdirSync(from).filter((f) => f.endsWith('.json') && f !== 'stats.json' && f !== TAKEN); } catch { return; }
  for (const f of names) {
    const [a, b] = [path.join(from, f), path.join(to, f)];
    try {
      privateDir(to);
      if (!isThere(b)) copyKept(a, b);
      else if (f === 'team-overlay.json') writeChecked(b, JSON.stringify({ ...json(a), ...json(b) }) + '\n', [], CERTAIN);
    } catch { /* it is worked out or asked again */ }
  }
}
