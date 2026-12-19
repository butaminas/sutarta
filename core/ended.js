// @ts-check
// Ended rules don't stay in a shared space for ever: after the host's setting (days) they are taken
// out, at a session start. A git space records the removal (its history keeps the file); a folder has no
// history, so the file is moved to removed/ beside memories/.
import path from 'node:path';
import { siblings } from './route.js';

/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */

const DEFAULT = 90, LEAST = 14; // LEAST: an end is still mentioned for 14 days (why.js, enforce.js)

/** After how many days (0: never). @param {Record<string, string|undefined>} env */
function keptDays(env) {
  const v = String(env.SUTARTA_ENDED_DAYS ?? '').trim();
  if (!v) return DEFAULT;
  const n = Number(v);
  return n > 0 ? Math.max(LEAST, n) : 0; // a value that isn't a number removes nothing
}

/** @param {Store} store @param {Host} host @param {number} [now] */
export function clearEnded(store, host, now = Date.now()) {
  const env = host.env || {}, data = host.dataRoot;
  const days = keptDays(env);
  if (!days || store.readOnly) return;
  for (const room of store.rooms) {
    if (!room.accepted) continue;
    let ended;
    try { ended = room.store.listOwn({ status: 'ended' }); } catch { continue; }
    const old = ended.filter(({ meta }) => now - Date.parse(meta.ended_at || '') > days * 864e5);
    if (!old.length) continue;
    // Whatever is still uncommitted here goes in its own commit first: the removal is one of its own.
    store.teamChanged('changes made on this machine', room, true);
    let gone = 0;
    for (const { meta } of old) {
      // One part of a split rule stays while another this machine reads is still in force: the end has
      // to reach that one first (endTravelled).
      if (meta.group && data && siblings(data, env, meta.group, meta.id, host.name).length) continue;
      try {
        room.store.remove(meta.id, room.transport.leavesMachine ? null : path.join(room.dir, 'removed'));
        gone++;
      } catch { /* next time */ }
    }
    if (gone) store.teamChanged(`remove ${gone} ${gone === 1 ? 'rule' : 'rules'} that ended more than ${days} days ago`, room, true);
  }
}
