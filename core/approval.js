// @ts-check
// The sutarta commands that take a protection away or change how the repo works. When the agent is about
// to run one, the host asks the person (session.js), and the command runs only with the single-use token
// that came with their approval. Every other command, saving included, needs none of this.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from './args.js';
import { realish } from './repos.js';
import { commands } from './shell.js';
import { shortHash } from './store.js';

/** @import { Args } from './args.js' */
/** @import { Store } from './store.js' */
/** does: as the person reads it in the prompt; why: the reason it is on the list; self: where the person can run it without being asked, if not their own terminal. @typedef {{ is: (a: Args) => boolean, does: string, why: string, self?: string }} Sensitive */

/** @type {Sensitive[]} */
export const SENSITIVE = [
  // Every kind, a hold too: one whose end sutarta can check ends by itself, with no command. What is left
  // for `end` is a condition only a person can vouch for.
  { is: ({ pos }) => pos[0] === 'end', does: 'ends a rule', why: 'nothing holds the agent to it afterwards' },
  { is: ({ pos, opt }) => pos[0] === 'move' && opt.to === 'me', does: 'takes a rule out of the shared space', why: 'it ends for everyone else who reads that space' },
  { is: ({ pos, opt }) => pos[0] === 'place' && opt.decline !== undefined, does: 'drops a rule agreed for this repo', why: 'this repo is no longer told about it' },
  { is: ({ pos }) => pos[0] === 'shared' && pos[1] === 'remove', does: 'removes a shared space from this machine', why: 'all the rules kept there stop applying here', self: 'after ! in this session' },
  { is: ({ pos }) => pos[0] === 'hook' && pos[1] === 'install', does: 'installs a git hook that checks each commit', why: 'it changes how git works in this checkout, for the person too' },
  { is: ({ pos }) => pos[0] === 'hook' && pos[1] === 'remove', does: 'removes the git hook that checks each commit', why: 'commits that break a hold or a block go through again' },
  { is: ({ pos }) => pos[0] === 'stats' && pos[1] === 'off', does: 'turns usage stats off and deletes the counts kept so far', why: 'the counts can\'t be brought back' },
];

/** The entry a command falls under, or undefined. @param {string[]} argv */
export function sensitive(argv) {
  const args = parseArgs(argv);
  if (args.opt.help !== undefined || args.pos.includes('-h')) return undefined; // prints the help
  return SENSITIVE.find((x) => x.is(args));
}

/** The id of the rule a command is about, as the command itself reads it. @param {string[]} argv @returns {unknown} */
export function ruleOf(argv) {
  const { pos, opt } = parseArgs(argv);
  return pos[0] === 'place' ? opt.from : pos[1];
}

/** The arguments of each sutarta command a line runs: by name, or its own file, also through a shell or Node. @param {string} command @param {string} cwd */
export function calls(command, cwd) {
  if (!/sutarta|\bentry\.cjs\b/.test(command)) return [];
  return commands(unprinted(command)).flatMap(({ argv }) => {
    if (argv[0] === 'sutarta') return [argv.slice(1)];
    const i = argv.findIndex((w) => /(?:^|\/)(?:sutarta|entry\.cjs)$/.test(w));
    if (i < 0 || (i > 0 && !/^(?:(?:ba|z|da|k)?sh|node)$/.test(path.basename(argv[0]))) || !isOurs(path.resolve(cwd, argv[i]))) return [];
    return [argv.slice(argv[i].endsWith('entry.cjs') ? i + 2 : i + 1)];
  });
}
// A file of sutarta's (this copy or another), not another project's of the same name.
/** @param {string} file */
function isOurs(file) {
  try { return JSON.parse(fs.readFileSync(path.join(path.dirname(fs.realpathSync(file)), '../package.json'), 'utf8')).name === 'sutarta'; } catch { return false; }
}
// Without the text of quoted heredocs that is only printed or written; what a shell gets, it runs.
/** @param {string} command */
const unprinted = (command) => command.replace(/^(.*(?<!<)<<-?\s*(['"])([^'"\n]+)\2.*)\n(?:.*\n)*?\t*\3$/gm, (all, head) => (
  commands(head).some((c) => /^(?:(?:ba|z|da|k)?sh|eval|source|\.|ssh)$/.test(path.basename(c.argv[0]))) ? all : head));

// What is kept of a token: a hash tied to the command and the folder it was given for, in short groups
// that the store's secret filter lets through.
/** @param {string} token @param {string} cwd @param {string[]} argv */
const mark = (token, cwd, argv) => shortHash(JSON.stringify([token, realish(cwd), argv]), 32).replace(/(.{8})(?=.)/g, '$1.');

/** A token for one run of this command, or null. @param {Store} store @param {string|null} sid @param {string} cwd @param {string[]} argv */
export function issue(store, sid, cwd, argv) {
  if (!sid || store.readOnly) return null;
  const token = crypto.randomBytes(16).toString('hex');
  store.updateSession(sid, (cur) => { cur.approvals = [...(cur.approvals || []), mark(token, cwd, argv)].slice(-20); });
  return token;
}

/** The person's next message: an approval not used by then was declined. @param {Store} store @param {string} sid */
export function dropUnused(store, sid) {
  if (!store.readOnly && store.getSession(sid).approvals?.length) store.updateSession(sid, (cur) => { cur.approvals = []; });
}

/** Was this run approved? Its token is used up. @param {Store} store @param {string} sid @param {string} cwd @param {string[]} argv @param {string} token */
export function spend(store, sid, cwd, argv, token) {
  const want = mark(token, cwd, argv);
  if (!(store.getSession(sid).approvals || []).includes(want)) return false;
  let ok = false;
  store.updateSession(sid, (cur) => { // under the store's lock: two runs at once can't both have it
    const had = cur.approvals || [];
    ok = had.includes(want);
    cur.approvals = had.filter((x) => x !== want);
  });
  return ok;
}
