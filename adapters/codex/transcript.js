// @ts-check
// What Codex wrote down about a session (its rollout file: one JSON object a line). A hook isn't told how a
// command ended, only what it printed; the exit code stands there, under the call's id. Codex's docs say the
// format may change: what isn't found is "not known", never a guess.
import fs from 'node:fs';
import { tokens } from '../../core/text.js';
import { marksIn } from '../../core/heard.js';
import { tail } from '../claude-code/transcript.js';

/** @typedef {{ type?: string, id?: string, exit_code?: number|null, content?: { type?: string, text?: string }[] }} Item */
/** @typedef {{ type?: string, payload?: { type?: string, source?: unknown, item?: Item } }} Line */

const TAIL = 8 * 1024 * 1024;
const WAIT_MS = 1000; // a command that took long is written down by another task of Codex, maybe just after the hook starts

/** @param {string|null} file @param {string} has a piece of text the line holds @returns {Item[]|null} */
function items(file, has) {
  let text;
  try { text = tail(String(file), TAIL); } catch { return null; }
  return text.split('\n').flatMap((l) => {
    if (!l.includes(has)) return [];
    try { const { payload: p } = /** @type {Line} */ (JSON.parse(l)); return p?.type === 'item_completed' && p.item ? [p.item] : []; } catch { return []; }
  });
}

/** How a finished command ended, or null when it isn't written down. @param {string|null} file @param {string} id */
export function exitCode(file, id) {
  if (!file || !id) return null;
  for (const start = Date.now(); ;) {
    const found = items(file, JSON.stringify(id));
    const code = found?.find((x) => x.id === id && typeof x.exit_code === 'number')?.exit_code;
    if (code !== undefined || !found || Date.now() - start > WAIT_MS) return code ?? null;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
  }
}

/** The words of the messages sent in this session, or null. Codex doesn't say who sent one, so they only serve to check that a reason was given, never as a yes. @param {string|null} file @returns {Set<string>|null} */
export function heardWords(file) {
  const texts = file && items(file, '"UserMessage"')?.flatMap((x) => (x.type === 'UserMessage' ? x.content || [] : []).flatMap((c) => c.text || []));
  if (!texts || !texts.length) return null;
  return new Set(texts.flatMap((t) => [...tokens(t), ...marksIn(t)]));
}

/** Was the session started by `codex exec`, where nobody can answer? The first line says so. @param {string|null} file */
export function headless(file) {
  if (!file) return false;
  try {
    const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(1024 * 1024);
    let n; try { n = fs.readSync(fd, buf, 0, buf.length, 0); } finally { fs.closeSync(fd); }
    return /** @type {Line} */ (JSON.parse(buf.toString('utf8', 0, n).split('\n')[0])).payload?.source === 'exec';
  } catch { return false; }
}
