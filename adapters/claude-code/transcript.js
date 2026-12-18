// @ts-check
// What the person said in this session, from Claude Code's own transcript of it (path from the
// session start): their messages only, read in memory, nothing kept. host.heard for Claude Code.
import fs from 'node:fs';
import path from 'node:path';
import { tokens } from '../../core/text.js';

/** A line of the transcript (the fields read here). @typedef {{ type?: string, sessionId?: string, promptId?: string, promptSource?: string|null, origin?: { kind?: string }|null, isMeta?: boolean, isSidechain?: boolean, isCompactSummary?: boolean, interruptedByCancel?: boolean, message?: { role?: string, content?: string | Array<{ type?: string, text?: string }> } }} TranscriptLine */

const TAIL = 16 * 1024 * 1024; // the last 16 MB: a long session with large tool output still keeps its earlier messages

// A message that agrees to what was asked ("yes", "ok, go ahead"): its words are stop words, so it is
// marked with YES_MARK, which no token can be.
export const YES_MARK = 'yes!';
const AGREE = /^\s*(?:yes|yep|yeah|ok|okay|sure|go ahead|do it|please do|sounds good)\b/i;

// Text Claude Code wraps around a message that no person typed: a background agent's report, another
// session's message, a teammate's, a channel's, a cloud routine's. And /loop and /schedule: what they
// hold is for the agent to do later, not a rule. (The hook's input has no field for where a message
// came from. A scheduled prompt that fires has no wrapper either: core knows it by its text.)
const WRAPPED = /^\s*(?:<(?:task-notification|cross-session-message|agent-message|teammate-message|channel|routine-fire-payload|system-reminder|local-command-|bash-)[\s>a-z-]|\[SYSTEM NOTIFICATION\b|Another Claude session sent a message\b|\/(?:loop|schedule)\b)/;
/** @param {string} text */
export const isTyped = (text) => !!bashInput(text) || !WRAPPED.test(String(text || ''));
// Only the input wrapper represents the person's own ! command. Output is never input.
/** @param {string} text */
const bashInput = (text) => /^\s*<bash-input>([\s\S]+)<\/bash-input>\s*$/.exec(text)?.[1].trim();
// What Claude Code wrote down about a line: a person's has the origin "human" (or none, in older versions
// and in claude -p); a schedule's, an agent's and another session's say so.
/** @param {TranscriptLine} e */
const byPerson = (e) => !e.isMeta && !e.interruptedByCancel && e.promptSource !== 'system' && (!e.origin || !e.origin.kind || e.origin.kind === 'human');
/** Did a person type the message of this turn? null: not found. @param {string|null} transcriptPath @param {string} turnId @returns {boolean|null} */
export function typedTurn(transcriptPath, turnId) {
  for (const e of lines(transcriptPath) || []) {
    if (e.type === 'user' && !e.isSidechain && e.promptId === turnId && (e.promptSource || typeof e.message?.content === 'string')) return byPerson(e);
  }
  return null;
}

/** @param {string} file @param {number} limit */
function tail(file, limit) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, limit);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    return buf.toString('utf8');
  } finally { fs.closeSync(fd); }
}

// Bash mode can run before Claude Code writes <bash-input>, without a prompt or tool
// hook. Only the very last history entry can be pending. Never search older commands
// or use history for the agent's words checks.
/** @param {string|null} transcriptPath @param {string} sid @param {import('../../core/host.js').Env} env */
export function pendingCommand(transcriptPath, sid, env) {
  if (!transcriptPath || env.CLAUDE_CODE_SESSION_ID !== sid || env.CLAUDE_CODE_SESSION_ATTENDED !== '1') return null;
  const projects = path.dirname(path.dirname(transcriptPath));
  if (path.basename(projects) !== 'projects' || path.basename(transcriptPath) !== sid + '.jsonl') return null;
  try {
    const history = path.join(path.dirname(projects), 'history.jsonl');
    const line = tail(history, 16384).trimEnd().split('\n').at(-1);
    if (!line) return null;
    const { display, timestamp, sessionId } = JSON.parse(line);
    if (sessionId !== sid || typeof display !== 'string' || !display.startsWith('!') || !Number.isSafeInteger(timestamp)) return null;
    const age = Date.now() - timestamp;
    if (age < 0 || age > 10000) return null;
    // On the first command the transcript may not exist yet. Once the input or
    // any subsequent reply has been written, this entry is no longer evidence.
    if ((fs.statSync(transcriptPath, { throwIfNoEntry: false })?.mtimeMs ?? 0) >= timestamp) return null;
    return { command: display.slice(1).trim(), timestamp };
  } catch { return null; }
}

