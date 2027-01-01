// @ts-check
// What the person said in this session, from Claude Code's own transcript of it (path from the
// session start): their messages only, read in memory, nothing kept. host.heard for Claude Code.
import fs from 'node:fs';
import path from 'node:path';
import { marksIn, WORDLESS } from '../../core/heard.js';
import { personWrote, tokens, withoutToolText } from '../../core/text.js';

/** A line of the transcript (the fields read here). @typedef {{ type?: string, timestamp?: string, promptId?: string, promptSource?: string|null, origin?: { kind?: string }|null, isMeta?: boolean, isSidechain?: boolean, isCompactSummary?: boolean, message?: { role?: string, content?: string | Array<{ type?: string, text?: string }> } }} TranscriptLine */

const TAIL = 16 * 1024 * 1024; // the last 16 MB: a long session with large tool output still keeps its earlier messages

// Text Claude Code wraps around a message that no person typed: a background agent's report, another
// session's message, a teammate's, a channel's, a cloud routine's. And /loop and /schedule: what they
// hold is for the agent to do later, not a rule. (The hook's input has no field for where a message
// came from. A scheduled prompt that fires has no wrapper either: core knows it by its text.)
const WRAPPED = /^\s*(?:<(?:task-notification|cross-session-message|agent-message|teammate-message|channel|routine-fire-payload|system-reminder|local-command-|bash-)[\s>a-z-]|\[SYSTEM NOTIFICATION\b|Another Claude session sent a message\b|\/(?:loop|schedule)\b)/;
/** @param {string} text */
export const isTyped = (text) => !WRAPPED.test(String(text || ''));
// The person's own part of a message: '' when nobody typed any of it (what is above, or what a tool
// typed into the session: core/text.js).
// The elements Claude Code injects, by their exact names (a channel's message says its source).
const BLOCKS = /<(task-notification|system-reminder|cross-session-message|agent-message|teammate-message|routine-fire-payload|local-command-(?:stdout|stderr|caveat)|bash-(?:input|stdout|stderr)|channel(?=\s+source=))(?:\s[^<>]*)?>[\s\S]*?<\/\1>/g;
/** @param {string} text */
export function personPart(text) {
  const rest = String(text || '').replace(BLOCKS, '\n');
  return isTyped(rest) ? withoutToolText(rest).trim() : '';
}
// What Claude Code wrote down about a line: a person's has the origin "human" (or none, in older versions
// and in claude -p); a schedule's, an agent's and another session's say so.
/** @param {TranscriptLine} e */
const byPerson = (e) => !e.isMeta && e.promptSource !== 'system' && (!e.origin || !e.origin.kind || e.origin.kind === 'human');
/** Did a person type the message of this turn? null: not found. @param {string|null} transcriptPath @param {string} turnId @returns {boolean|null} */
export function typedTurn(transcriptPath, turnId) {
  for (const e of lines(transcriptPath) || []) {
    if (e.type === 'user' && !e.isSidechain && e.promptId === turnId && (e.promptSource || typeof e.message?.content === 'string')) return byPerson(e);
  }
  return null;
}

/** @param {string} file @param {number} max */
export function tail(file, max) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, max);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    return buf.toString('utf8');
  } finally { fs.closeSync(fd); }
}
// Is what the person typed last in this session (as they typed it, a ! in front of a shell command) such
// an entry, and still running? Claude Code puts it in its prompt history (history.jsonl, next to
// projects/) before it runs, and in the transcript once it is over: a later line there means it has run,
// and what runs now is Claude's.
/** @param {string|null} transcriptPath @param {(text: string) => boolean} what */
export function justTyped(transcriptPath, what) {
  if (!transcriptPath) return false;
  const sid = path.basename(transcriptPath, '.jsonl');
  try {
    const last = tail(path.resolve(path.dirname(transcriptPath), '../../history.jsonl'), 256 * 1024).split('\n')
      .filter((l) => l.includes(sid)).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((e) => e?.sessionId === sid).pop();
    return !!last && last.timestamp <= Date.now() && what(String(last.display)) && !(lines(transcriptPath) || []).some((e) => Date.parse(e.timestamp || '') > last.timestamp);
  } catch { return false; }
}

