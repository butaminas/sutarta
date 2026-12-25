// @ts-check
// pi's session file: one JSON object a line. What the person sent stands there as a message with the role "user"; what
// an extension added is of another type.
import { tokens, withoutToolText } from '../../core/text.js';
import { marksIn } from '../../core/heard.js';
import { tail } from '../claude-code/transcript.js';

/** @typedef {{ type?: string, message?: { role?: string, content?: string|{ type?: string, text?: string }[] } }} Line */

// pi puts the text of files given with @ in front of the message, each in <file name="…">…</file>. A file can hold such
// a closing tag itself, so all up to the last one goes.
/** What the person wrote themselves of a message. @param {string} text */
export const personPart = (text) => withoutToolText(text.replace(/<file name="[^"\n]*">[\s\S]*<\/file>/, '\n')).trim();

/** The words of the messages sent in this session, or null. `pi -p`, run by the agent, sends one like the person, so they only serve to check that a reason was given, never as a yes. @param {string|null} file @returns {Set<string>|null} */
export function heardWords(file) {
  let text;
  try { text = file ? tail(file, 8 * 1024 * 1024) : ''; } catch { return null; }
  const texts = text.split('\n').flatMap((l) => {
    if (!l.includes('"user"')) return [];
    try {
      const { type, message } = /** @type {Line} */ (JSON.parse(l));
      if (type !== 'message' || message?.role !== 'user') return [];
      return typeof message.content === 'string' ? [message.content] : (message.content || []).flatMap((c) => (c.type === 'text' && c.text ? [c.text] : []));
    } catch { return []; }
  });
  return texts.length ? new Set(texts.map(personPart).flatMap((t) => [...tokens(t), ...marksIn(t)])) : null;
}
