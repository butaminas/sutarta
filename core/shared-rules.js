// @ts-check
import path from 'node:path';
import { provenanceLines } from './lines.js';
import { rulePart } from './text.js';
import { appliesIn, unhidden } from './team.js';

import { shownMeta } from './store.js';

/** @import { Memory, Meta } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */

// --- rules kept in a shared space ----------------------------------------------------------------------
// A decision or convention for several repos (sutarta place --repos) is one memory in the shared space.
// It is in force in the repos it names, and sutarta gives it to the agent there itself: nothing is
// written into their instruction files. A checkout that declined it, or has it in its files, isn't
// given it. All of this is only for records marked `rule_version`: what an earlier version wrote keeps
// that version's behaviour (pending.js).
export const RULE_VERSION = '0.3.1';

/** @param {Meta} meta @param {string[]} names */
const covers = (meta, names) => !!meta.rule_version && Array.isArray(meta.repos) && appliesIn(meta, names);
/** @param {Store} store @param {string} root @returns {Record<string, import('./store.js').HereMark>} */
const hereOf = (store, root) => { try { return (store.getState('pending-here', /** @type {import('./store.js').PendingHere} */ ({})) || {})[root] || {}; } catch { return {}; } };
/** @param {Memory} m */
const newestFirst = (m) => String(m.meta.recorded_at || m.meta.said_at || '');

// The decisions and conventions sutarta keeps (shared, or moved to "just me") that are in force here and
// that the checkout's files don't already hold.
/** @param {Store} store @param {string} root @param {Host} host @returns {Memory[]} */
export function sharedRules(store, root, host) {
  if (!store.delivery) return [];
  /** @type {Memory[]} */
  const out = [];
  /** @type {{ said: string, file: string }[]|null} */
  let lines = null;
  const have = () => (lines = lines || provenanceLines(root, host.files).map((l) => ({ said: saidAs(rulePart(l.text)), file: l.file })));
  const reaches = fileReaches(root, host);
  const here = hereOf(store, root);
  // Written in the files already: the same words, in a file that is read wherever the rule applies. A
  // line that only contains them ("Never use npm" around "Use npm") is another rule, and so is one that
  // only mentions the id, or one for a single folder while the rule is for more.
  const written = (/** @type {Memory} */ c) => {
    const text = saidAs(c.body);
    return !!text && have().some((l) => l.said === text && reaches(l.file, c.meta.paths || []));
  };
  for (const r of store.rooms) {
    /** @type {Memory[]} */
    let list = [];
    try { list = r.store.listOwn({ kind: ['convention', 'decision'] }); } catch { continue; }
    for (const m of list) {
      if (!covers(m.meta, r.names) || here[`${m.meta.id}@${r.id}`] || r.names.some((n) => m.meta.declined?.[n])) continue;
      const c = store.fromRoom(r, m, { scoped: false });
      // Ended on this machine only (a space it hasn't said yes to): over, though the file there isn't.
      if (!c || c.meta.status !== 'active') continue;
      if (written(c)) continue;
      out.push(c);
    }
  }
  // One moved to "just me" is in this store and in no file: given like the others, as the person's own.
  /** @type {Memory[]} */
  let mine = [];
  try { if (!store.shared) mine = store.listOwn({ kind: ['convention', 'decision'] }).filter((m) => m.meta.rule_version); } catch { /* none */ }
  out.push(...mine.filter((m) => !written(m)));
  return out.sort((a, b) => (newestFirst(a) < newestFirst(b) ? 1 : -1));
}

