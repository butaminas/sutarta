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

/** @typedef {'hold'|'task'|'moment'|'note'|'block'} KeptKind */
// The kinds sutarta keeps itself, and what each can't do without.
/** @param {unknown} kind @returns {kind is KeptKind} */
export const isKept = (kind) => typeof kind === 'string' && Object.hasOwn(KEPT, kind);
/** @type {Record<KeptKind, { need: string[], msg: string }>} */
export const KEPT = {
  hold: { need: ['until', 'paths'], msg: "sutarta remember: a hold needs --until '<what ends it, in their words>' --ends '<its last day as YYYY-MM-DD, or the branch whose merge ends it; none when it is neither>' and --paths '<what it covers>'" },
  task: { need: ['task'], msg: 'sutarta remember: a task rule needs --task \'<the kind of task it is for, e.g. "cutting a version">\'' },
  moment: { need: ['before', 'run'], msg: 'sutarta remember: a moment rule needs --before \'<the command it comes before, e.g. "git commit">\' and --run \'<the command that must run first>\'' },
  note: { need: ['about'], msg: "sutarta remember: a note needs --about '<the topics that bring it up in the other repos, comma-separated, in the words someone working there would use: login, logout, user session>'" },
  block: { need: [], msg: "sutarta remember: a block needs --run '<every command that breaks the rule, comma-separated, as the project spells them (package scripts too)>' and/or --paths '<the files it protects>'" },
};
// Comma-separated values. A comma inside quotes belongs to its value: psql -c "drop table a, b" is one command.
export const list = (/** @type {string} */ v) => (v.match(/(?:(?<![^\s=,])(?:"[^"]*"|'[^']*')|[^,])+/g) || []).map((x) => x.trim().replace(/^\.\//, '')).filter(Boolean);
// Is everything there that a kept rule can't do without? The command refuses one that isn't, before anything else.
/** @param {Options} opt */
export const complete = (opt) => {
  const given = (/** @type {string} */ k) => typeof opt[k] === 'string' && !!String(opt[k]).trim();
  return isKept(opt.kind) && ['text', 'who', 'why', ...KEPT[opt.kind].need].every((k) => given(k) || (k === 'until' && given('ends'))) && (opt.kind !== 'block' || given('run') || given('paths'));
};

// The options each command takes. Any other is refused (exit 2), so a flag this version doesn't know
// is never silently dropped (a hold given --repos by a newer skill would otherwise apply everywhere).
/** @type {Record<string, string[]>} */
const FLAGS = {
  help: [], status: [], stats: ['all', 'since'], report: ['since', 'names'],
  place: ['kind', 'text', 'who', 'when', 'why', 'where', 'failed', 'repos', 'room', 'from', 'decline', 'until', 'ends', 'passed-on'],
  remember: ['kind', 'text', 'who', 'when', 'why', 'until', 'ends', 'paths', 'task', 'trigger', 'before', 'run', 'written', 'start', 'about', 'audience', 'repos', 'room', 'files', 'for', 'replaces', 'passed-on'],
  end: ['who', 'why', 'passed-on'], restore: [], trust: [],
  move: ['to'],
  team: ['team', 'as', 'join', 'name'],
  shared: ['team', 'as', 'join', 'name'],
  list: ['all', 'kind', 'task', 'json', 'everywhere', 'waiting'],
  why: [], check: ['staged'], hook: [],
};
/** @param {string} name @param {Options} opt */
export const unknownOptions = (name, opt) => Object.keys(opt).filter((k) => !(Object.hasOwn(FLAGS, name) ? FLAGS[name] : []).includes(k));
/** Is it a command there is none of, or with an option it doesn't know? All it gets is the usage error. @param {string[]} argv */
export function isUnknown(argv) {
  const { pos, opt } = parseArgs(argv);
  if (!pos.length || opt.help !== undefined || pos.includes('-h')) return false;
  return !Object.hasOwn(FLAGS, pos[0]) || unknownOptions(pos[0], opt).length > 0;
}
