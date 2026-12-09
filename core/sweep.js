// The safety net behind the write guards: after the agent changes a knowledge file by any route (its
// edit tool, a shell redirect, `python -c`, `git stash pop`), the lines it added are swept for
// secrets. Which files count as knowledge is the host's (host.knowledgeFiles).
//
// The person's own lines are never touched. A baseline (per session, hashes only) records each
// knowledge file's lines when the session starts and again before each prompt, so edits the person
// makes between turns count as theirs. A sweep redacts only lines that are not in the baseline, then
// takes the result as the new baseline.
import fs from 'node:fs';
import path from 'node:path';
import { sweepLines, lineHash, shortHash } from './store.js';

const MAX_BYTES = 512 * 1024;

function entry(file, text) {
  const st = fs.statSync(file);
  return { m: st.mtimeMs, s: st.size, h: [...new Set(text.split('\n').filter((l) => l.trim()).map(lineHash))] };
}

// mode 'baseline': take what is there as the person's. mode 'sweep': redact lines added since.
// Only files whose mtime or size changed since the baseline are read. Returns spans removed.
export function syncKnowledge(store, sessionId, files, mode) {
  if (!sessionId) return 0;
  const base = store.getBaseline(sessionId);
  // No baseline yet (the plugin was turned on mid-session, or the session start failed): nothing
  // tells the agent's lines from the person's, so take a baseline rather than sweep.
  if (!base._t) mode = 'baseline';
  let changed = !base._t, removed = 0;
  if (!base._t) base._t = Date.now();
  for (const file of files) {
    let st;
    try { st = fs.statSync(file); } catch { continue; }
    if (!st.isFile() || st.size > MAX_BYTES) continue;
    const k = shortHash(file, 16);
    const b = base[k];
    if (b && b.m === st.mtimeMs && b.s === st.size) continue;
    let text;
    // A file the baseline missed that is older than the baseline is the person's, not new.
    if (mode === 'sweep' && (b || st.mtimeMs > base._t)) {
      const r = sweepLines(file, store.guardValues, b ? new Set(b.h) : null);
      if (!r) continue;
      removed += r.removed;
      text = r.text;
    } else {
      try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    }
    try { base[k] = entry(file, text); changed = true; } catch { /* gone */ }
  }
  if (changed) { try { store.setBaseline(sessionId, base); } catch { /* next time */ } }
  return removed;
}
