// @ts-check
// How a rule kept for several repos reaches them. Off, the default: as 0.3.0 did it, everywhere it
// shows (each repo places a convention in its own files, the parts of a split rule are tied by
// `group`, a mark or an overlay is kept by id). On, the setting shared_delivery: one shared rule that
// sutarta gives in each repo (shared-rules.js), and rules told apart by space and file.
/** @param {Record<string, string|undefined>|null|undefined} env */
export const sharedDelivery = (env) => /^(?:on|true|1|yes)$/i.test(String(env?.SUTARTA_SHARED_DELIVERY || '').trim());
