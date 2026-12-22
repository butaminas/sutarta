// @ts-check
// The safety net behind the write guards: after the agent changes a knowledge file by any route (its
// edit tool, a shell redirect, `python -c`, `git stash pop`), the lines it added are swept for
// secrets. Which files count as knowledge is the host's (host.knowledgeFiles).
//
// A baseline (per session, hashes only) records each knowledge file's lines when the session starts and
// again before each prompt, so edits the person makes between turns count as theirs. A sweep redacts
// only lines that are not in the baseline, then takes the result as the new baseline. It can't tell who
// added a line during a turn, so the files it checks are the instruction kind only (host.knowledgeFiles:
// never settings), the person's own profile only when this session wrote to it, and every removal is
// said in the hook's output.
import fs from 'node:fs';
import path from 'node:path';
import { sweepLines, lineHash, shortHash } from './store.js';

/** @import { SecretKind } from './types.js' */

/** What a sweep took out of a file (lines: 1-based; kinds: of match, per line). @typedef {{ file: string, lines: number[], kinds: SecretKind[][] }} Swept */

const MAX_BYTES = 512 * 1024;

/** @param {string} file @param {string} text */
function entry(file, text) {
  const st = fs.statSync(file);
  return { m: st.mtimeMs, s: st.size, h: [...new Set(text.split('\n').filter((l) => l.trim()).map(lineHash))] };
}

// mode 'baseline': take what is there as the person's. mode 'sweep': redact lines added since.
// Only files whose mtime or size changed since the baseline are read. Returns what was removed:
// [{ file, lines, kinds }] (line numbers, 1-based).
/** @param {import('./store.js').Store} store @param {string|null} sessionId @param {string[]} files @param {'baseline'|'sweep'} mode */
export function syncKnowledge(store, sessionId, files, mode) {
  if (!sessionId) return [];
  const base = store.getBaseline(sessionId);
  // No baseline yet (the plugin was turned on mid-session, or the session start failed): nothing
  // tells the agent's lines from the person's, so take a baseline rather than sweep.
  if (!base._t) mode = 'baseline';
  let changed = !base._t;
  /** @type {Swept[]} */
  const removed = [];
  const taken = base._t || (base._t = Date.now());
  for (const file of files) {
    let st;
    try { st = fs.statSync(file); } catch { continue; }
    if (!st.isFile() || st.size > MAX_BYTES) continue;
    const k = shortHash(file, 16);
    const b = /** @type {import('./types.js').BaselineFile|undefined} */ (base[k]); // never _t: k is a hash
    if (b && b.m === st.mtimeMs && b.s === st.size) continue;
    let text;
    // A file the baseline missed that is older than the baseline is the person's, not new.
    if (mode === 'sweep' && (b || st.mtimeMs > taken)) {
      const r = sweepLines(file, store.guardValues, b ? new Set(b.h) : null);
      if (!r) continue;
      if (r.removed) removed.push({ file, lines: r.lines, kinds: r.kinds });
      text = r.text;
    } else {
      try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    }
    try { base[k] = entry(file, text); changed = true; } catch { /* gone */ }
  }
  if (changed) { try { store.setBaseline(sessionId, base); } catch { /* next time */ } }
  return removed;
}

// How sure each kind of match is, in the person's words: never the value, nor a part of it.
/** @type {Record<SecretKind, string>} */
const KIND = {
  env: 'a value from .env',
  shape: 'a known key or password format',
  assignment: 'a value given under a name like token or password',
  said: 'a value given as a password or key',
  random: 'a random-looking string',
};

// What a sweep removed, said in the hook's output: never silent. abs → how to show a path.
/** @param {Swept[]} removed @param {(file: string) => string} [show] */
export function sweptNotice(removed, show = (f) => f) {
  if (!removed || !removed.length) return null;
  const where = removed.map((r) => `${show(r.file)} (line${r.lines.length > 1 ? 's' : ''} ${r.lines.join(', ')})`).join('; ');
  const each = removed.flatMap((r) => r.lines.map((n, i) => ({ at: `${show(r.file)} line ${n}`, kind: (r.kinds[i].join() === 'random' ? 'only ' : '') + r.kinds[i].map((k) => KIND[k]).join(' and ') })));
  const kinds = new Set(each.map((e) => e.kind)).size > 1 ? each.map((e) => `${e.at}, ${e.kind}`).join('; ') : each[0].kind;
  const guess = removed.some((r) => r.kinds.some((k) => k.includes('random'))) ? ' (a guess: it may not be a secret)' : '';
  return `sutarta: replaced a secret with [removed] in ${where}: it was added during this turn. What matched: ${kinds}${guess}. If that line was yours, put the value back in the file (or in .env) yourself.`;
}
