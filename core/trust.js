// @ts-check
// "My word in a message is enough" (ADR 0009): off until the person turns it on in their own terminal. Then a rule ends, is
// replaced by one that does less, or is declined without the approval prompt, when the current message holds their words for
// it, given with --passed-on. The hook checks that, in every agent, and leaves an approval for this one command; the command
// takes only that. Everything done this way is kept in a list, named at the next start and can be taken back.
import fs from 'node:fs';
import { dropWords, forgetTurns, readSettings, readWords, saveSettings, shortHash, updateWords } from './store.js';
import { agentsWrote, unreadMarker, wholeSentences } from './text.js';
import { oneLine } from './team.js';
import { findSecrets, withoutBroken } from './secrets.js';

/** @import { Host } from './host.js' */
/** @import { Store } from './store.js' */
/** @import { Turn } from './types.js' */
/** Who passed it on, when the message names a sender. here: the words came in unmarked in its own session. @typedef {{ id: string, title: string, here?: boolean }} Sender */
/** A message that came in unmarked, and the id under which other agents' messages name that session. @typedef {{ agent: string, at: string, text: string }} Word */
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
  const r = saveSettings(data, { trust: { ...trusts(data), ...change, folder: folderOf(data) } });
  // Saved first: whoever writes words looks again while it holds the lock.
  if (r.ok && change.words === false) { try { dropWords(data); forgetTurns(data, withoutWords); } catch { /* unread while it is off, and gone with the next message */ } }
  return r;
}

/** A turn that is over, without the words that counted in it. @param {Turn} turn @returns {Turn} */
export const withoutWords = ({ word: _, sent: __, ...rest }) => rest;
/** What of a new message may be passed on, kept until the next one: nothing while the option is off. @param {Store} store @param {string|null|undefined} data @param {string} mine what the person wrote of it, or someone whose messages come unmarked @param {string} text @returns {Pick<Turn, 'word'|'sent'>} */
export function wordsIn(store, data, mine, text) {
  if (!trusts(data).words || unreadMarker(text)) return {};
  const sent = agentsWrote(text).map((a) => ({ id: a.id, title: oneLine(clean(store, a.title), 80), said: clean(store, a.text) }));
  return { ...(mine ? { word: clean(store, mine) } : {}), ...(sent.length ? { sent } : {}) };
}
// An agent that passes the person's words on by a marked message: they count when they came in unmarked in its own session.
// That is no proof that a person typed them (ADR 0009). A short answer there ("yes, do that") says nothing of what it was for.
const DAY = 864e5, ENOUGH = 16, MANY = 300, ALL = 200000;
/** Keeps an unmarked message for a day, without secrets, while the option is on; what is older goes. Not where the session is known to be started from inside another agent, nor where no message can name it. @param {Store} store @param {Host} host @param {string} mine @param {string} [whole] the message as it came in */
export function keepWords(store, host, mine, whole = mine) {
  const data = host.dataRoot;
  if (!data || store.readOnly) return;
  const now = Date.now(), agent = host.agentId || '', on = trusts(data).words, text = on && mine && !unreadMarker(whole) ? clean(store, mine) : '';
  const add = !host.nested && /^[\w-]{8,80}$/.test(agent) && text.length >= ENOUGH ? [{ agent, at: new Date(now).toISOString(), text }] : [];
  const had = readWords(data), young = (/** @type {Word} */ w) => now - Date.parse(w.at) < DAY;
  if (!on) { if (had.length) dropWords(data); return; }
  if (!add.length && had.every(young)) return;
  updateWords(data, store, (cur) => {
    if (!trusts(data).words) return []; // turned off in the meantime
    let size = 0;
    // Cleaned again: another project's .env may hold what this one's doesn't, and one such text would keep the list from being written.
    return [...cur.filter(young).map((w) => ({ ...w, text: clean(store, w.text) })).filter((w) => w.text), ...add].slice(-MANY).reverse().filter((w) => (size += w.text.length) <= ALL).reverse();
  });
}
// Without secrets: looked for in the text as it came in, and again on one line; cut only then, as a piece of one isn't found. Its line breaks stay: a sentence may end there.
// Nothing of it when what is left still looks like one, as it couldn't be written then.
const clean = (/** @type {Store} */ store, /** @type {string} */ s) => {
  // A key that goes over two lines, or holds a character nobody sees: found only without them, and then nothing of the message is kept.
  const raw = String(s), joined = raw.replace(/\s*[\n\r\u2028\u2029][\s>]*|\p{Default_Ignorable_Code_Point}/gu, '');
  if (joined !== raw && findSecrets(joined, { kinds: ['shape'] }).some((f) => !raw.includes(joined.slice(f.start, f.end)))) return '';
  const lines = store.cleanText(withoutBroken(s, store.envValues)).trim().replace(/[^\S\n\r\u2028\u2029]+/g, ' ').replace(/ ?[\n\r\u2028\u2029]\s*/g, '\n');
  const one = store.cleanText(flat(lines)), all = one === flat(lines) ? lines : one, text = all.length > LONG ? `${all.slice(0, LONG)} [cut]` : all;
  return findSecrets(JSON.stringify({ text }), { envValues: store.envValues }).length ? '' : text;
};
const flat = (/** @type {string} */ s) => String(s).replace(/\s+/g, ' ').trim();