// The files Claude opened with Read in this conversation, since it was last summed up (what came before is out of its sight).
/** @param {string|null} transcriptPath @returns {string[]} */
export function readFiles(transcriptPath) {
  let text = '';
  try { if (transcriptPath) text = tail(transcriptPath, TAIL); } catch { /* none */ }
  /** @type {string[]} */
  let out = [];
  for (const line of text.split('\n')) {
    if (!line.includes('"Read"') && !line.includes('"isCompactSummary"')) continue;
    try {
      const e = JSON.parse(line);
      if (e.isCompactSummary) out = [];
      else if (e.type === 'assistant' && !e.isSidechain && Array.isArray(e.message?.content)) for (const c of e.message.content) if (c?.type === 'tool_use' && c.name === 'Read' && typeof c.input?.file_path === 'string') out.push(c.input.file_path);
    } catch { /* cut off */ }
  }
  return out;
}

// The transcript's user lines, or null when it can't be read.
/** @param {string|null} transcriptPath @returns {TranscriptLine[]|null} */
function lines(transcriptPath) {
  if (!transcriptPath) return null;
  let text;
  try { text = tail(transcriptPath, TAIL); } catch { return null; }
  /** @type {TranscriptLine[]} */
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.includes('"user"')) continue;
    try { out.push(JSON.parse(line)); } catch { /* cut off */ }
  }
  return out;
}
// The person's messages in this session, in order, or null when the transcript can't be read. Not what
// Claude Code puts in a user turn itself: tool results, command output, reminders, agents' reports.
/** @param {string|null} transcriptPath @returns {string[]|null} */
export const personTexts = (transcriptPath) => readTexts(transcriptPath)?.texts || null;
/** The same; others: agents wrote to this session too; last: the last message, '' when it is an agent's. @param {string|null} transcriptPath @returns {{ texts: string[], others: boolean, last: string }|null} */
function readTexts(transcriptPath) {
  const all = lines(transcriptPath);
  if (!all) return null;
  let others = false, last = '';
  /** @type {string[]} */
  const out = [];
  for (const e of all) {
    if (e.type !== 'user' || !byPerson(e) || e.isSidechain || e.isCompactSummary || e.message?.role !== 'user') continue;
    const c = e.message.content;
    const parts = typeof c === 'string' ? [c] : Array.isArray(c) ? c.flatMap((p) => (p && p.type === 'text' && p.text ? [p.text] : [])) : [];
    for (const p of parts) {
      const own = personWrote(p);
      if (!own && p) { others = true; last = ''; }
      else if (isTyped(own) && !/^\s*<command-/.test(own)) { out.push(own); last = own; }
    }
  }
  return { texts: out, others, last };
}

// A message's words: as tokens, whole as they stand with = before them (a repo's name), and the marks of a yes and of other letters.
/** @param {string} text */
export const wordsIn = (text) => [...tokens(text), ...(text.toLowerCase().match(/[a-z0-9][\w.-]*/g) || []).map((w) => `=${w.replace(/[.-]+$/, '')}`), ...marksIn(text), ...(/\S/.test(text) && !/[\p{L}\p{N}]/u.test(text) ? [WORDLESS] : [])];

// The words (as text.js tokens) of the person's messages, or null when the transcript can't be read.
// None of them where only agents wrote: what those say is no reason of the person's.
// latest: only their last message.
/** @param {string|null} transcriptPath @param {{ latest?: boolean }} [opts] @returns {Set<string>|null} */
export function heardWords(transcriptPath, { latest = false } = {}) {
  const { texts = [], others = false, last = '' } = readTexts(transcriptPath) || {};
  if (!texts.length && !others) return null;
  /** @type {Set<string>} */
  const out = new Set();
  for (const p of latest ? [last] : texts) {
    for (const t of wordsIn(p)) out.add(t);
  }
  return out;
}