// Whether an instruction file is read for everything a rule with these paths is about ([]: the whole
// project). A folder's own file is read for that folder, a rule file for its `paths:`.
/** @param {string} root @param {Host} host @returns {(file: string, paths: string[]) => boolean} */
function fileReaches(root, host) {
  /** @type {Map<string, string[]|null>} */
  const scopes = new Map();
  const scopeOf = (/** @type {string} */ file) => {
    if (!scopes.has(file)) {
      const own = host.folderRules?.(root).find((r) => r.file === file);
      const dir = path.posix.dirname(file);
      scopes.set(file, own ? own.paths : host.files.kind(file, null) === 'scoped' && dir !== '.' ? [`${dir}/**`] : null);
    }
    return scopes.get(file) || null;
  };
  return (file, paths) => {
    const scope = scopeOf(file);
    if (!scope) return true;
    return paths.length > 0 && paths.every((p) => scope.some((g) => g === p || (g.endsWith('/**') && p.startsWith(g.slice(0, -2)))));
  };
}

/** A rule's words, for telling whether two say the same: as written, so foo*bar is not foobar. @param {string} t */
const saidAs = (t) => String(t).replace(/\s+/g, ' ').replace(/[\s.;,!]+$/, '').trim();

// Where a kept rule applies and where it was said: not the same thing, and shown as two.
/** @param {Meta} meta @returns {{ applies: string, said: string }} */
export function reach(meta) {
  const said = meta.repo ? String(meta.repo).split('/').pop() || '' : '';
  const repos = Array.isArray(meta.pending) ? meta.pending : Array.isArray(meta.repos) ? meta.repos : null;
  const all = repos ? repos.includes('*') : meta.kind === 'note';
  return { applies: all ? 'every repo of the shared space' : repos ? repos.join(', ') : said, said };
}

// Whether a kept rule reaches more than the repo it was said in.
/** @param {Meta} meta */
export const spreads = (meta) => Array.isArray(meta.repos) && !(meta.repos.length === 1 && meta.repos[0] === meta.repo);
// Those are listed at a session start only when written with the mark: 0.3.0's came up where they apply.

// The task and moment rules of the shared spaces that reach more than one repo: they come up by
// themselves where they apply, and are named once when a session starts.
/** @param {Store} store @returns {Memory[]} */
export const sharedTriggers = (store) => (store.delivery && store.rooms.length ? store.list({ kind: ['task', 'moment'] }).filter((m) => m.room && m.meta.rule_version && spreads(m.meta)) : []);

/** @param {Memory} m */
export function ruleLine(m) {
  const meta = shownMeta(m);
  const text = unhidden(m.body).replace(/\s+/g, ' ').trim();
  const only = (meta.files || []).length ? ` when it touches ${meta.files?.join(', ')}` : '';
  if (meta.kind === 'moment') return `- before \`${meta.before}\`${only}: ${text} [${meta.id}]`;
  if (meta.kind === 'task') return `- for ${meta.task}${only}: ${text} [${meta.id}]`;
  const at = (meta.paths || []).join(', ');
  const why = meta.why ? `: ${unhidden(meta.why)}` : '';
  return `- ${at ? `${at}: ` : ''}${text} — ${(meta.decided_by || []).join(', ') || meta.recorded_by}, ${meta.said_at}${why} [${meta.id}]`;
}

// The rules under a heading, whole ones only, up to about SHARED_MAX characters; what doesn't fit is
// counted, never cut in the middle.
export const SHARED_MAX = 2000;
// shown: the rules in the text; only those count as given.
/** @param {Memory[]} list @param {string} head @param {number} [max] @returns {{ text: string, shown: Memory[] }} */
export function ruleBlock(list, head, max = SHARED_MAX) {
  /** @type {string[]} */
  const lines = [];
  /** @type {Memory[]} */
  const shown = [];
  let size = 0;
  for (const m of list) {
    const line = ruleLine(m);
    if (lines.length && size + line.length + 1 > max) continue;
    lines.push(line);
    shown.push(m);
    size += line.length + 1;
  }
  const left = list.length - shown.length;
  return { text: list.length ? [head, ...lines, ...(left ? [`(${left} more not shown: sutarta list)`] : [])].join('\n') : '', shown };
}
