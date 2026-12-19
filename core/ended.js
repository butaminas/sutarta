// @ts-check
// Ended rules don't stay in a shared space for ever: after the host's setting (days) they are taken
// out, at a session start. A git space records the removal (its history keeps the file); a folder has no
// history, so the file is moved to removed/ beside memories/.
import path from 'node:path';

/** @import { Store } from './store.js' */

const DEFAULT = 90, LEAST = 14; // LEAST: an end is still mentioned for 14 days (why.js, enforce.js)

/** After how many days (0: never). @param {Record<string, string|undefined>} env */
function keptDays(env) {
  const v = String(env.SUTARTA_ENDED_DAYS ?? '').trim();
  if (/^(?:off|no|false|never)$/i.test(v)) return 0;
  const n = /^\d{1,5}$/.test(v) ? Number(v) : DEFAULT;
  return n === 0 ? 0 : Math.max(LEAST, n);
}

/** @param {Store} store @param {Record<string, string|undefined>} env @param {number} [now] */
export function clearEnded(store, env, now = Date.now()) {
  const days = keptDays(env);
  if (!days || store.readOnly) return;
  const all = store.rooms.flatMap((r) => { try { return r.store.listOwn({}); } catch { return []; } });
  for (const room of store.rooms) {
    if (!room.accepted) continue;
    let ended;
    try { ended = room.store.listOwn({ status: 'ended' }); } catch { continue; }
    let gone = 0;
    for (const { meta } of ended) {
      if (!(now - Date.parse(meta.ended_at || '') > days * 864e5)) continue;
      // One part of a split rule stays until the others are seen to have ended too (endTravelled).
      const parts = meta.group ? all.filter((m) => m.meta.group === meta.group) : [];
      if (meta.group && (parts.length < 2 || parts.some((m) => m.meta.status !== 'ended'))) continue;
      try {
        room.store.remove(meta.id, room.transport.leavesMachine ? null : path.join(room.dir, 'removed'));
        gone++;
      } catch { /* next time */ }
    }
    if (gone) store.teamChanged(`remove ${gone} ended ${gone === 1 ? 'rule' : 'rules'}`, room);
  }
}
