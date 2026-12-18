// @ts-check
// The CLI and the before-tool hook must agree on which command a shell invocation runs.
/** @import { Options } from './place.js' */
/** What a command is given. @typedef {{ pos: string[], opt: Options }} Args */

const BOOLEAN = new Set(['all', 'as-is', 'json', 'staged']);

// --flag value, --flag=value; boolean flags never take a value (so `--all hold` keeps `hold`).
/** @param {string[]} argv @returns {Args} */
export function parseArgs(argv) {
  /** @type {string[]} */
  const pos = [];
  /** @type {Options} */
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (BOOLEAN.has(k)) opt[k] = v === undefined ? true : !/^(0|false|no)$/i.test(v);
      else {
        const val = v !== undefined ? v : i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[++i] : true;
        // --room can be given more than once (one per tie): the names add up.
        opt[k] = k === 'room' && typeof opt.room === 'string' && typeof val === 'string' ? `${opt.room},${val}` : val;
      }
    } else pos.push(a);
  }
  return { pos, opt };
}

// Read-only commands (including the staged check) work without a session.
/** @param {string} name @param {string} [sub] */
export function changesRules(name, sub) {
  if (name === 'shared' || name === 'team') return !!sub && sub !== 'status' && sub !== 'show';
  return ['place', 'remember', 'end', 'move'].includes(name);
}
/** @param {string} name @param {string} [sub] */
export const needsPerson = (name, sub) => changesRules(name, sub) || (name === 'stats' && (sub === 'on' || sub === 'off')) || (name === 'hook' && (sub === 'install' || sub === 'remove'));
