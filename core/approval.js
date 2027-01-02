// @ts-check
// The sutarta commands that take a protection away or change how the repo works. When the agent is about
// to run one, the host asks the person (session.js), and the command runs only with the single-use token
// that came with their approval. Every other command, saving included, needs none of this.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from './args.js';
import { realish } from './repos.js';
import { findInRooms, rooms } from './route.js';
import { commands } from './shell.js';
import { sutartaSafe } from './guards.js';
import { lessens } from './replace.js';
import { ID_RE, openStore, roomYes, shortHash } from './store.js';
import { connectsTo, coverPattern, oneLine, ownerSaid, pickTeam, placeOf, repoKey, saidLocation, savedPlaces, teamConfig } from './team.js';

/** @import { Args } from './args.js' */
/** @import { Env, Host } from './host.js' */
/** @import { Lessened } from './replace.js' */
/** @import { ReadableRoom } from './route.js' */
/** @import { Store } from './store.js' */
/** @import { Project } from './types.js' */
/** does: as the person reads it in the prompt; why: the reason it is on the list; here: the person runs it inside the session where the host has a way (words.typedHere), not in their own terminal; own: only there, no approval is enough. @typedef {{ is: (a: Args) => boolean, does: string, why: string, here?: boolean, own?: boolean }} Sensitive */
/** Sharing with a place the person didn't choose, or for an owner they didn't name (either is what they have to write). @typedef {{ does: string, place: string|null, owner?: string, here?: undefined }} Unnamed */
/** Where a command would run. @typedef {{ host: Host, project: () => Project, store?: () => Store }} At */

/** @type {Sensitive[]} */
export const SENSITIVE = [
  // Every kind, a hold too: one whose end sutarta can check ends by itself, with no command. What is left
  // for `end` is a condition only a person can vouch for.
  { is: ({ pos }) => pos[0] === 'end', does: 'ends a rule', why: 'nothing holds the agent to it afterwards' },
  { is: ({ pos, opt }) => pos[0] === 'move' && opt.to === 'me', does: 'takes a rule out of the shared space', why: 'it ends for everyone else who reads that space' },
  { is: ({ pos, opt }) => pos[0] === 'place' && opt.decline !== undefined, does: 'drops a rule agreed for this repo', why: 'this repo is no longer told about it' },
  { is: ({ pos }) => pos[0] === 'shared' && pos[1] === 'remove', does: 'removes a shared space', why: 'all the rules kept there stop applying here, and in a folder for everyone who uses it', here: true },
  { is: ({ pos }) => pos[0] === 'hook' && pos[1] === 'install', does: 'installs a git hook that checks each commit', why: 'it changes how git works in this checkout, for the person too' },
  { is: ({ pos }) => pos[0] === 'hook' && pos[1] === 'remove', does: 'removes the git hook that checks each commit', why: 'commits that break a hold or a block go through again' },
  { is: ({ pos }) => pos[0] === 'stats' && pos[1] === 'off', does: 'turns usage stats off and deletes the counts kept so far', why: 'the counts can\'t be brought back' },
  { is: ({ pos }) => pos[0] === 'trust' && pos.length > 1 && !['off', 'remove'].includes(pos[1]), does: 'lets words in a message stand for the person\'s approval', why: 'whoever can write to a session could then end a rule', own: true },
];

/** The entry a command falls under, or undefined. at: also look at where it would share rules. @param {string[]} argv @param {At} [at] @returns {Sensitive|Unnamed|Lessened|undefined} */
export function sensitive(argv, at) {
  const args = parseArgs(argv);
  if (args.opt.help !== undefined || args.pos.includes('-h')) return undefined; // prints the help
  return SENSITIVE.find((x) => x.is(args)) || (at && (unnamed(args, at) || replaces(args, at))) || undefined;
}
// A rule that takes the place of another needs the person only when less would hold (replace.js).
/** @param {Args} args @param {At} at */
function replaces({ pos: [name], opt }, { host, project, store }) {
  return name === 'remember' ? lessens(opt, () => replacing(host, project(), store)) : null;
}
/** Where the rules to replace are looked up. @param {Host} host @param {Project} project @param {() => Store} [store] */
export function replacing(host, project, store = () => openStore(project, { data: host.dataRoot, env: host.env, push: 'none', hostName: host.name })) {
  return { store: store(), project, dataRoot: host.dataRoot || '', env: host.env };
}

