// @ts-check
// The sutarta commands that take a protection away or change how the repo works. When the agent is about
// to run one, the host asks the person (session.js), and the command runs only with the single-use token
// that came with their approval. Every other command, saving included, needs none of this.
import crypto from 'node:crypto';
import { parseArgs } from './args.js';
import { realish } from './repos.js';
import { shortHash } from './store.js';

/** @import { Args } from './args.js' */
/** @import { Store } from './store.js' */
/** does: as the person reads it in the prompt; why: the reason it is on the list. @typedef {{ is: (a: Args) => boolean, does: string, why: string }} Sensitive */

/** @type {Sensitive[]} */
export const SENSITIVE = [
  // Every kind, a hold too: one whose end sutarta can check ends by itself, with no command. What is left
  // for `end` is a condition only a person can vouch for.
  { is: ({ pos }) => pos[0] === 'end', does: 'ends a rule', why: 'nothing holds the agent to it afterwards' },
  { is: ({ pos, opt }) => pos[0] === 'move' && opt.to === 'me', does: 'takes a rule out of the shared space', why: 'it ends for everyone else who reads that space' },
  { is: ({ pos, opt }) => pos[0] === 'place' && opt.decline !== undefined, does: 'drops a rule agreed for this repo', why: 'this repo is no longer told about it' },
  { is: ({ pos }) => pos[0] === 'shared' && pos[1] === 'remove', does: 'removes a shared space from this machine', why: 'all the rules kept there stop applying here' },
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