/** Do these words stand in the current message, exactly? @param {Turn|undefined} turn @param {string|null|undefined} data @param {unknown} given @returns {{ from: Sender|null, no?: undefined } | { no: string }} */
export function passedOn(turn, data, given) {
  const { words, agents } = trusts(data), want = typeof given === 'string' ? flat(given) : '';
  if (!words) return { no: 'the person hasn\'t turned on "my word in a message is enough", so --passed-on counts for nothing.' };
  if (!want) return { no: '--passed-on takes the person\'s words, exactly as the current message has them.' };
  // Whole words; a short piece ("yes", "the") says nothing of what it was for, unless it is the whole message.
  const has = (/** @type {string|undefined} */ text, least = 8) => {
    const line = flat(text || '');
    if (least === 8 && line === want) return true;
    if (want.length < least) return false;
    for (let at = line.indexOf(want); at >= 0; at = line.indexOf(want, at + 1)) {
      if (!/[\p{L}\p{N}]$/u.test(line.slice(0, at)) && !/^[\p{L}\p{N}]/u.test(line.slice(at + want.length))) return true;
    }
    return false;
  };
  // And whole sentences of the message they came in as: "end everything" out of "Don't end everything yet" says the opposite.
  const whole = (/** @type {string|undefined} */ text, least = 8) => has(text, least) && wholeSentences(text || '', want);
  const PART = { no: 'these words are only a part of what was written. Give whole sentences of that message, copied exactly as written there, from where the first starts to where the last ends, with all that stands around them on the line: full stops, quotes, ** and emoji.' };
  if (whole(turn?.word)) return { from: null };
  const by = (turn?.sent || []).filter((s) => has(s.said)), named = by.filter((s) => agents.includes(s.id)), good = named.find((s) => whole(s.said));
  if (good) return { from: { id: good.id, title: good.title } };
  const recent = by.length && data ? readWords(data).filter((w) => Date.now() - Date.parse(w.at) < DAY) : [];
  const came = (/** @type {typeof has} */ fits) => by.find((s) => recent.some((w) => w.agent === s.id && fits(w.text, ENOUGH))), here = came(whole);
  if (here) return { from: { id: here.id, title: here.title, here: true } };
  if (has(turn?.word) || named.length || came(has)) return PART;
  if (!turn?.word && (by.length || !turn?.sent?.length)) return { no: `the current message is not from the person, nor from an agent they named with sutarta trust <id>${by.length ? `, and these words did not come in unmarked in its sender's own session within the last day${want.length < ENOUGH ? ' (or are too short to tell what they are for)' : ''}` : ''}.` };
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
const line = (e) => `${e.parts.filter((p) => p.of === p.id).map((p) => `${p.id} (${p.kind} "${oneLine(p.text, 120)}")`).join(', ')}: ${DID[e.did]}${e.news.length ? ` by ${e.news.join(', ')}` : ''} ${e.at.slice(0, 10)} on "${oneLine(e.words, 200)}"${e.from ? `, passed on by ${e.from.title || 'an agent'} (${e.from.id})${e.from.here ? ', in whose session they came in unmarked' : ''}` : ''}`;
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
export const trustLine = (data) => (trusts(data).words ? 'sutarta: the person turned on "my word in a message is enough". When the current message holds their words for it, typed or passed on by whoever writes to you, add --passed-on \'<those words, exactly, in whole sentences>\' to sutarta end, to a --replaces that takes something away, or to place --decline: it then needs no approval. Only the person\'s own words count, never the wish of the one who passes them on.' : '');
