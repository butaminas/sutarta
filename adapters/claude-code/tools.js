// @ts-check
// Claude Code's tools as the engine's tool calls (core/host.js, ToolCall): which tool reads, writes
// or runs a shell command, and what a write changes.
import fs from 'node:fs';
import { readSafe } from '../../core/lines.js';

/** @import { ToolCall } from '../../core/host.js' */
/** One replacement of an Edit or MultiEdit. @typedef {{ old_string?: string, new_string?: string, replace_all?: boolean }} EditInput */
/** What Claude gives a tool (the fields read here). @typedef {EditInput & { file_path?: string, notebook_path?: string, command?: string, content?: string, new_source?: string, edits?: EditInput[] }} ToolInput */
/** What a shell command gave back. @typedef {{ stdout?: string, stderr?: string }} ToolResponse */

const WRITES = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit'];
/** @param {string|undefined} tool @returns {ToolCall['kind']} */
const kindOf = (tool) => (tool === 'Read' ? 'read' : tool === 'Bash' ? 'shell' : WRITES.includes(tool || '') ? 'write' : 'other');

// The file's text before and after an Edit, Write or MultiEdit (null if an edit wouldn't apply).
/** @param {string|undefined} tool @param {ToolInput} input @param {string} absFile @returns {{ before: string, after: string }|null} */
export function afterEdit(tool, input, absFile) {
  const before = fs.existsSync(absFile) ? readSafe(absFile) : '';
  if (tool === 'Write') return { before, after: String(input.content ?? '').replace(/\r\n/g, '\n') };
  const apply = (/** @type {string} */ text, /** @type {EditInput} */ e) => {
    const o = String(e.old_string ?? ''), n = String(e.new_string ?? '');
    if (!o) return text === '' ? n : null;
    if (!text.includes(o)) return null;
    return e.replace_all ? text.split(o).join(n) : text.replace(o, () => n);
  };
  if (tool === 'Edit') { const after = apply(before, input); return after == null ? null : { before, after }; }
  if (tool === 'MultiEdit') {
    let t = before;
    for (const e of input.edits || []) { const next = apply(t, e); if (next == null) return null; t = next; }
    return { before, after: t };
  }
  return null;
}

// The text a write tool adds.
/** @param {string|undefined} tool @param {ToolInput} input */
export function newText(tool, input) {
  if (tool === 'Write') return String(input.content ?? '');
  if (tool === 'Edit') return String(input.new_string ?? '');
  if (tool === 'MultiEdit') return (input.edits || []).map((e) => e.new_string ?? '').join('\n');
  if (tool === 'NotebookEdit') return String(input.new_source ?? '');
  return '';
}

// Before the call: absFile resolves the path (the edit is computed from the file as it is now).
/** @param {string|undefined} tool @param {ToolInput} [ti] @param {(file: string) => string} [resolve] */
export function beforeCall(tool, ti = {}, resolve = (f) => f) {
  const kind = kindOf(tool);
  const file = ti.file_path || ti.notebook_path;
  /** @type {ToolCall} */
  const call = { kind, file, command: ti.command };
  if (kind === 'write') {
    call.notebook = tool === 'NotebookEdit';
    // Read from disk only when a check asks for it.
    /** @type {ToolCall['edit']} */
    let edit;
    Object.defineProperty(call, 'edit', { enumerable: true, get: () => (edit !== undefined ? edit : (edit = file && !call.notebook ? afterEdit(tool, ti, resolve(file)) : null)) });
    call.text = newText(tool, ti);
  }
  return call;
}

// After the call worked: what was added (Edit, Write, MultiEdit) and the command's output.
/** @param {string|undefined} tool @param {ToolInput} [ti] @param {ToolResponse|null} [response] */
export function afterCall(tool, ti = {}, response = {}) {
  const kind = kindOf(tool);
  /** @type {ToolCall} */
  const call = { kind, file: ti.file_path || ti.notebook_path, command: ti.command };
  if (kind === 'write') {
    call.notebook = tool === 'NotebookEdit';
    call.text = [ti.new_string, ti.content, ...(Array.isArray(ti.edits) ? ti.edits.map((e) => e && e.new_string) : [])].filter((x) => typeof x === 'string').join('\n');
  }
  if (kind === 'shell') { const r = response || {}; call.output = [r.stdout, r.stderr].filter((x) => typeof x === 'string').join('\n'); }
  return call;
}

// After the call failed.
/** @param {string|undefined} tool @param {ToolInput} [ti] @param {string} [error] @param {boolean} [interrupted] @returns {ToolCall} */
export function failedCall(tool, ti = {}, error, interrupted) {
  return { kind: kindOf(tool), file: ti.file_path || ti.notebook_path, command: ti.command, error, interrupted: interrupted === true };
}
