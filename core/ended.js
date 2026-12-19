// @ts-check
// Ended rules don't stay in a shared space for ever: after the host's setting (days) they are taken
// out, at a session start. A git space records the removal (its history keeps the file); a folder has no
// history, so the file is moved to removed/ beside memories/.
import path from 'node:path';
import { otherParts, roomAccepted, roomStore } from './route.js';

/** @import { Meta } from './types.js' */
/** @import { Room } from './types.js' */

/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */

const LEAST = 14; // an end is still mentioned for 14 days (why.js, enforce.js)

// After how many days; 0: never. Removing happens only when a positive number is read: none, an empty
// one, zero or anything else removes nothing.
/** @param {Record<string, string|undefined>} env */
function keptDays(env) {
  const n = Number(String(env.SUTARTA_ENDED_DAYS ?? '').trim() || 0);
  return n > 0 ? Math.max(LEAST, n) : 0;
}

/** @param {Store} store @param {Host} host @param {number} [now] */
export function clearEnded(store, host, now = Date.now()) {
  const env = host.env || {}, data = host.dataRoot;
  const days = keptDays(env);
  if (!days || store.readOnly) return;
  const old = (/** @type {Meta} */ meta) => meta.status === 'ended' && now - Date.parse(meta.ended_at || '') > days * 864e5;
  // All chosen before any is removed: whether a part of a split rule may go depends on the other parts.
  /** @type {Map<string, { room: Room, files: Set<string> }>} */
  const chosen = new Map();
  const choose = (/** @type {Room} */ room, /** @type {string} */ file) => {
    const at = chosen.get(room.id) || { room, files: new Set() };
    at.files.add(file);
    chosen.set(room.id, at);
  };
  for (const room of store.rooms) {
    if (!room.accepted) continue; // nothing is changed in a space the person hasn't said yes to
    let files;
    try { files = room.store.endedFiles(); } catch { continue; }
    for (const { file, meta } of files) {
      if (!old(meta)) continue;
      if (!meta.group) { choose(room, file); continue; }
      // A part of a split rule stays until the other parts are seen ended too: a machine that reads
      // both spaces ends the one still in force, and needs this one to know that.
      const others = data ? otherParts(data, env, meta.group, file, host.name, room.id) : [];
      if (!data || !others.length || !others.every((p) => old(p.m.meta))) continue;
      choose(room, file);
      // The others go in the same pass: with this one gone they have nothing left to be checked against.
      for (const p of others) {
        const here = store.rooms.find((r) => r.id === p.room.id);
        if (here ? here.accepted : roomAccepted(data, p.room)) choose(here || { ...p.room, names: [], push: 'later', accepted: true, inFolder: !p.room.transport.leavesMachine, store: roomStore(p.room, { data, project: store.project, envValues: store.envValues, hostName: host.name }) }, p.m.meta.id);
      }
    }
  }
  for (const { room, files } of chosen.values()) {
    const gone = [...files];
    const at = (/** @type {string} */ file) => `memories/${file}.md`;
    // What isn't committed yet goes into the history first: these files only.
    const first = store.teamChanged('rules about to be removed', room, true, gone.map(at));
    if (first.error || first.refused) continue;
    /** @type {string[]} */
    const removed = [];
    for (const file of gone) {
      try { if (room.store.removeEnded(file, old, room.transport.leavesMachine ? null : path.join(room.dir, 'removed'))) removed.push(at(file)); } catch { /* next time */ }
    }
    if (removed.length) store.teamChanged(`remove ${removed.length} ${removed.length === 1 ? 'rule' : 'rules'} that ended more than ${days} days ago`, room, true, removed);
  }
}
