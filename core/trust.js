// @ts-check
// "My word in a message is enough" (ADR 0009): off until the person turns it on in their own terminal. Then a rule ends, is
// replaced by one that does less, or is declined without the approval prompt, when the current message holds their words for
// it, given with --passed-on. The hook checks that, in every agent, and leaves an approval for this one command; the command
// takes only that. Everything done this way is kept in a list, named at the next start and can be taken back.
import fs from 'node:fs';
import { readSettings, saveSettings, shortHash } from './store.js';
import { agentsWrote } from './text.js';
import { oneLine } from './team.js';

/** @import { Host } from './host.js' */
/** @import { Store } from './store.js' */
/** @import { Turn } from './types.js' */
/** Who passed it on, when the message names a sender. @typedef {{ id: string, title: string }} Sender */
/** One rule that ended: where, and the moment, so that only this very end is taken back. of: the rule it is a part of. @typedef {{ id: string, of: string, kind: string, text: string, root: string, ended: string }} PassedPart */
/** @typedef {{ n: string, at: string, words: string, from: Sender|null, did: 'ended'|'replaced'|'declined', parts: PassedPart[], news: string[], told?: boolean }} Passed */

/** The approval the hook leaves is known by this, and not by a token in the command: not every agent's hook can change a command. */
export const PASSED = 'passed-on';
/** The command without them: what the person may be asked about, or given. @param {string[]} argv */
export const withoutPassed = (argv) => argv.filter((a, i) => !/^--passed-on(?:=|$)/.test(a) && argv[i - 1] !== '--passed-on');
const DAYS = 90, MOST = 200, LONG = 20000;

// It counts only in the folder it was turned on in: a repo can bring a folder with the option on and name it in SUTARTA_DATA.
const folderOf = (/** @type {string} */ data) => { try { return fs.realpathSync(data); } catch { return ''; } };
/** What the person allowed. In doubt nothing. @param {string|null|undefined} data */
export function trusts(data) {
  const saved = data ? readSettings(data)?.trust : null, t = data && saved?.folder && saved.folder === folderOf(data) ? saved : null;
  return { words: t?.words === true, agents: (Array.isArray(t?.agents) ? t.agents : []).filter((a) => typeof a === 'string') };
}
/** @param {string} data @param {Partial<ReturnType<typeof trusts>>} change */
export function setTrust(data, change) {
  if (!folderOf(data)) { const r = saveSettings(data, {}); if (r.error) return r; } // makes the folder
  return saveSettings(data, { trust: { ...trusts(data), ...change, folder: folderOf(data) } });
}

/** What of a new message may be passed on, kept until the next one: nothing while the option is off. @param {Store} store @param {string|null|undefined} data @param {string} mine what the person wrote of it, or someone whose messages come unmarked @param {string} text @returns {Pick<Turn, 'word'|'sent'>} */
export function wordsIn(store, data, mine, text) {
  const { words, agents } = trusts(data);
  if (!words) return {};
  const clean = (/** @type {string} */ s) => store.cleanText(flat(s).slice(0, LONG));
  const sent = agentsWrote(text).filter((a) => agents.includes(a.id)).map((a) => ({ id: a.id, title: oneLine(a.title, 80), said: clean(a.text) }));
  return { ...(mine ? { word: clean(mine) } : {}), ...(sent.length ? { sent } : {}) };
}
const flat = (/** @type {string} */ s) => String(s).replace(/\s+/g, ' ').trim();