// Include assistant lines only when checking whether a directly entered command is still current.
/** @param {string|null} transcriptPath @param {boolean} [replies] @returns {TranscriptLine[]|null} */
function lines(transcriptPath, replies = false) {
  if (!transcriptPath) return null;
  let text;
  try { text = tail(transcriptPath, TAIL); } catch { return null; }
  /** @type {TranscriptLine[]} */
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.includes('"user"') && !(replies && line.includes('"assistant"'))) continue;
    try { out.push(JSON.parse(line)); } catch { /* cut off */ }
  }
  return out;
}
// The CLI has the transcript path, but no hook input. Match the newest promptId to the
// hook's prompt_id. Never fall back to an older human prompt after a non-human turn.
/** @param {string|null} transcriptPath @param {string} sessionId */
export function currentInput(transcriptPath, sessionId) {
  let replied = false;
  let latest;
  for (const e of (lines(transcriptPath, true) || []).reverse()) {
    if (e.isSidechain) continue;
    if (e.type !== 'user' && e.type !== 'assistant') continue;
    if (e.interruptedByCancel || (e.sessionId && e.sessionId !== sessionId)) return null;
    if (e.promptId && latest && latest !== e.promptId) return null;
    latest ||= e.promptId;
    if (e.type === 'assistant') { replied = true; continue; }
    const c = e.message?.content;
    if (Array.isArray(c) && c.some((part) => part?.type === 'tool_result')) { replied = true; continue; }
    if (e.message?.role !== 'user' || !byPerson(e) || e.isCompactSummary || !e.promptId) return null;
    const text = typeof c === 'string' ? c : Array.isArray(c) && c.find((part) => part?.type === 'text')?.text;
    if (!text || !text.trim() || !isTyped(text) || /^\s*<command-/.test(text)) return null;
    const command = bashInput(text);
    if (command && replied) return null;
    return { id: e.promptId, command, text };
  }
  return null;
}

// The person's messages in this session, in order, or null when the transcript can't be read. Not what
// Claude Code puts in a user turn itself: tool results, command output, reminders, agents' reports.
/** @param {string|null} transcriptPath @returns {string[]|null} */
export function personTexts(transcriptPath) {
  const all = lines(transcriptPath);
  if (!all) return null;
  /** @type {string[]} */
  const out = [];
  for (const e of all) {
    if (e.type !== 'user' || !byPerson(e) || e.isSidechain || e.isCompactSummary || e.message?.role !== 'user') continue;
    const c = e.message.content;
    if (Array.isArray(c) && c.some((part) => part?.type === 'tool_result')) continue;
    const parts = typeof c === 'string' ? [c] : Array.isArray(c) ? c.flatMap((p) => (p && p.type === 'text' && p.text ? [p.text] : [])) : [];
    // A previous ! action never gives the agent consent on a later turn.
    for (const p of parts) {
      if (!isTyped(p) || /^\s*<command-/.test(p)) continue;
      const command = bashInput(p);
      if (!command || e === all.at(-1)) out.push(command || p);
    }
  }
  return out;
}

// The words (as text.js tokens) of the person's messages, or null when the transcript can't be read.
// latest: only their last message.
/** @param {string|null} transcriptPath @param {{ latest?: boolean }} [opts] @returns {Set<string>|null} */
export function heardWords(transcriptPath, { latest = false } = {}) {
  const texts = personTexts(transcriptPath);
  if (!texts || !texts.length) return null;
  /** @type {Set<string>} */
  const out = new Set();
  for (const p of latest ? texts.slice(-1) : texts) {
    for (const t of tokens(p)) out.add(t);
    if (AGREE.test(p)) out.add(YES_MARK);
  }
  return out;
}
