// @ts-check
// The sutarta command's arguments, read the same way by the command and by the check before it runs.
/** @import { Options } from './place.js' */
/** What a command is given. twice: options given more than once, of which only the last counts. @typedef {{ pos: string[], opt: Options, twice?: string[] }} Args */

const BOOLEAN = new Set(['all', 'json', 'staged']);

// --flag value, --flag=value; boolean flags never take a value (so `--all hold` keeps `hold`).
/** @param {string[]} argv @returns {Args} */
export function parseArgs(argv) {
  /** @type {string[]} */
  const pos = [];
  /** @type {Options} */
  const opt = {};
  /** @type {string[]} */
  const twice = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (Object.hasOwn(opt, k) && k !== 'room') twice.push(k);
      if (BOOLEAN.has(k)) opt[k] = v === undefined ? true : !/^(0|false|no)$/i.test(v);
      else {
        const val = v !== undefined ? v : i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[++i] : true;
        // --room can be given more than once (one per tie): the names add up.
        opt[k] = k === 'room' && typeof opt.room === 'string' && typeof val === 'string' ? `${opt.room},${val}` : val;
      }
    } else pos.push(a);
  }
  return twice.length ? { pos, opt, twice } : { pos, opt };
}