// Sharing rules with a place needs the person's choice of it. `use` is that choice when the place stands in
// their own messages. The other commands act on what is set, which may come from an environment variable or a
// repo's settings: a place in the setting the person saved, or one they said yes to before, is theirs; an
// address merely mentioned is not. For any other the prompt asks them, naming it and who reads the rules
// there. null: nothing to ask, or the command itself refuses it, with the same reading of the setting.
/** What comes after `shared` and does that. */
export const PLACES = ['use', 'cover', 'connect', 'accept'];
// An address or a name in it can be anyone's text: on one line.
const plainly = (/** @type {string} */ t) => oneLine(t, 2000);
/** @param {Args} args @param {At} at @returns {Unnamed|null} */
function unnamed({ pos: [name, sub, what], opt }, { host, project }) {
  if (!/^(?:shared|team)$/.test(name) || !PLACES.includes(sub)) return null;
  const dataRoot = host.dataRoot || '', texts = host.texts ? host.texts() : null;
  const readers = (/** @type {boolean} */ folder) => (folder ? 'a folder: every agent and person who can open it reads them' : 'everyone who can read that git repo reads them');
  const unread = "what the person writes can't be read here";
  if (sub === 'use') {
    const loc = placeOf(what, { dataRoot });
    return loc.no !== undefined || saidLocation(texts, what, { dataRoot }) ? null
      : { place: what, does: plainly(`shares this project's rules in ${loc.url}${host.texts ? ", a place not named in the person's own messages" : `, and ${unread}`} (${readers(loc.kind === 'folder')})`) };
  }
  const cfg = teamConfig(host.env, { dataRoot });
  if (!cfg || cfg.error !== undefined) return null;
  const chosen = savedPlaces(host);
  const theirs = (/** @type {{ id: string }} */ l) => chosen.some((c) => c.id === l.id) || roomYes(dataRoot, l.id, project().key);
  const from = "a place that isn't in the setting the person saved and that they haven't approved before";
  const want = typeof opt.team === 'string' ? opt.team : null;
  if (sub === 'cover') {
    const c = coverPattern(what), team = pickTeam(cfg, want).team;
    if (c.error !== undefined || !team) return null;
    const named = ownerSaid(texts, c.owner), known = theirs(team);
    if (named && known) return null;
    const why = [...(known ? [] : [`that is ${from}`]), ...(named ? [] : [host.texts ? `"${c.owner}" isn't named in the person's own messages` : unread])];
    return { place: known ? null : team.url, ...(named ? {} : { owner: c.owner }), does: plainly(`shares the rules of every repo in ${c.pattern}, their own holds and blocks too, in ${team.url} (${readers(team.kind === 'folder')}), and ${why.join(', and ')}`) };
  }
  if (sub === 'accept') {
    const room = roomOf(rooms(dataRoot, host.env), what);
    if (!room || !room.transport.leavesMachine || theirs(room)) return null; // a folder needs no yes: it does nothing
    return { place: room.url, does: plainly(`shares the rules of every project ${room.url} lists, now or later, not only this one, with that space, ${from} (${readers(false)})`) };
  }
  const key = repoKey(project()), team = key ? connectsTo(dataRoot, cfg, key, want).team : null;
  if (!team || theirs(team)) return null;
  const folder = team.kind === 'folder';
  return { place: team.url, does: plainly(`shares this project's rules${folder ? '' : ', and those of every other project it lists,'} in ${team.url}, ${from} (${readers(folder)})`) };
}

