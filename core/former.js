// @ts-check
// The rules of a project whose key changed. Up to 0.9.2 the key came from the path as it was typed or noted; now it
// comes from the path as the disk spells it. Where the two differ, what was kept under the former key is copied to the
// present one, the project's own rules and those its agents share. The originals stay: another agent that isn't updated
// yet goes on with them, and what it adds comes along the next time.
import fs from 'node:fs';
import path from 'node:path';
import { FORMAT, ID_RE, copyKept, dirLock, newId, privateDir, writeChecked } from './store.js';
import { NOTE, joinedAt, lookAt } from './machine.js';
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

/** Copy what is kept under the former key and wasn't taken yet. @param {Project} project @param {string} data @returns {string[]} what couldn't be, to be told */
export function takeOver({ key, was }, data) {
  if (!was || was === key) return [];
  const old = path.join(data, 'projects', was), own = path.join(data, 'projects', key), shared = joinedAt(data, was);
  if (!shared && !isThere(old)) return [];
  /** @type {string[]} */
  const left = [];
  /** @param {string} dir @returns {string[]} */
  const list = (dir) => { try { return rulesIn(dir); } catch { left.push(dir); return []; } };
  // Once an agent shares a project's rules, those in its own folder are what they were that day, but for newer files.
  const note = path.join(old, 'memories', `${NOTE}.md`), since = isThere(note) ? Date.parse(String(writtenAt(note))) || 0 : null;
  if (since !== null && !shared) { const { bad } = lookAt(was); if (bad) left.push(bad); }
  const files = [...(shared ? list(path.join(shared.dir, 'memories')) : []), ...list(path.join(old, 'memories')).filter((f) => since === null || newer(f, since))];
  const to = joinedAt(data, key)?.dir || own;
  const taken = new Set([own, to].flatMap((d) => { const t = json(path.join(d, 'state', TAKEN)); return Array.isArray(t?.[was]) ? t[was] : []; }));
  const due = files.filter((f) => !taken.has(path.basename(f)));
  if (!due.length) return left;
  try {
    if ([old, own, to].some((d) => (json(path.join(d, 'project.json'))?.format || 0) > FORMAT)) throw new Error('kept by a newer version');
    dirLock(path.join(to, '.lock'), () => {
      const memories = path.join(to, 'memories'), first = !taken.size;
      privateDir(memories);
      for (const f of due) {
        const name = path.basename(f), at = path.join(memories, name);
        try {
          if (fs.lstatSync(f).isSymbolicLink()) throw new Error('a link');
          if (!isThere(at)) copyKept(f, at);
          else if (apart(f, at)) { const { meta, body } = parse(fs.readFileSync(f, 'utf8')), id = newId(); writeChecked(path.join(memories, `${id}.md`), serialize({ ...meta, id }, body), [], CERTAIN); }
          taken.add(name);
        } catch { left.push(f); }
      }
      if (first) { bringState(path.join(old, 'state'), path.join(own, 'state')); if (shared) bringState(path.join(shared.dir, 'state'), path.join(to, 'state')); }
      const file = path.join(to, 'state', TAKEN);
      writeChecked(file, JSON.stringify({ ...json(file), [was]: [...taken] }) + '\n', [], CERTAIN);
    });
  } catch { return [...new Set([...left, ...due])]; }
  return left;
}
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
