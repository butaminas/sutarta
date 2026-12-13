// What the person said in this session, from Claude Code's own transcript of it (path from the
// session start): their messages only, read in memory, nothing kept. host.heard for Claude Code.
import fs from 'node:fs';
import { tokens } from '../../core/text.js';

const TAIL = 16 * 1024 * 1024; // the last 16 MB: a long session with large tool output still keeps its earlier messages

// A message that agrees to what was asked ("yes", "ok, go ahead"): its words are stop words, so it is
// marked with YES_MARK, which no token can be.
export const YES_MARK = 'yes!';
const AGREE = /^\s*(?:yes|yep|yeah|ok|okay|sure|go ahead|do it|please do|sounds good)\b/i;

// The person's messages in this session, in order, or null when the transcript can't be read. Not what
// Claude Code puts in a user turn itself: tool results, command output, reminders, agents' reports.
export function personTexts(transcriptPath) {
  if (!transcriptPath) return null;
  let text;
  try {
    const fd = fs.openSync(transcriptPath, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const len = Math.min(size, TAIL);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      text = buf.toString('utf8');
    } finally { fs.closeSync(fd); }
  } catch { return null; }
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.includes('"user"')) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== 'user' || e.isMeta || e.isSidechain || e.isCompactSummary || e.message?.role !== 'user') continue;
    const c = e.message.content;
    const parts = typeof c === 'string' ? [c] : Array.isArray(c) ? c.filter((p) => p && p.type === 'text').map((p) => p.text) : [];
    for (const p of parts) if (!/^\s*<(?:command-|local-command-|system-reminder|bash-|task-notification|teammate-message)/.test(p)) out.push(String(p));
  }
  return out;
}

// The words (as text.js tokens) of the person's messages, or null when the transcript can't be read.
// latest: only their last message.
export function heardWords(transcriptPath, { latest = false } = {}) {
  const texts = personTexts(transcriptPath);
  if (!texts || !texts.length) return null;
  const out = new Set();
  for (const p of latest ? texts.slice(-1) : texts) {
    for (const t of tokens(p)) out.add(t);
    if (AGREE.test(p)) out.add(YES_MARK);
  }
  return out;
}