// The rule `end`, `move` or `place --from` acts on, and the shared space it was found in (null: this
// project's own). The command and the question about it both ask here, so they can't mean two things.
/** @param {Args} args the command's name first @param {{ store: Store, dataRoot: string|null, env: Env }} at */
export function ruleOf({ pos: [name, first], opt }, { store, dataRoot, env }) {
  const id = String(name === 'place' ? opt.from : first);
  if (!/^(?:end|move|place)$/.test(name) || !ID_RE.test(id)) return null;
  const own = name === 'place' ? null : store.read(id); // what is kept for this repo to place is in a space
  if (own) return { m: own, room: null };
  return name === 'move' ? null : findInRooms(dataRoot, env, id, store.hostName);
}

/** The shared space `shared remove`, `show` or `accept` names, by name, address or folder; null when it isn't exactly one. @param {ReadableRoom[]} all @param {string|undefined} want */
export function roomOf(all, want) {
  const r = all.filter((x) => x.name === want || x.url === want || x.dir === want);
  return r.length === 1 ? r[0] : null;
}

/** The arguments of each sutarta command a line runs: by name, or its own file, also through a shell or Node. @param {string} command @param {string} cwd */
export function calls(command, cwd) {
  if (!/sutarta|\bentry\.cjs\b/.test(command)) return [];
  return commands(asQuoted(unredirected(uncommented(unprinted(command))))).flatMap(({ argv }) => {
    if (argv[0] === 'sutarta') return [argv.slice(1)];
    const i = argv.findIndex((w) => /(?:^|\/)(?:sutarta|entry\.cjs)$/.test(w));
    if (i < 0 || (i > 0 && !/^(?:(?:ba|z|da|k)?sh|node)$/.test(path.basename(argv[0]))) || !isOurs(path.resolve(cwd, argv[i]))) return [];
    return [argv.slice(argv[i].endsWith('entry.cjs') ? i + 2 : i + 1)];
  });
}
/** The line by which the small command that starts the newest version is known as sutarta's, wherever it stands. */
export const STARTER = '# sutarta: starts the newest version installed';
// A file of sutarta's (this copy or another), not another project's of the same name.
/** @param {string} file */
function isOurs(file) {
  try { if (fs.readFileSync(file, 'utf8').includes(STARTER)) return true; } catch { return false; }
  try { return JSON.parse(fs.readFileSync(path.join(path.dirname(fs.realpathSync(file)), '../package.json'), 'utf8')).name === 'sutarta'; } catch { return false; }
}
// What is quoted in a line: an escaped character, "…" or '…'.
const QUOTED = /\\[^]|"(?:\\[^]|[^"\\])*"|'[^']*'/.source;
/** Is it written plainly, so that what is read here is what runs? */
export const plain = sutartaSafe;
/** @param {string} w */
const word = (w) => (/^(?!=)[\w@%+=:,./-]+$/.test(w) ? w : `'${w.replace(/'/g, "'\\''")}'`);
/** Where the person can run such a command without being asked. @param {Host} host @param {Sensitive|Unnamed|Lessened|undefined} s */
export const where = (host, s) => (!s?.here || !host.words.typedHere ? 'in their own terminal' : host.nested ? `${host.words.typedHere.replace('this session', 'a session')} that wasn't started from inside another agent` : host.words.typedHere);
const COMMAND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/sutarta');
/** A sutarta command for the person's own terminal, which has nothing of the session's. @param {Host} host @param {string[]} argv */
export function inTerminal(host, argv) {
  const set = { SUTARTA_HOST: host.name, SUTARTA_DATA: host.dataRoot, SUTARTA_SHARED: host.env.SUTARTA_SHARED, SUTARTA_LOOK_IN: argv[0] === 'end' ? host.env.SUTARTA_LOOK_IN : undefined };
  const env = Object.entries(set).flatMap(([k, v]) => (v ? [`${k}=${word(v)}`] : []));
  return [...env, 'sh', word(COMMAND), ...argv.map(word)].join(' ');
}
// Ending a rule takes a reason: without one, or with an empty one, the command would only fail in their terminal.
/** @param {string[]} argv */
function reasoned(argv) {
  const why = argv[0] === 'end' ? parseArgs(argv).opt.why : 'n/a';
  if (typeof why === 'string' && why.trim()) return argv;
  return [...argv.filter((a, i) => !/^--why(?:=|$)/.test(a) && !(argv[i - 1] === '--why' && !a.trim())), '--why', 'the person ended it'];
}
/** Which folder that is: for a line with more in it, a cd may stand before the command. */
export const HERE = 'in this folder', THERE = 'in the folder that line would have run it in';
/** How the person runs it themselves, with the whole command: their terminal has no sutarta of its own. @param {Host} host @param {Sensitive|Unnamed|Lessened|undefined} s @param {string[]} argv @param {string} [folder] */
export function themselves(host, s, argv, folder = HERE) {
  if (s?.here && host.words.typedHere) return `${where(host, s)}.`;
  return `in their own terminal, ${folder}:\n${inTerminal(host, reasoned(argv))}`;
}
/** For a host that can't ask the person: it is left to them. argv: null when it can't be read. @param {Host} host @param {string[]|null} argv @param {string} [folder] @param {Sensitive|Lessened} [s] */
export function leftToThem(host, argv, folder, s) {
  if (!argv) return 'Run it once more with the id and each text written out, to get the command the person can run themselves.';
  return `Tell the person what it does; they can run it themselves, ${themselves(host, s, argv, folder)}`;
}
/** The same, for sharing with a place they didn't choose. @param {Host} host @param {Unnamed} s @param {string[]} argv @param {string} [folder] */
export function nameIt(host, { place, owner }, argv, folder) {
  if (!host.texts) return argv[1] === 'use' && place && !host.saveShared ? host.words.setByHand(place, inTerminal(host, argv), folder || HERE) : leftToThem(host, argv, folder);
  const what = [...(place ? ['the address of the place'] : []), ...(owner ? ['the owner'] : [])].join(' and ');
  const first = place && argv[1] !== 'use' ? `run ${['sutarta', 'shared', 'use', place].map(word).join(' ')}, which saves it as their choice, and then this again` : 'run this again';
  return `Ask them, in a plain message, to write ${what} themselves if they want it (a yes to a suggestion doesn't name it), then ${first}.`;
}
/** What the agent does next, when the command can't be asked about as it stands: run it alone, written out. argv: null when it can't be read. @param {string[]|null} argv */
export function nextStep(argv) {
  const words = ['sutarta', ...(argv || [])].map(word).join(' ');
  const [what, command] = argv && plain(words) ? ['only this', `:\n${words}`] : ['only the sutarta command, on one line, with the id and each text written out in single quotes', '.'];
  return `run ${what}, as a call of its own. The person then gets a prompt to approve it, so don't ask them first${command}`;
}
// Without its comments: from a # that starts a word to the end of the line.
const COMMENT = new RegExp(`(${QUOTED})|(?<=^|[\\s;&|()])#[^\\n]*`, 'g');
/** @param {string} command */
const uncommented = (command) => command.replace(COMMENT, (_, quoted) => quoted ?? '');
// Without its redirects (> file, 2>&1, < file): they are the shell's, not the command's arguments.
const REDIRECT = new RegExp(`(${QUOTED})|(?:(?<=\\s)\\d+|&)?(?:>>?\\|?|(?<!<)<>?(?!<))(?:&[\\d-]+|&?[ \\t]*(?:${QUOTED}|[^\\s;&|<>()"'\\\\])+)`, 'g');
/** @param {string} command */
const unredirected = (command) => command.replace(REDIRECT, (_, quoted) => quoted ?? ' ');
// Inside "…" a backslash is itself, unless what follows is $, `, ", \ or a new line; shell.js drops it.
/** @param {string} command */
const asQuoted = (command) => command.replace(new RegExp(QUOTED, 'g'), (q) => (q.length > 2 && q[0] === '"' ? q.replace(/\\([^])/g, (m, c) => (/[$`"\\\n]/.test(c) ? m : `\\${m}`)) : q));
// What runs in a text that isn't quoted: the inside of each $(…) and `…`.
/** @param {string} text */
function substituted(text) {
  const out = [], quoted = new RegExp(QUOTED, 'y');
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') { i++; continue; }
    const tick = text[i] === '`', from = i + (tick ? 1 : 2);
    if (!tick && !text.startsWith('$(', i)) continue;
    let depth = 1;
    for (i = from; i < text.length; i++) {
      quoted.lastIndex = i;
      if (tick ? text[i] === '\\' : quoted.test(text)) { i = tick ? i + 1 : quoted.lastIndex - 1; continue; }
      if (tick ? text[i] === '`' : (depth += text[i] === '(' ? 1 : text[i] === ')' ? -1 : 0) === 0) break;
    }
    out.push(text.slice(from, i));
  }
  return out;
}
// Without the text of heredocs that is only printed or written. What a shell gets, it runs, and so
// it does with $(…) and `…` in one whose end word isn't quoted.
/** @param {string} command */
function unprinted(command) {
  const lines = command.split('\n'), bare = lines.map((l) => l.replace(/^\t+/, ''));
  const last = new Map(bare.map((l, i) => [l, i]));
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const [, quote, end] = /^.*(?<!<)<<-?[ \t]*(['"]?)([^'"]+?)\1(?=[\s;&|<>)]|$)/.exec(lines[i]) || [];
    if (end === undefined || (last.get(end) ?? -1) <= i) continue;
    const stop = bare.indexOf(end, i + 1), body = lines.slice(i + 1, stop);
    const shell = commands(lines[i]).some((c) => /^(?:(?:ba|z|da|k)?sh|eval|source|\.|ssh)$/.test(path.basename(c.argv[0])));
    out.push(...(shell ? body : quote ? [] : substituted(body.join('\n'))));
    i = stop;
  }
  return out.join('\n');
}

// What is kept of a token: a hash tied to the command and the folder it was given for, in short groups
// that the store's secret filter lets through.
/** @param {string} token @param {string} cwd @param {string[]} argv @param {string} rule */
const mark = (token, cwd, argv, rule) => shortHash(JSON.stringify([token, realish(cwd), argv, rule]), 32).replace(/(.{8})(?=.)/g, '$1.');

/** The command with its token, as it runs. above: what the person is to read whole, as comment lines over it: a prompt cuts
 * a hook's own text after some ten lines, and never the command (measured, January 2027). The command
 * comes last, next to the answers: a long list scrolls out of sight at its top, never the command. @param {string} token @param {string} command @param {string[]} [above] */
export const withToken = (token, command, above = []) => `${above.map((l) => `# ${oneLine(l, 1e5)}\n`).join('')}SUTARTA_TOKEN=${token} ${command.trim()}`;
/** The command as it was asked about. @param {string} command */
export const withoutToken = (command) => command.replace(/^(?:# .*\n)*SUTARTA_TOKEN=[0-9a-f]{32} (?=\s*sutarta\s)/, '');

/** A token for one run of this command, or null. rule: the one it ends, as the person is shown it (ending.js, mark). @param {Store} store @param {string|null} sid @param {string} cwd @param {string[]} argv @param {string} [rule] @param {string} [token] */
export function issue(store, sid, cwd, argv, rule = '', token = crypto.randomBytes(16).toString('hex')) {
  if (!sid || store.readOnly) return null;
  store.updateSession(sid, (cur) => { cur.approvals = [...(cur.approvals || []), mark(token, cwd, argv, rule)].slice(-20); });
  return token;
}

/** The person's next message: an approval not used by then was declined. @param {Store} store @param {string} sid */
export function dropUnused(store, sid) {
  if (!store.readOnly && store.getSession(sid).approvals?.length) store.updateSession(sid, (cur) => { cur.approvals = []; });
}

/** Was this run approved? Its token is used up. @param {Store} store @param {string} sid @param {string} cwd @param {string[]} argv @param {string} token @param {string} [rule] */
export function spend(store, sid, cwd, argv, token, rule = '') {
  const want = mark(token, cwd, argv, rule);
  if (!(store.getSession(sid).approvals || []).includes(want)) return false;
  let ok = false;
  store.updateSession(sid, (cur) => { // under the store's lock: two runs at once can't both have it
    const had = cur.approvals || [];
    ok = had.includes(want);
    cur.approvals = had.filter((x) => x !== want);
  });
  return ok;
}