/** Do these words stand in the current message, exactly? @param {Turn|undefined} turn @param {string|null|undefined} data @param {unknown} given @returns {{ from: Sender|null, no?: undefined } | { no: string }} */
export function passedOn(turn, data, given) {
  const { words, agents } = trusts(data), want = typeof given === 'string' ? flat(given) : '';
  if (!words) return { no: 'the person hasn\'t turned on "my word in a message is enough", so --passed-on counts for nothing.' };
  if (!want) return { no: '--passed-on takes the person\'s words, exactly as the current message has them.' };
  // Whole words; a short piece ("yes", "the") says nothing of what it was for, unless it is the whole message.
  const has = (/** @type {string|undefined} */ text) => {
    if (!text) return false;
    if (text === want) return true;
    if (want.length < 8) return false;
    for (let at = text.indexOf(want); at >= 0; at = text.indexOf(want, at + 1)) {
      if (!/[\p{L}\p{N}]$/u.test(text.slice(0, at)) && !/^[\p{L}\p{N}]/u.test(text.slice(at + want.length))) return true;
    }
    return false;
  };
  if (has(turn?.word)) return { from: null };
  const by = turn?.sent?.find((s) => agents.includes(s.id) && has(s.said));
  if (by) return { from: { id: by.id, title: by.title } };
  if (!turn?.word && !turn?.sent?.length) return { no: 'the current message is not from the person, nor from an agent they named with sutarta trust <id>.' };
  return { no: `the current message doesn't hold these words exactly${want.length < 8 ? ', or they are too short to tell what they are for: give the whole sentence' : ''}.` };
}

const none = /** @type {Passed[]} */ ([]);
const known = (/** @type {Store} */ store) => { const l = store.getState('passed-on', none); return Array.isArray(l) ? l.filter((e) => e && Array.isArray(e.parts)) : []; };
/** @param {Store[]} stores this project's, and those of the other repos whose rules ended @param {Omit<Passed, 'n'|'at'>} what */
export function keepPassed(stores, what) {
  const at = new Date().toISOString(), e = { ...what, n: shortHash(JSON.stringify([at, what]), 8), at };
  for (const s of stores) s.updateState('passed-on', (cur) => [...(Array.isArray(cur) ? cur : []), e].filter((x) => Date.now() - Date.parse(x.at) < DAYS * 864e5).slice(-MOST), none);
}
const DID = { ended: 'ended', replaced: 'replaced', declined: 'declined for this repo' };
/** @param {Passed} e */
const line = (e) => `${e.parts.filter((p) => p.of === p.id).map((p) => `${p.id} (${p.kind} "${oneLine(p.text, 120)}")`).join(', ')}: ${DID[e.did]}${e.news.length ? ` by ${e.news.join(', ')}` : ''} ${e.at.slice(0, 10)} on "${oneLine(e.words, 200)}"${e.from ? `, passed on by ${e.from.title || 'an agent'} (${e.from.id})` : ''}`;
/** All that was done this way, for sutarta list. @param {Store} store */
export const passedLines = (store) => known(store).map(line);
/** The one that ended this rule, or dropped it, last. @param {Store} store @param {string} id */
export const passedFor = (store, id) => known(store).filter((e) => e.parts.some((p) => p.id === id)).pop() || null;
/** What was done since the last start, once, for the person and for the agent they may ask to take it back. @param {Store} store @param {Host} host @returns {{ notice: string, line: string }|null} */
export function passedNews(store, host) {
  if (store.readOnly || host.attended === false || !known(store).some((e) => !e.told)) return null;
  /** @type {Passed[]} */
  let fresh = [];
  store.updateState('passed-on', (cur) => { fresh = cur.filter((e) => !e.told); return cur.map((e) => ({ ...e, told: true })); }, none);
  const all = fresh.slice(-10).map(line).join('\n'), more = fresh.length > 10 ? `\n(and ${fresh.length - 10} more: sutarta list)` : '';
  return fresh.length ? { notice: `sutarta: done without asking you, as your word in a message is enough:\n${all}${more}\nTo take one back, tell ${host.words.agent}.`, line: `sutarta: done on the person's words in a message, without an approval, since the last start:\n${all}${more}\nIf they want one back: sutarta restore <id>, which needs no approval.` } : null;
}
/** At each start, while it is on. @param {string|null|undefined} data */
export const trustLine = (data) => (trusts(data).words ? 'sutarta: the person turned on "my word in a message is enough". When the current message holds their words for it, typed or passed on by whoever writes to you, add --passed-on \'<those words, exactly>\' to sutarta end, to a --replaces that takes something away, or to place --decline: it then needs no approval. Only the person\'s own words count, never the wish of the one who passes them on.' : '');
