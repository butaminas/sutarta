// @ts-check
// Rules that can't be read are not the same as no rules: a data folder that is closed to the person, or has a file in
// its place, and a rule's file that is damaged. Said at every session start, to the person and the agent, and by the
// commands that would otherwise answer that nothing is recorded.
import fs from 'node:fs';
import path from 'node:path';
import { oneLine, teamConfig } from './team.js';
import { transportFor } from './transports/index.js';

/** @import { Store } from './store.js' */

const P = 'sutarta: ';
/** @param {unknown} e */
const codeOf = (e) => String(/** @type {NodeJS.ErrnoException} */ (e)?.code || e);

/** Why the files in this folder can't be read, or ''. One that isn't there yet is none. @param {string} dir */
export function closed(dir) {
  let code = '';
  try { fs.readdirSync(dir); return ''; } catch (e) { code = codeOf(e); }
  // What is in the way: the folder itself, or the nearest one above it that can still be seen.
  for (let at = dir; ; at = path.dirname(at)) {
    let s;
    try { s = fs.statSync(at); } catch {
      // A link to a disk that isn't there is no folder yet to be made.
      try { if (fs.lstatSync(at).isSymbolicLink()) return `${at} is a link to a folder that isn't there`; } catch { /* nothing here: look above */ }
      if (at === path.dirname(at)) return '';
      continue;
    }
    if (!s.isDirectory()) return `${at} is a file, not a folder`;
    if (code === 'ENOENT') return '';
    return `${at} ${code === 'EACCES' || code === 'EPERM' ? "is closed to this user: its permissions don't let it be read" : `can't be read (${code})`}`;
  }
}

/** The shared spaces of which it can't be told whether this project is in them. @param {Store} store @returns {string[]} */
function closedSpaces(store) {
  const cfg = teamConfig(store.env, { dataRoot: store.data });
  if (!cfg || cfg.error !== undefined) return [];
  return (cfg.teams || []).flatMap((t) => {
    try {
      const { dir } = transportFor(t, store.data), list = path.join(dir, 'repos.json');
      let why = closed(dir);
      if (!why && fs.existsSync(list)) {
        try { const m = JSON.parse(fs.readFileSync(list, 'utf8')); if (!m || typeof m !== 'object') throw new SyntaxError(); }
        catch (e) { why = e instanceof SyntaxError ? `${list} is damaged` : `${list} can't be read (${codeOf(e)})`; }
      }
      return why ? [`the shared space ${oneLine(t.url, 120)} can't be read, so none of its rules can be checked: ${oneLine(why, 400)}`] : [];
    } catch { return []; }
  });
}

/** What can't be read of a project's rules, a sentence for each, or []. @param {Store} store @returns {string[]} */
export function damage(store) {
  return [...closedSpaces(store), ...[{ store, name: '' }, ...store.rooms.map((r) => ({ store: r.store, name: r.url }))].flatMap(({ store: s, name }) => {
    const why = closed(s.memDir), of = name ? `the shared space ${oneLine(name, 120)}` : 'this project';
    if (why) return [`the rules of ${of} can't be read, so none of them can be checked and holds and blocks stop nothing: ${oneLine(why, 400)}`];
    const all = s.scan('all'), bad = s.unread();
    if (!bad.length) return [];
    const was = bad.map((f) => ({ f, m: all.find((i) => i.f === f) })), kept = was.filter((x) => x.m), lost = was.filter((x) => !x.m);
    const files = (/** @type {{ f: string }[]} */ l) => `${l.slice(0, 5).map((x) => path.join(s.memDir, x.f)).join(', ')}${l.length > 5 ? ` and ${l.length - 5} more` : ''}`;
    return [
      ...(kept.length ? [`the file of ${kept.length > 1 ? `${kept.length} rules` : 'a rule'} of ${of} is damaged or closed, so what was last read of it still holds: ${files(kept)}`] : []),
      ...(lost.length ? [`the file of ${lost.length > 1 ? `${lost.length} rules` : 'a rule'} of ${of} is damaged or closed, so it isn't known what it says, and it stops nothing: ${files(lost)}`] : []),
    ];
  })];
}
/** The same for the person and the agent, or ''. @param {Store} store */
export function damageLine(store) {
  const all = damage(store);
  return all.length ? `${all.map((x) => P + x).join('.\n')}. Until the person puts that right (or deletes a rule's damaged file), don't take it that there is no rule: tell them so before you change anything.` : '';
}
