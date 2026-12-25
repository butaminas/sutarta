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

/** Why something can't be read, and what the person can do about it. @typedef {{ why: string, fix: string }} Closed */
const ACCESS = 'give your user access to it again';
/** @param {string} at @param {string} code @returns {Closed} */
const denied = (at, code) => (code === 'EACCES' || code === 'EPERM'
  ? { why: `${at} is closed to this user: its permissions don't let it be read`, fix: ACCESS }
  : { why: `${at} can't be read (${code})`, fix: 'check the disk it is on' });

/** Why the files in this folder can't be read, or null. One that isn't there yet is none. @param {string} dir @returns {Closed|null} */
export function closed(dir) {
  let code = '';
  try { fs.readdirSync(dir); return null; } catch (e) { code = codeOf(e); }
  // What is in the way: the folder itself, or the nearest one above it that can still be seen.
  for (let at = dir; ; at = path.dirname(at)) {
    let s;
    try { s = fs.statSync(at); } catch {
      // A link to a disk that isn't there is no folder yet to be made.
      try { if (fs.lstatSync(at).isSymbolicLink()) return { why: `${at} is a link to a folder that isn't there`, fix: 'connect the disk it leads to, or correct the link' }; } catch { /* nothing here: look above */ }
      if (at === path.dirname(at)) return null;
      continue;
    }
    if (!s.isDirectory()) return { why: `${at} is a file, not a folder`, fix: 'move that file away and put the folder back in its place' };
    return code === 'ENOENT' ? null : denied(at, code);
  }
}

/** One thing that can't be read, in the words for the agent and for the person. @typedef {{ agent: string, person: string }} Said */
/** The shared spaces of which it can't be told whether this project is in them. @param {Store} store @returns {Said[]} */
function closedSpaces(store) {
  const cfg = teamConfig(store.env, { dataRoot: store.data });
  if (!cfg || cfg.error !== undefined) return [];
  return (cfg.teams || []).flatMap((t) => {
    try {
      const { dir } = transportFor(t, store.data), list = path.join(dir, 'repos.json');
      let shut = closed(dir);
      if (!shut && fs.existsSync(list)) {
        try { const m = JSON.parse(fs.readFileSync(list, 'utf8')); if (!m || typeof m !== 'object') throw new SyntaxError(); }
        catch (e) { shut = e instanceof SyntaxError ? { why: `${list} is damaged`, fix: 'repair that file or bring back an earlier version of it' } : denied(list, codeOf(e)); }
      }
      const url = oneLine(t.url, 120), why = shut && oneLine(shut.why, 400);
      return shut ? [{
        agent: `the shared space ${url} can't be read, so none of its rules can be checked: ${why}`,
        person: `sutarta can't read the shared space ${url}: ${why}. No hold or block kept there stops anything now. What you can do: ${shut.fix}.`,
      }] : [];
    } catch { return []; }
  });
}

/** What can't be read of a project's rules. @param {Store} store @returns {Said[]} */
function damage(store) {
  return [...closedSpaces(store), ...[{ store, name: '' }, ...store.rooms.map((r) => ({ store: r.store, name: r.url }))].flatMap(({ store: s, name }) => {
    const shut = closed(s.memDir), of = name ? `the shared space ${oneLine(name, 120)}` : 'this project';
    if (shut) {
      const why = oneLine(shut.why, 400);
      return [{
        agent: `the rules of ${of} can't be read, so none of them can be checked and holds and blocks stop nothing: ${why}`,
        person: `sutarta can't read the rules of ${of}: ${why}. No hold or block of ${of} stops anything now. What you can do: ${shut.fix}.`,
      }];
    }
    const all = s.scan('all'), bad = [...s.unread(), ...s.left];
    if (!bad.length) return [];
    // One that had ended stops nothing, readable or not: nothing to tell.
    const was = bad.map((f) => ({ f, m: all.find((i) => i.f === f) })).filter((x) => !x.m || x.m.meta.status === 'active');
    return [was.filter((x) => x.m), was.filter((x) => !x.m)].flatMap((l, lost) => {
      if (!l.length) return [];
      const files = `${l.slice(0, 5).map((x) => path.resolve(s.memDir, x.f)).join(', ')}${l.length > 5 ? ` and ${l.length - 5} more` : ''}`, many = l.length > 1;
      const file = `${many ? 'files' : 'file'} of ${many ? `${l.length} rules` : 'a rule'} of ${of}`;
      return [{
        agent: `the file of ${many ? `${l.length} rules` : 'a rule'} of ${of} is damaged or closed, so ${lost ? "it isn't known what it says, and it stops nothing" : 'what was last read of it still holds'}: ${files}`,
        person: `sutarta can't read the ${file}: ${files} (damaged, or closed to you). ${lost
          ? `What ${many ? 'they say' : 'it says'} isn't known, so ${many ? 'they stop' : 'it stops'} nothing now. What you can do: repair ${many ? 'the files' : 'the file'}, or delete ${many ? 'them' : 'it'} and tell the agent the ${many ? 'rules' : 'rule'} again.`
          : `The last known version still holds. What you can do: repair ${many ? 'the files' : 'the file'}, or delete ${many ? 'one' : 'it'} if the rule is over.`}`,
      }];
    });
  })];
}
/** What the agent and the person are told of it, '' when all can be read. @param {Store} store @returns {Said} */
export function damageSaid(store) {
  const all = damage(store);
  return {
    agent: all.length ? `${all.map((x) => P + x.agent).join('.\n')}. Until the person puts that right (or deletes a rule's damaged file), don't take it that there is no rule: tell them so before you change anything.` : '',
    person: all.map((x) => x.person).join('\n'),
  };
}
