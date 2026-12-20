// @ts-check
// The session engine: what the plugin does at each moment of an agent session, whatever the host.
// An adapter turns its host's events into these calls (one Node start per event) and turns the
// results into what its host reads:
//   sessionStart(ctx, { source })   →  { context, notice }
//   prompt(ctx, text)               →  { context }
//   beforeTool(ctx, call)           →  { deny } | { allow } | { ask } | { context }
//   afterTool(ctx, call)            →  { context }
//   toolFailed(ctx, call)           →  { context }
//   turnEnd(ctx, { quiet })         →  { block }
// Any of them may return null (nothing to say). `call` is a tool call as host.js describes it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { identify, whoami } from './project.js';
import { findSecrets } from './secrets.js';
import { teamConfig, startSession, unhidden, repoMatch, repoKey, parseLocations, mayUse, ABOUT_MAX } from './team.js';
import { openStore, readIdentity, writeIdentity, shortHash, markHere, setAfterFlag, saveWalks, settingYeses, greeted, markGreeted, holdsMemories, messageOf, readMemory, keyOf, shownMeta } from './store.js';
import { incomplete, watch } from './secretset.js';
import { walkSession, freshWalks } from './walk.js';
import { syncKnowledge, sweptNotice } from './sweep.js';
import { jobFor, start, verdictOn } from './judge.js';
import { bump, bumpSaved, useStats } from './stats.js';
import { cleanSaid, known, flagged, keepRemark, skipRemark, dropRemark, skipSaid, quoted, remarkId } from './remarks.js';
import { cue, isBrief, statements, touches, WHY, PROV, normLine, COMMIT_ASK, REPEAT } from './text.js';
import { git } from './git.js';
import { provenanceLines, rel as relPath } from './lines.js';
import { issue } from './approval.js';
import { checkWrite, checkBash, sutartaSafe, asksFirst, confirmation, authority, checkIndirect } from './guards.js';
import { parseArgs, needsPerson } from './args.js';
import { bashWrites, noteMatches, subjectWords } from './rules.js';
import { staleLines, removalLine, noteFailure, noteEdit, noteSuccess, maskedFailure, lessonLine } from './learn.js';
import { refresh, checkHoldWrite, endedHoldNote, checkHoldRead, checkHoldBash, checkMoment, checkTaskTrigger, promptLines, momentBookkeeping, checkBlock, blockBookkeeping, contextOut, noteLines, onlyWhen } from './enforce.js';
import { chainOf, realish, repoChain, submodules } from './repos.js';
import { partsOf, nearby, rooms, roomStore, endedGroups, linkKey, roomAccepted, partPrint, groupsEnded } from './route.js';
import { sharedDelivery } from './delivery.js';
import { matches } from './glob.js';
import { sharedRules, sharedTriggers, ruleBlock, SHARED_MAX } from './shared-rules.js';
import { pendingFor } from './pending.js';
import { syncListing } from './listing.js';
import { noteWritten, settleWritten, takenOut, takenOutLine } from './reverted.js';
import { cameUp, countSession, keepCameUp, unusedLine } from './unused.js';
import { commands, words, shellView } from './shell.js';

/** @import { Env, Host, ToolCall } from './host.js' */
/** @import { BadTeamConfig, Memory, Placed, Project, ReachedRepo, Rules, SessionState, TeamConfig, Turn } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Result } from './enforce.js' */
/** @import { ReadableRoom } from './route.js' */
/**
 * The state of one event (context() makes it). cwd: where the agent works; dir: the project folder;
 * the session and the turn: the host's ids for them, or null. Project and store open on first use.
 * @typedef {object} Ctx
 * @property {Host} host
 * @property {string} cwd
 * @property {string} dir
 * @property {string|null} sessionId
 * @property {string|null} turnId
 * @property {string|null} [agentId]  the helper agent making the call, when the host says (null: the main one)
 * @property {Project} project
 * @property {Store} store
 * @property {(p: Project, s: Store) => void} [adopt]
 * @property {Map<string, Scope>} [_scopes]
 * @property {ReachedRepo[]} [_near]
 * @property {boolean} [_cut]  more repos are reached than _near holds
 */
/** One repo a call reaches. own: the session's; repo: the name it is known by when it isn't. @typedef {{ root: string, project: Project, store: Store, own: boolean, repo: string|null, rules: () => Rules, setRules: (r: Rules) => void }} Scope */
/** A call, seen from one repo: file is relative to it, command the parts that reach it,
 * parts the ones that run in it, each with its own folder (a package). @typedef {{ s: Scope, cwd: string, file?: string, command?: string, parts?: import('./route.js').Part[] }} Route */
/** A repo the session reaches, as the readable rooms name it. @typedef {{ name: string, room: ReadableRoom, about: string, self: boolean, via: string }} NamedRepo */

/** @import { Pending } from './pending.js' */

const P = 'sutarta: ';
// A shell write that changes the project's code (a sed -i fix), not its setup (npm install writing a
// lock file, cp .env.example .env, a build output): only these rule a failure out as a lesson.
const SETUP_FILE = /(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|composer\.lock|poetry\.lock|uv\.lock|Cargo\.lock|go\.sum|\.env(?:\.[\w.-]+)?|\.envrc)$|(?:^|\/)(?:node_modules|vendor|dist|build|\.venv|venv|target|data|tmp|\.cache)(?:\/|$)/;
const codeEdit = (/** @type {string} */ p) => p !== '.' && !p.startsWith(':') && !SETUP_FILE.test(p);
const CUE_LINE = (/** @type {Host['words']} */ w) => `${P}part of this message may be meant to outlast the current task (a decision, convention, hold, deadline or correction). If so, record it once with the ${w.remember}, with who said it, the date and the reason. A remark that holds for a time ("just for today", "until Friday") outlasts the task: it is a hold. If it only concerns this task, record nothing.`;
const touchLine = (/** @type {{ file: string, line: number }} */ f, /** @type {Host['words']} */ w) => `${P}part of this message is on the same topic as a line recorded earlier (${f.file}, line ${f.line}). If it changes that line, replace the line in place with the ${w.remember}; don't add a second one. If it says the same, change nothing.`;
const WHY_LINE = `${P}recorded rules in this project carry who decided them, the date and the reason. If the answer rests on one, give all three: they decided it on that date (not "recorded it"). A line ending "learned when \`…\` failed" was learned from that failure on that date: say so, and name no one.`;
// The end of a turn with a likely candidate: the agent is sent back once, to decide. It judges; the
// hook only makes sure that the question is asked. parts: what there is to decide on.
const RULE_PART = {
  strong: 'The last message reads like a rule meant to outlast this task, and nothing was recorded.',
  said: 'Part of the last message may hold beyond this task, and nothing was recorded.',
};
const RETURNING = (/** @type {import('./remarks.js').Remark} */ r) => `The person said this before and it wasn't saved (${quoted(r)}${r.why ? `; skipped then: "${r.why}"` : ''}).`;
const DRAFT = (/** @type {import('./remarks.js').Remark} */ r) => `An earlier message was neither saved nor skipped (${quoted(r)}).`;
// Two or three short lines: what to decide on, and how to answer. How to record it is in the skill.
const decideLine = (/** @type {string[]} */ parts, /** @type {Host} */ host) => `${P}before you finish, decide: save or skip. ${parts.join(' ')}
Save it with the ${host.words.remember}, or add one short line: "Not saved: <why>". Don't repeat your answer.`;
const stopPlaced = (/** @type {string} */ file) => `${P}sutarta place gave a line for ${file} that wasn't written in this turn. Write it as printed, or say in one line why not.`;
// "Why can't I touch the footer?", "who locked package.json?"
const CANT = /\b(?:why|who|what)\b[^.?!\n]{0,60}\b(?:can'?t|cannot|can not|not allowed|mustn'?t|may not|won'?t let|block(?:s|ed|ing)?|lock(?:s|ed)|frozen|froze|on hold|off[- ]limits|protected|stop(?:s|ped|ping)? (?:me|us|you))\b|\b(?:which|what|any) rules?\b[^.?!\n]{0,40}\b(?:apply|applies|for|about|on|cover)\b/i;
const WHY_PATH = `${P}for a question about a file or folder (why it can't be changed, which rules it has), run sutarta why <path>: it gives every rule there, with who, when and why. Answer from that.`;
// The person asks for a check before commits: the one sutarta has is named, since nothing else says so.
const COMMIT_CHECK = `${P}for a check before commits: sutarta hook install puts sutarta's pre-commit hook in this checkout. It stops a commit whose staged files break a hold or a block, with the rule, who and why; sutarta hook status says whether it is there, sutarta check runs it by hand. Install it only because the person asked.`;
const SECRET_LINE = `${P}this message holds what looks like a password, key or token. Whatever you record from it must leave the value out: tell the person the value isn't kept, and record the rest only if it still says something useful without it.`;
const YES = /^\s*(?:yes|yep|yeah|ok|okay|sure|go ahead|do it|please do|sounds good)\b/i;

/** @param {SessionState} session @param {string|null} turnId @returns {Turn} */
const turnOf = (session, turnId) => {
  const t = session.turn || {};
  return turnId && t.p === shortHash(turnId) ? t : {};
};

// Notes due for this prompt, file or command; marked as told for the session (in its own store,
// scratch). file: the path touched, relative to the store's repo (a note's --files are matched on it);
// text: what a write adds (its first 4 KB count as words of the subject too).
/** @param {Store} store @param {string} root @param {string|null} sid @param {string} subject @param {{ scratch?: Store, file?: string|null, text?: string }} [opts] */
function dueNotes(store, root, sid, subject, { scratch = store, file = null, text = '' } = {}) {
  try {
    if (!subject && !file) return '';
    const have = subjectWords(`${subject || ''} ${String(text || '').slice(0, 4096)}`);
    const names = new Set(store.rooms.flatMap((r) => r.names));
    const named = (/** @type {Memory} */ m) => filesHit(m.meta.files, file, names);
    const notes = store.notes((m) => noteMatches(have, unhidden(m.meta.about)) || named(m));
    if (!notes.length) return '';
    const told = sid ? scratch.getSession(sid).notes || [] : [];
    const r = noteLines({ notes, root, subject: have, told, also: named });
    if (r.ids.length && sid && !scratch.readOnly) scratch.updateSession(sid, (cur) => { cur.notes = [...new Set([...(cur.notes || []), ...r.ids])]; });
    return r.text;
  } catch { return ''; }
}
// Does a path (relative to its repo) fall under one of a note's --files globs? `<repo>:glob` counts
// only in that repo (names: this repo's names in its rooms).
/** @param {string[]|undefined} globs @param {string|null} file @param {Set<string>} names */
function filesHit(globs, file, names) {
  if (!file || !Array.isArray(globs)) return false;
  return globs.some((g) => {
    const m = /^([a-z0-9._-]{1,40}):(.+)$/.exec(String(g));
    if (m && !names.has(m[1])) return false;
    try { return matches(m ? m[2] : String(g), file); } catch { return false; }
  });
}

// --- the repos a call reaches ------------------------------------------------------------------------
// A file belongs to the repo it is in once links are resolved (an orchestrator's link to a checkout
// leads into that checkout's repo, never the orchestrator's), and to every repo around that one (a path
// rule of a parent repo still covers it). A command runs where its parts run (route.js). Each reached
// repo's rules are checked with paths relative to it; the session's scratch stays in its own store.
/** @returns {Rules} */
const EMPTY = () => ({ hold: [], moment: [], task: [], block: [] });
/** @param {string} root @param {string} real */
const within = (root, real) => { const r = path.relative(root, real); return r.startsWith('..') || path.isAbsolute(r) ? null : r.split(path.sep).join('/'); };
/** @param {Ctx} ctx @param {string} root @returns {Scope} */
export function scopeOf(ctx, root) {
  const scopes = ctx._scopes || (ctx._scopes = new Map());
  const kept = scopes.get(root);
  if (kept) return kept;
  /** @type {Pick<Scope, 'root'|'project'|'store'|'own'>} */
  let at;
  if (root === ctx.project.root) at = { root, project: ctx.project, store: ctx.store, own: true };
  else {
    const data = ctx.host.dataRoot;
    let project = data ? readIdentity(data, root) : null;
    if (!project) { project = identify(root); try { if (data) writeIdentity(data, root, project); } catch { /* the cache is optional */ } }
    at = { root: project.root, project, store: openStore(project, { data, env: ctx.host.env, hostName: ctx.host.name }), own: false };
  }
  // The name the person and the rooms know it by (for the texts), when it isn't the session's repo.
  const repo = at.own ? null : (at.store.team?.name || path.basename(at.root));
  /** @type {Rules|null} */
  let rules = null;
  /** @type {Scope} */
  const sc = {
    ...at, repo,
    rules: () => { if (!rules) { try { rules = refresh(at.store, at.root); } catch { rules = EMPTY(); } } return rules; },
    setRules: (r) => { rules = r; },
  };
  scopes.set(root, sc);
  return sc;
}
// Roots that hold a real path: its chain, and the session's folder when the path is under it (a
// folder that is no repo, or a file in no repo).
/** @param {Ctx} ctx @param {string} real */
function rootsOf(ctx, real) {
  const roots = chainOf(real);
  const own = ctx.project.root;
  if (!roots.includes(own) && within(own, real) !== null) roots.push(own);
  return roots;
}
const MAX_SCOPES = 8;
// [{ s, cwd, file }] for a file read or written.
/** @param {Ctx} ctx @param {string} file @returns {(Route & { file: string })[]} */
export function fileRoutes(ctx, file) {
  const real = realish(path.resolve(ctx.cwd || ctx.project.root, String(file)));
  const out = [], keys = new Set();
  for (const r of rootsOf(ctx, real)) {
    if (out.length >= MAX_SCOPES) break;
    const sc = scopeOf(ctx, r);
    if (keys.has(sc.project.key)) continue; // a worktree inside its own checkout: the nearest
    keys.add(sc.project.key);
    const rel = within(sc.root, real);
    if (rel !== null) out.push({ s: sc, cwd: sc.root, file: rel || '.' });
  }
  return out;
}
// A rule split over rooms ends as a whole. `end` ends the parts the machine it runs on can write; a
// part it couldn't (a room that person doesn't read) is ended here, at the next session start of a
// machine that reads both.
/** @param {Store} store @param {Host} host */
function endTravelled(store, host) {
  const data = host.dataRoot;
  if (store.readOnly || !data) return;
  if (!store.delivery) { endTravelledByGroup(store, host, data); return; }
  const ended = endedGroups(data, host.env, { project: store.project, envValues: store.envValues, hostName: host.name, opened: store.rooms });
  if (!ended.size) return;
  /** @type {Record<string, string>} */
  const unlike = {};
  // Every space this machine reads: this repo's (one not said yes to: ended here only, over its copy),
  // and every other it may write, for the parts about repos this one isn't.
  for (const room of rooms(data, host.env)) {
    const here = store.rooms.find((r) => r.id === room.id);
    const accepted = roomAccepted(data, room);
    if (!accepted && !here) continue;
    try {
      const at = here?.store || roomStore(room, { data, project: store.project, envValues: store.envValues, hostName: host.name });
      /** @type {string[]} */
      const done = [];
      for (const m of at.listOwn({ kind: ['hold', 'task', 'moment', 'block', 'note', 'convention', 'decision'] })) {
        // Linked by what the split wrote into each part (link), and by saying the same (the print).
        const parts = m.meta.link ? ended.get(linkKey(m.meta)) : null;
        const id = m.meta.id;
        const others = parts?.filter((p) => p.m.meta.id !== id || p.room.id !== room.id) || [];
        if (!others.length) continue;
        // Read again from its file: it has to say what the ended part says.
        const file = readMemory(at.memDir, id, host.name);
        const print = file && file.meta.link === m.meta.link ? partPrint(file) : null;
        const e = others.find((p) => p.print === print);
        if (!e) { unlike[`${room.id}:${id}`] = `${P}not ended: ${id} in ${room.name} belongs to a rule split over several shared spaces that was ended, but its file doesn't match the ended part (id or text), so it stays in force. Tell the person; if it is over too: sutarta end ${id} --why '…'.`; continue; }
        // A space not said yes to changes nothing but this machine's view of its own copy.
        const copy = accepted || !here ? null : store.fromRoom(here, at.read(id), { scoped: false });
        if (!accepted && copy?.meta.status !== 'active') continue;
        const by = Array.isArray(e.m.meta.ended_by) ? e.m.meta.ended_by.join(', ') : e.m.meta.ended_by;
        const why = `its other part (${e.m.meta.id} in ${e.room.name}) was ended${by ? ` by ${by}` : ''}${e.m.meta.ended_why ? `: ${e.m.meta.ended_why}` : ''}`;
        try {
          if (accepted) { at.updateOwn(id, at.ending({ by: 'sutarta', why })); done.push(`memories/${id}.md`); } else if (copy) store.endMemory(copy, { by: 'sutarta', why });
        } catch { /* next time */ }
      }
      if (!done.length) continue;
      room.transport.record('sutarta: end the other part of a rule ended elsewhere', { envValues: store.envValues, wait: false, paths: done });
      room.transport.sendLater();
    } catch { /* next time */ }
  }
  if (Object.keys(unlike).length) {
    store.updateState('unlike-parts', (cur) => { for (const [k, line] of Object.entries(unlike)) cur[k] = cur[k] || { line }; }, /** @type {Unlike} */ ({}));
  }
}
// The same as 0.3.0 tied the parts (shared_delivery off): by `group`, for the kept kinds listed here.
/** @param {Store} store @param {Host} host @param {string} data */
function endTravelledByGroup(store, host, data) {
  const split = store.list({ kind: ['hold', 'task', 'moment', 'block'] }).filter((m) => m.room && m.meta.group);
  if (!split.length) return;
  const ended = groupsEnded(data, host.env, { project: store.project, envValues: store.envValues, hostName: host.name, opened: store.rooms });
  for (const m of split) {
    const e = ended.get(m.meta.group || '');
    if (!e || e.m.meta.id === m.meta.id) continue;
    const by = Array.isArray(e.m.meta.ended_by) ? e.m.meta.ended_by.join(', ') : e.m.meta.ended_by;
    try { store.endMemory(m, { by: 'sutarta', why: `its other part (${e.m.meta.id} in ${e.room.name}) was ended${by ? ` by ${by}` : ''}${e.m.meta.ended_why ? `: ${e.m.meta.ended_why}` : ''}` }); } catch { /* next time */ }
  }
}
// The warnings endTravelled left, each said once.
/** @typedef {Record<string, { line: string, told?: boolean }>} Unlike */
/** @param {Store} store @returns {string[]} */
function unlikeParts(store) {
  if (store.readOnly || !store.delivery) return [];
  const due = Object.entries(store.getState('unlike-parts', /** @type {Unlike} */ ({}))).filter(([, w]) => !w.told).slice(0, 3);
  if (due.length) store.updateState('unlike-parts', (cur) => { for (const [k] of due) if (cur[k]) cur[k].told = true; }, /** @type {Unlike} */ ({}));
  return due.map(([, w]) => w.line);
}
// [{ s, cwd, command }] for a shell command: the repos around the folder it runs in get the line as
// typed; a repo only a part of it reaches (cd x &&, --prefix, -C, a path into it) gets those parts.
/** @param {Ctx} ctx @param {string} command @returns {(Route & { command: string })[]} */
export function shellRoutes(ctx, command) {
  const cwd = ctx.cwd || ctx.project.root;
  /** @type {Map<string, { cwd: string, texts: string[]|null, parts?: import('./route.js').Part[] }>} */
  const map = new Map();
  for (const r of rootsOf(ctx, realish(cwd))) map.set(r, { cwd, texts: null });
  /** @type {import('./route.js').Part[]} */
  let parts = [];
  try { parts = partsOf(command, cwd, 0, { data: ctx.host.dataRoot }); } catch { /* the line as typed still counts */ }
  for (const p of parts) {
    const roots = rootsOf(ctx, realish(p.dir));
    for (const r of roots) {
      const e = map.get(r) || { cwd: p.dir, texts: [] };
      map.set(r, e);
      if (r === roots[0]) (e.parts || (e.parts = [])).push(p);
      if (e.texts && !e.texts.includes(p.text)) e.texts.push(p.text);
    }
  }
  const out = [], keys = new Set();
  for (const [r, e] of map) {
    if (out.length >= MAX_SCOPES) break;
    const sc = scopeOf(ctx, r);
    if (keys.has(sc.project.key)) continue;
    keys.add(sc.project.key);
    out.push({ s: sc, cwd: e.cwd, command: e.texts ? e.texts.join(' && ') : command, parts: e.parts });
  }
  return out;
}
// The routes, or the session's own repo as before when they can't be worked out.
/**
 * @template {Route} T
 * @param {Ctx} ctx @param {() => T[]} fn @param {Omit<T, 's'>} fallback @returns {(T | Omit<T, 's'> & { s: Scope })[]}
 */
function routesOr(ctx, fn, fallback) {
  try { const r = fn(); if (r.length) return r; } catch { /* below */ }
  return [{ s: scopeOf(ctx, ctx.project.root), ...fallback }];
}
// What a note is matched on in a repo: its name there and the path.
/** @param {Route} r */
const subjectIn = (r) => `${r.s.repo || ''} ${r.file || ''}`.trim();

/** @param {string} root @param {string} cwd @param {string|undefined} file */
const relSubject = (root, cwd, file) => { if (!file) return ''; const abs = path.resolve(cwd || root, String(file)); return relPath(root, abs) || path.basename(abs); };

// --- the sweep ---------------------------------------------------------------------------------------
// The files it checks: the host's, with the person's own profile files this session wrote (kept in the
// session as `wrote`). → what it removed, as a notice (never silent), or null.
// fresh: walk again whatever the session kept (the turn's end: a file a route nothing named created).
/** @param {Ctx} ctx @param {'sweep'|'baseline'} mode @param {{ fresh?: boolean }} [opts] */
function sweep(ctx, mode, { fresh = false } = {}) {
  const { host, store, project, sessionId: sid } = ctx;
  /** @type {string[]} */
  let wrote = [];
  try { if (sid) wrote = store.getSession(sid).wrote || []; } catch { /* none */ }
  const removed = syncKnowledge(store, sid, freshWalks(fresh, () => host.knowledgeFiles(project.root, { wrote })), mode);
  const home = os.homedir();
  return sweptNotice(removed, (f) => relPath(project.root, f) || (home && f.startsWith(home + path.sep) ? '~' + f.slice(home.length) : f));
}
// A write this call makes to a file the sweep checks (an edit, or a path its shell command names): what
// the file holds now is the person's (the baseline), and it is swept from here on in this session (the
// person's own profile only then; a new file in the project although the walk is kept for the session).
/** @param {Ctx} ctx @param {string[]} files */
function noteWrites(ctx, files) {
  const { host: { isSwept }, store, project, sessionId: sid } = ctx;
  if (!sid || store.readOnly || !isSwept) return;
  const mine = [...new Set(files.filter((f) => f && isSwept(f, project.root)))];
  if (!mine.length) return;
  try { syncKnowledge(store, sid, mine, 'baseline'); } catch { /* not swept */ return; }
  try { store.updateSession(sid, (cur) => { cur.wrote = [...new Set([...(cur.wrote || []), ...mine])].slice(-100); }); } catch { /* not swept */ }
}
// The paths a shell command names, as absolute paths (~ and $HOME expanded).
/** @param {string} command @param {string} cwd */
function pathsIn(command, cwd) {
  const home = os.homedir();
  return shellView(command).text.split(/[\s'"<>|;&()=]+/).filter((t) => /[/~]/.test(t))
    .map((t) => t.replace(/^~(?=\/|$)/, home).replace(/^\$\{?HOME\}?(?=\/|$)/, home))
    .map((t) => path.resolve(cwd || '.', t));
}

/** @param {Host} host @param {{ cwd: string, dir?: string, sessionId?: string|null, turnId?: string|null, agentId?: string|null }} at @returns {Ctx} */
export function context(host, { cwd, dir = cwd, sessionId = null, turnId = null, agentId = null }) {
  /** @type {Project|undefined} */
  let project;
  /** @type {Store|undefined} */
  let store;
  // Before anything is written or handed on: what this machine knows, this folder's .env included.
  watch(host.dataRoot, dir);
  walkSession({ data: host.dataRoot, sid: sessionId, save: saveWalks });
  useStats(host.env);
  return {
    host, cwd, dir, sessionId, turnId, agentId,
    get project() {
      if (project) return project;
      project = (host.dataRoot && readIdentity(host.dataRoot, dir)) || identify(dir);
      return project;
    },
    get store() {
      if (store) return store;
      store = openStore(this.project, { data: host.dataRoot, env: host.env, hostName: host.name });
      store.alias = dir; // the project as the host names it, for the hot-roots file
      return store;
    },
    adopt(p, s) { project = p; store = s; }, // the session start opens them itself
  };
}

// --- conventions 0.3.0 left to be placed (pending.js), as the session gives them: as 0.3.0 did --------
/** @param {Memory} m */
const homeOf = (m) => String(shownMeta(m).repo || 'another repo').split('/').pop();
/** @param {Pending} c */
const pendingItem = (c) => `- ${c.meta.kind} ${c.meta.id} from ${homeOf(c)} (${(shownMeta(c).decided_by || []).join(', ') || shownMeta(c).recorded_by}, ${shownMeta(c).said_at}): "${cut(c.body.split('\n')[0])}"${c.placedBy ? ` (placed${c.placedBy.by ? ` by ${c.placedBy.by}` : ''} on ${c.placedBy.date}; it arrives with their change: don't place it again)` : ''}`;
// At a session start in the repo: one short line each, and one how-to.
/** @param {Pending[]} list @param {number} extra */
function pendingLines(list, extra) {
  const ask = list.some((c) => !c.placedBy);
  return [`${P}not yet in this repo's instruction files (kept in a shared space); follow in this work:`, ...list.map(pendingItem),
    ...(extra > 0 ? [`(and ${extra} more)`] : []),
    ...(ask ? ['Already decided: don\'t ask. After this task, in this turn, place each: sutarta place --from <id> --where <folder>|all, make the edit it prints, tell the person (if no: --decline \'<their words>\').'] : [])];
}
// When a call reaches another repo: what it has pending, for this work there.
/** @param {Memory} c @param {string|null} repo */
const pendingThere = (c, repo) => `${P}${repo} has a ${c.meta.kind} from ${homeOf(c)} not yet in its instruction files: "${cut(c.body.split('\n')[0])}" (${(shownMeta(c).decided_by || []).join(', ') || shownMeta(c).recorded_by}, ${shownMeta(c).said_at}). Follow it in this work on ${repo}; it is placed in a session there.`;
const PENDING_SHOWN = 3;

// --- rules kept in a shared space (shared-rules.js), as the session gives them ------------------------
const SHARED_HEAD = `${P}rules from a shared space, in force in this repo (follow them; don't copy them into instruction files; to change one: sutarta end <id>, then record the new one):`;
// A rule for every repo of a space is for the repos that space lists, so the ones reached are named.
const REACHED_HEAD = (/** @type {string[]} */ repos) => `${P}rules from a shared space for work in ${repos.join(', ')} only (follow them there; don't copy them into instruction files):`;
const OWN_HEAD = `${P}your own rules kept for this repo, in no file (follow them; don't copy them into instruction files; to change one: sutarta end <id>, then record the new one):`;
const THERE_HEAD = (/** @type {string|null} */ repo) => `${P}${repo} has rules from the shared space, in force for work there (follow them; don't copy them into its files):`;
const OWN_THERE_HEAD = (/** @type {string|null} */ repo) => `${P}you keep rules of your own for work in ${repo} (follow them there; don't copy them into its files):`;
/** @param {string} t */
const cut = (t, n = 120) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
/** A rule given for a repo, as the session file keeps it: per repo it was given for, and per agent,
 * since a helper starts with an empty context. @param {Ctx} ctx @param {Memory} m @param {string} root */
const told = (ctx, m, root) => `${ctx.agentId ? `${ctx.agentId}/` : ''}${keyOf(m)}@${shortHash(realish(root), 6)}`;
/** @param {Ctx} ctx @param {string[]} keys */
function keepTold(ctx, keys) {
  const { store, sessionId: sid } = ctx;
  if (!sid || store.readOnly || !keys.length) return;
  try { store.updateSession(sid, (cur) => { cur.shared = [...new Set([...(cur.shared || []), ...keys])].slice(-500); }); } catch { /* said again */ }
}
// What a session, or a helper agent, is given as it starts: this repo's shared rules. A folder that no
// shared space lists but that reaches repos one does (an orchestrator's links) is given those that go to
// every repo. triggers: the task and moment rules that reach several repos, a line each.
/** @param {Ctx} ctx @param {{ triggers?: boolean }} [opts] @returns {{ text: string, told: string[] }} */
function sharedStart(ctx, { triggers = true } = {}) {
  const { store, project, host } = ctx;
  if (!store.delivery) return { text: '', told: [] };
  /** @type {string[]} */
  const texts = [];
  /** @type {string[]} */
  const keys = [];
  let used = 0;
  const give = (/** @type {Memory[]} */ rules, /** @type {string} */ head, /** @type {(m: Memory) => string[]} */ roots = () => [project.root]) => {
    const block = ruleBlock(rules, head, SHARED_MAX - used);
    used += block.text.length;
    if (block.text) texts.push(block.text);
    for (const m of block.shown) keys.push(...roots(m).map((root) => told(ctx, m, root)));
  };
  try {
    const here = sharedRules(store, project.root, host);
    give(here.filter((m) => !m.room), OWN_HEAD);
    if (store.rooms.length) give([...here.filter((m) => m.room), ...(triggers ? sharedTriggers(store) : [])], SHARED_HEAD);
    else if (teamConfig(host.env, { dataRoot: host.dataRoot })) {
      /** @type {Map<string, { m: Memory, repos: string[], roots: string[] }>} */
      const found = new Map();
      for (const n of reachable(ctx)) {
        if (n.root === project.root) continue;
        const sc = scopeOf(ctx, n.root);
        for (const m of [...sharedRules(sc.store, sc.root, host), ...(triggers ? sharedTriggers(sc.store) : [])]) {
          if (!m.room || !(m.meta.repos || []).includes('*')) continue;
          const at = found.get(keyOf(m)) || { m, repos: /** @type {string[]} */ ([]), roots: /** @type {string[]} */ ([]) };
          at.roots.push(sc.root);
          if (sc.repo && !at.repos.includes(sc.repo)) at.repos.push(sc.repo);
          found.set(keyOf(m), at);
        }
      }
      /** @type {Map<string, { repos: string[], rules: Memory[] }>} */
      const by = new Map();
      for (const { m, repos } of found.values()) {
        const key = repos.slice().sort().join(', ');
        const g = by.get(key) || { repos: repos.slice().sort(), rules: /** @type {Memory[]} */ ([]) };
        g.rules.push(m);
        by.set(key, g);
      }
      for (const g of by.values()) give(g.rules, REACHED_HEAD(g.repos), (m) => found.get(keyOf(m))?.roots || []);
    }
  } catch { /* each repo still gets its own */ }
  return { text: texts.join('\n'), told: keys };
}

// Declines of what was said in this repo, from the repos it was for: once each.
// Every shared space this machine reads, not only those listing this repo: what was said here for a
// restricted repo is kept where that repo is listed.
/** @param {Store} store @param {Project} project @param {Host} host @returns {{ k: string, text: string }[]} */
function declinesFor(store, project, host) {
  const key = repoKey(project), data = host.dataRoot;
  if (!key || !data) return [];
  /** @type {string[]} */
  let seen = [];
  try { seen = store.getState('declines-seen', /** @type {DeclinesSeen} */ ({})).ids || []; } catch { /* none */ }
  const out = [];
  const spaces = rooms(data, host.env);
  for (const room of spaces) {
    /** @type {Memory[]} */
    let list = [];
    // The stores this session already opened (they keep their scan); a fresh one only for a shared
    // memory that doesn't list this repo.
    const have = store.rooms.find((r) => r.id === room.id)?.store;
    try { list = (have || roomStore(room, { data, project, envValues: store.envValues, hostName: host.name })).listOwn({ kind: ['convention', 'decision'] }); } catch { continue; }
    // The repo it was said in: by its name where the space lists it, else by its key.
    const ours = [repoMatch(room.dir, key)?.name, key];
    for (const m of list) {
      if (!ours.includes(m.meta.repo) || !m.meta.declined || typeof m.meta.declined !== 'object') continue;
      for (const [repo, d] of Object.entries(m.meta.declined)) {
        const twin = store.delivery || spaces.filter((r) => fs.existsSync(path.join(r.dir, 'memories', `${m.meta.id}.md`))).length > 1;
        const k = twin ? `${keyOf({ ...m, space: m.space || room.id })}:${repo}` : `${m.meta.id}:${repo}`;
        // By id alone: as an earlier version noted what it had told.
        if (seen.includes(k) || seen.includes(`${m.meta.id}:${repo}`) || !d || typeof d !== 'object') continue; // one malformed decline doesn't hide the rest
        out.push({ k, text: `${P}${repo} declined the ${m.meta.kind} said here, "${cut(m.body.split('\n')[0], 120)}": ${d.by}, ${d.date}: "${cut(String(d.words || ''), 120)}". Tell the person.` });
      }
    }
  }
  return out;
}
/** The declines already told. @typedef {{ ids?: string[] }} DeclinesSeen */

// --- the repos a session reaches, as its start line and prompts give them -------------------------------
const NEAR_MAX = 12;
// Worked out once per session and kept in its session file while the root folder and its
// .gitmodules are unchanged (a large monorepo root makes the walk slow on every prompt).
/** @param {Ctx} ctx @returns {ReachedRepo[]} */
function reachable(ctx) {
  if (ctx._near) return ctx._near;
  const root = ctx.project.root;
  const mt = (/** @type {string} */ f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
  const key = `${root}|${mt(root)}|${mt(path.join(root, '.gitmodules'))}`;
  let cached = null;
  if (ctx.sessionId) { try { cached = ctx.store.getSession(ctx.sessionId).near; } catch { /* none */ } }
  if (cached && cached.key === key && Array.isArray(cached.list)) { ctx._cut = !!cached.more; return (ctx._near = cached.list); }
  /** @type {ReachedRepo[]} */
  let list = [];
  const shared = sharedDelivery(ctx.host.env);
  try { list = shared ? nearby(root, ctx.host.dataRoot, NEAR_MAX + 1) : nearby(root, ctx.host.dataRoot); } catch { /* none */ }
  const more = shared && list.length > NEAR_MAX;
  if (more) list = list.slice(0, NEAR_MAX);
  ctx._near = list;
  ctx._cut = more;
  // (Not kept when keeping it would cut a piece out of a path: rules are routed by these.)
  if (ctx.sessionId && !ctx.store.readOnly && JSON.stringify(ctx.store.clean(list)) === JSON.stringify(list)) { try { ctx.store.updateSession(ctx.sessionId, (cur) => { cur.near = { key, list, more }; }); } catch { /* worked out again next time */ } }
  return list;
}
/** @param {Ctx} ctx @param {Store} store */
function hotExtra(ctx, store) {
  /** @type {string[]} */
  const extra = [];
  for (const n of reachable(ctx)) {
    if (n.root === ctx.project.root) continue;
    const sc = scopeOf(ctx, n.root);
    sc.rules();
    if (n.via === sc.root) continue; // its own hot file names it as reached
    for (const l of sc.store.hotLines()) {
      if (l === '*') extra.push(n.via);
      else if (l === sc.root || l.startsWith(sc.root + '/')) extra.push(n.via + l.slice(sc.root.length));
    }
  }
  // Kept state is filtered, and a path with a piece cut out would watch nothing: every read then.
  if (JSON.stringify(store.clean(extra)) !== JSON.stringify(extra)) extra.splice(0, extra.length, '*');
  const before = store.getState('hot-extra', /** @type {string[]} */ ([]));
  if (JSON.stringify(before) !== JSON.stringify(extra) && !store.readOnly) store.setState('hot-extra', extra);
}
// The repos this session reaches, as the readable rooms name them: [{ name, room, about, self, via }].
// A repo's about comes from the narrowest room that lists it (a wider room's text about a restricted
// repo is not shown).
/** @param {Ctx} ctx @returns {{ all: ReadableRoom[], named: NamedRepo[], unread: string[] }} */
function reachNames(ctx) {
  const all = rooms(ctx.host.dataRoot, ctx.host.env);
  if (!all.length) return { all, named: [], unread: [] };
  /** @type {NamedRepo[]} */
  const named = [];
  /** @type {Set<string>} */
  const unread = new Set();
  for (const n of reachable(ctx)) {
    const { key } = n;
    if (!key) continue;
    const hits = all.flatMap((r) => { const m = repoMatch(r.dir, key); return m ? [{ r, m }] : []; }).sort((x, y) => Object.keys(x.r.repos).length - Object.keys(y.r.repos).length);
    if (!hits.length) { if (n.root !== ctx.project.root) unread.add(path.basename(n.via || n.root)); continue; }
    const { r, m } = hits[0];
    named.push({ name: m.name, room: r, about: m.about, self: n.root === ctx.project.root, via: n.via });
  }
  // Submodules not checked out here (no access, or not initialised): by the last part of their path.
  try { for (const f of repoChain(ctx.project.root, ctx.host.dataRoot)) for (const sm of submodules(f.root, ctx.host.dataRoot)) if (!sm.initialised) unread.add(path.basename(sm.path)); } catch { /* none */ }
  for (const x of named) unread.delete(x.name);
  return { all, named, unread: [...unread].slice(0, 12) };
}
/** @param {NamedRepo[]} named */
const byRoom = (named) => {
  /** @type {Map<string, string[]>} */
  const g = new Map();
  for (const x of named) g.set(x.room.name, [...(g.get(x.room.name) || []), x.self ? `${x.name} (this repo)` : x.name]);
  return [...g].map(([room, names]) => `${room}: ${names.join(', ')}`).join('; ');
};
const RECORD_FOR = (/** @type {Host['words']} */ w, /** @type {boolean} */ shared) => `For them: --repos <names>${shared ? ', or all for every repo of the shared space,' : ''} with the ${w.remember} (a rule, a note) or sutarta place (a convention); if the person's words could mean different repos, ask which.`;
// The start line: where what is recorded here goes, the repos the session reaches, and how to record
// for them. One line, small: the repos' descriptions come with a message that is meant to last.
/** @param {Ctx} ctx @param {Store} store @returns {{ line?: string, notice?: string|null }} */
function reachLines(ctx, store) {
  const { named, unread } = reachNames(ctx);
  const none = unread.length ? ` In no shared space you can read: ${unread.join(', ')} (if the person means them too, name them in --repos; sutarta says what was left out).` : '';
  const more = ctx._cut ? ` More repos are here than are listed: only the first ${NEAR_MAX} repos reached from here are listed; name any other in --repos.` : '';
  const reach = (named.length > 1 || (named.length && !named[0].self) ? ` Repos you reach, by shared space: ${byRoom(named)}.` : '') + none + more;
  const w = ctx.host.words;
  const t = store.team;
  const roomName = t ? (rooms(ctx.host.dataRoot, ctx.host.env).find((r) => r.id === t.id)?.name || t.url) : null;
  if (t && t.accepted) {
    const line = `${P}shared space: what is recorded here is kept in ${roomName} (${t.inFolder ? 'a folder every agent on this machine reads' : 'everyone who can read it reads it'}; --audience me: the person only).${reach}${reach ? ` ${RECORD_FOR(w, store.delivery)}` : ''}`;
    return { line };
  }
  if (t) {
    const line = `${P}${roomName} lists this project, so its rules apply here, but the person hasn't said yes to it on this machine: nothing recorded goes there yet, it stays here. If they ask to share: sutarta shared accept ${roomName}.${reach}`;
    let notice = null;
    try {
      const seen = store.getState('team-seen', /** @type {{ id?: string }} */ ({}));
      if (seen.id !== t.id) { store.setState('team-seen', { id: t.id }); notice = `sutarta: the shared space ${roomName} (${t.url}) lists this project, so its rules apply here. What you record stays on this machine until you say yes to it (ask ${w.agent} to share memory with ${roomName}).`; }
    } catch { /* shown next time */ }
    return { line, notice };
  }
  if (!reach) return {};
  return { line: `${P}shared space: no shared space lists this repo, so what is recorded for it alone stays here.${reach} ${RECORD_FOR(w, store.delivery)}` };
}
// On a message meant to last: the repos' descriptions, so the person's words ("the backend", "all the
// submodules") can be mapped to names. At most 12.
/** @param {Ctx} ctx */
function reachAbout(ctx) {
  try {
    const { named, unread } = reachNames(ctx);
    if (named.length < 2 && !unread.length) return '';
    return `${P}the repos you reach, for --repos: ${named.slice(0, 12).map((x) => `${x.name} (${x.room.name}${x.self ? ', this repo' : ''})${x.about ? `: ${unhidden(x.about)}` : ''}`).join('; ')}.${unread.length ? ` In no shared space you can read: ${unread.join(', ')}.` : ''}`;
  } catch { return ''; }
}

// A git location the person saved in the plugin's own setting is their yes to it: they chose it, in
// the dialog or by naming it to the agent. Taken out of the setting, the yes goes too. One that
// reaches the hooks only some other way (an environment variable, which a cloned repo's settings can
// set) still waits for approval. Settings that can't be read change nothing.
/** @param {Host} host */
function followSetting(host) {
  const value = host.personSet ? host.personSet() : null;
  if (value == null || !host.dataRoot) return;
  settingYeses(host.dataRoot, ((parseLocations(value, { dataRoot: host.dataRoot }) || {}).locations || []).flatMap((l) => (l.kind === 'git' ? [l.id] : [])));
}
// The first session after install, with nothing recorded yet: one line the agent says, once. Only
// when a person is there to read it (host.attended); until then it waits. One stat on every later
// start. SUTARTA_GREETING=off: never.
/** @param {string} data @param {TeamConfig|BadTeamConfig|null} team @param {Env} [env] */
function greeting(data, team, env = {}) {
  if (greeted(data)) return '';
  const fresh = !holdsMemories(data) && !/^(?:off|0|false|no)$/i.test(String(env.SUTARTA_GREETING || ''));
  markGreeted(data);
  if (!fresh) return '';
  const space = team && team.error === undefined ? ` Your shared space is set: ${team.url}.` : '';
  return `${P}first session with sutarta. Start your first reply with this one line, in the person's language, then go on as usual: "Sutarta is on: it remembers the rules you agree on and brings each one up where it applies. Just talk to me, and tell me to remember a rule any time.${space}"`;
}

// The rules index in the data folder (listing.js), brought up to date. Nothing is said about it.
/** @param {Ctx} ctx */
const listRules = (ctx) => { syncListing(ctx.store, ctx.host); };

// A repo in a shared space with no line there yet (connected, or first seen through a pattern): the agent
// is asked once, on this machine, to write it from what the repo says of itself. Only where this
// machine keeps memories in that space.
/** @param {Store} store @param {Project} project */
function aboutLine(store, project) {
  const room = store.team;
  const key = repoKey(project);
  if (!room || !room.accepted || !key || store.readOnly) return null;
  const m = repoMatch(room.dir, key);
  if (!m || m.about) return null;
  const asked = store.getState('about-asked', /** @type {string[]} */ ([]));
  if (asked.includes(room.id)) return null;
  store.setState('about-asked', [...asked, room.id].slice(-20));
  return `${P}this repo is in the shared space ${room.url}${m.exact ? '' : ` through the pattern "${m.entry}"`}, with no line saying what it is. Read its README (or package description) and run sutarta shared about '<what it is, at most ${ABOUT_MAX} characters>'; the other repos see it. Nothing secret; if it says nothing useful, skip it.`;
}

// A session starts (source: 'startup', 'resume', 'clear' or 'compact'). First the host gets what
// the sutarta command needs (host.handOff): without it the command is not reachable and the plugin is
// off for the session.
/** @param {Ctx} ctx @param {{ source?: string|null, transcriptPath?: string|null }} [event] @returns {Result|null} */
export function sessionStart(ctx, { source = null, transcriptPath = null } = {}) {
  const { host, dir, sessionId } = ctx;
  const data = host.dataRoot;
  if (!data) throw new Error('the data folder is unknown');
  const project = identify(dir);
  const team = teamConfig(host.env, { dataRoot: data });
  host.handOff({ project, team, sessionId });
  try { followSetting(host); } catch { /* asked instead */ }
  try { writeIdentity(data, dir, project); } catch { /* the cache is optional */ }
  /** @type {{ error?: string, hint?: string|null }|null} */
  let shared = null;
  if (team) { try { shared = startSession(data, project, team, { source }); } catch (e) { shared = { error: `shared space unavailable (${messageOf(e)}).` }; } }
  const store = openStore(project, { data, env: host.env, hostName: host.name });
  store.alias = dir;
  // Once per session: check every memory file, so one edited by hand is picked up.
  store.deep = true; if (store.team) store.team.store.deep = true;
  try { store.saveProject(); } catch { /* a locked or read-only store must not stop the session */ }
  if (source === 'startup') { try { store.pruneSessions(); } catch { /* next time */ } }
  if (sessionId) {
    try {
      store.updateSession(sessionId, (cur) => {
        cur.started = cur.started || Date.now();
        cur.transcriptPath = transcriptPath;
        // The version whose start handed the command over (prompt() compares).
        cur.version = host.version;
        cur.inputAt = Date.now();
        // Resuming an interrupted conversation must not revive the last prompt's consent.
        if (cur.turn && source !== 'compact') cur.turn.stopped = true;
      });
    } catch { /* commands will require a verified turn */ }
  }
  try { syncKnowledge(store, sessionId, host.knowledgeFiles(project.root), 'baseline'); } catch { /* the guards still apply */ } // nothing written yet
  if (ctx.adopt) ctx.adopt(project, store);
  // The repos this session reaches: their rules are worked out now (each keeps its hot file), and the
  // folders where a read can bring one up are added to this project's hot file by the path the
  // session reaches them (a link to a checkout).
  if (ctx.adopt) { try { hotExtra(ctx, store); } catch { /* reads still go through Node where a rule is */ } }
  try { endTravelled(store, host); } catch { /* next session */ }
  try { refresh(store, project.root); } catch { /* holds are checked again on use */ }
  /** @type {Result} */
  const out = {};
  listRules(ctx);
  if (store.readOnly) out.notice = 'sutarta: this project\'s memory was written by a newer version of the plugin, so this version only reads it. Update the plugin to record new memories.';
  if (shared && shared.error && source === 'startup') out.notice = `sutarta: ${shared.error}`;
  if (shared && shared.hint && source === 'startup') out.notice = [out.notice, `sutarta: ${shared.hint}`].filter(Boolean).join('\n');
  // A long main instruction file (if the host has a notice for it): told once at startup, and again
  // only if it keeps growing.
  if (source === 'startup' && !store.readOnly && host.sizeNotice) {
    try {
      const last = store.getState('size-notice', /** @type {import('./host.js').SizeState} */ ({}));
      const n = host.sizeNotice(project.root, last);
      if (JSON.stringify(n.state || {}) !== JSON.stringify(last)) store.setState('size-notice', n.state || {});
      if (n.text) out.notice = [out.notice, n.text].filter(Boolean).join('\n');
    } catch { /* shown next time */ }
  }
  const lines = [staleLines(project.root, host.files.list)];
  try { lines.push(...unlikeParts(store)); } catch { /* said next time */ }
  if ((source === 'startup' || source == null) && host.attended !== false) { try { lines.push(greeting(data, team, host.env)); } catch { /* next session */ } }
  // After a compaction the rules in force are listed below, task and moment rules among them.
  const kept = sharedStart(ctx, { triggers: source !== 'compact' });
  lines.push(kept.text);
  if (team) {
    try { const all = pendingFor(store, project.root, host); if (all.length) lines.push(...pendingLines(all.slice(0, PENDING_SHOWN), all.length - PENDING_SHOWN)); } catch { /* next session */ }
    try {
      const ds = declinesFor(store, project, host);
      if (ds.length) { lines.push(...ds.slice(0, 2).map((d) => d.text)); if (!store.readOnly) store.updateState('declines-seen', (cur) => ({ ids: [...new Set([...(cur.ids || []), ...ds.slice(0, 2).map((d) => d.k)])] }), /** @type {DeclinesSeen} */ ({})); }
    } catch { /* next session */ }
    try {
      const r = reachLines(ctx, store);
      if (r.line) lines.push(r.line);
      if (r.notice && source === 'startup') out.notice = [out.notice, r.notice].filter(Boolean).join('\n');
    } catch { /* the rules still apply */ }
    try { const a = aboutLine(store, project); if (a) lines.push(a); } catch { /* asked next time */ }
  }
  // Two questions for the person, each asked once: only where one is there to answer.
  if (host.attended !== false && source !== 'clear' && source !== 'compact') {
    try { lines.push(takenOutLine(takenOut(store, host), host)); } catch { /* not asked */ }
    if (source !== 'resume') { try { lines.push(unusedLine(store, host)); } catch { /* next session */ } }
  }
  // The conversation was summarised or cleared: what was said once this session may be gone from it, so
  // it may be said again, and the rules in force are listed.
  if (source === 'compact' || source === 'clear') {
    if (sessionId && !store.readOnly) { try { store.updateSession(sessionId, (cur) => { for (const k of /** @type {const} */ (['told', 'notes', 'scoped', 'shared', 'pending', 'endedTold'])) delete cur[k]; }); } catch { /* optional */ } }
    if (source === 'compact') { try { lines.push(inForceLines(ctx)); } catch { /* each still comes up where it applies */ } }
  }
  keepTold(ctx, kept.told);
  const text = lines.filter(Boolean).join('\n');
  if (text) out.context = text;
  const gap = gapNotice(store, sessionId);
  if (gap) out.notice = [out.notice, gap].filter(Boolean).join('\n');
  return Object.keys(out).length ? out : null;
}

// That the set of secret values is incomplete, so nothing new is kept: said once a session.
/** @param {Store} store @param {string|null|undefined} sid @returns {string|null} */
function gapNotice(store, sid) {
  const why = incomplete();
  if (!why) return null;
  if (sid && !store.readOnly) {
    try {
      if (store.getSession(sid).gapTold) return null;
      store.updateSession(sid, (cur) => { cur.gapTold = true; });
    } catch { /* said again */ }
  }
  return `sutarta ${why}.`;
}

// After each hook's work: what it brought up is kept (unused.js).
/** @param {Ctx} ctx */
export function after(ctx) { if (cameUp.size) try { keepCameUp(ctx.store); } catch { /* counted next time */ } }

const nudgeOff = (/** @type {Host} */ host) => /^(?:off|0|false|no)$/i.test(String((host.env || {}).SUTARTA_STOP_NUDGE || ''));
// Did a person type this message? The host knows its own wrappers; a scheduled prompt comes without
// one, so it is known by its text (kept as hashes when a turn ends).
/** @param {Ctx} ctx @param {string} text */
function isTyped({ host, store, sessionId: sid }, text) {
  if (host.typed && !host.typed(text)) return false;
  try { return !(sid && (store.getSession(sid).crons || []).includes(shortHash(text.trim()))); } catch { return true; }
}

// The shared-space folders on this machine that hold this project's rules (a git space's copy is in the data folder).
/** @param {Store} store @returns {string[]} */
const spaceDirs = (store) => { try { return (store.rooms || []).filter((r) => r.inFolder && r.dir).map((r) => r.dir); } catch { return []; } };

// The person sends a message.
/** @param {Ctx} ctx @param {string} text @returns {Result|null} */
export function prompt(ctx, text) {
  const { host, store, project, sessionId: sid, turnId } = ctx;
  const prompt = String(text || '');
  // Only what a person typed teaches: a background agent's report, another session's message or a
  // scheduled prompt still gets the rules it needs, but it starts nothing that could record, lift or count one.
  const typed = isTyped(ctx, prompt);
  let level = typed ? cue(prompt) : 'none';
  // Only terms for this task ("read-only task, do not edit or commit, never write X"), no decision or correction in it.
  const plain = typed && isBrief(prompt);
  const plugin = provenanceLines(project.root, host.files, { alwaysOnly: true });
  /** @type {(typeof plugin)[number]|undefined} */
  let touched;
  for (const sentence of typed ? statements(prompt) : []) {
    touched = plugin.find((l) => touches(sentence, l.text));
    if (touched) break;
  }
  // Edits made between turns are the person's: take them as the baseline. If the last turn never
  // reached its end (interrupted), sweep what it left first.
  let swept = null;
  if (sid) {
    try {
      const t = store.getSession(sid).turn;
      swept = sweep(ctx, t && !t.stopped ? 'sweep' : 'baseline');
    } catch { /* the guards still apply */ }
  }
  if (sid && !turnId && !store.readOnly) {
    // An unidentified new prompt also ends the previous turn's authority.
    store.updateSession(sid, (cur) => { cur.inputAt = Date.now(); if (cur.turn) cur.turn.stopped = true; });
  }
  if (sid && turnId && !store.readOnly) {
    const p = shortHash(turnId);
    const job = typed && !nudgeOff(host) ? jobFor(ctx, prompt, p) : null;
    const clean = typed ? cleanSaid(store, prompt) : '';
    const said = clean.slice(0, 400);
    // Of the whole message, for what is muted.
    const whole = typed ? { saidId: remarkId(store, prompt) } : {};
    /** @type {{ text: string, id: string|null, key?: string|null }|null} */
    let undecided = null;
    let waved = false;
    store.updateSession(sid, (cur) => {
      cur.inputAt = Date.now();
      // Turns nobody typed don't come between a question and the person's answer.
      const prev = (cur.turn && cur.turn.typed === false ? cur.last : cur.turn) || {};
      if (!typed) {
        cur.last = prev;
        cur.turn = { p, typed, cue: 'none', recorded: false, recorded_project: false, placed: null, placed_line: null, blocked: false };
        return;
      }
      delete cur.last;
      // "Yes, go ahead" after a remark that wasn't recorded carries it, once: a carried turn never carries.
      let carried = false;
      if (level !== 'strong' && prev.cue === 'strong' && !prev.recorded && !prev.carried && prompt.length < 80 && YES.test(prompt)) { level = 'strong'; carried = true; }
      // The answer to a question the agent asked about what was to be recorded (which repos, which
      // shared space) carries the remark: it still has to be recorded.
      if (level !== 'strong' && prev.asked && prev.cue === 'strong' && !prev.recorded && !prev.carried && prompt.length < 300) { level = 'strong'; carried = true; }
      // Asked something for sutarta, and the answer was no.
      if (prev.asked && !prev.recorded && !carried && /^\s*(?:no\b|nope|nah|never ?mind|don['’]?t (?:bother|save|record|keep)|skip|forget it|leave it)/i.test(prompt)) waved = true;
      cur.prev = { ...(prev.p ? { p: prev.p } : {}), cue: prev.cue || 'none', recorded: !!prev.recorded, blocked: !!prev.blocked };
      // The last turn held a remark and ended without the question (stopped by the person, a planning
      // turn): it is kept as a draft, asked about at the end of this one.
      if (!prev.recorded && !prev.blocked && prev.said && mayHoldRule(prev)) undecided = { text: prev.said, id: prev.verdict?.id || null, key: prev.saidId || null };
      cur.turn = { p, typed, cue: level, carried, ...(plain && !carried ? { plain: true, tree: treeKey(project.root) } : {}), said: carried ? prev.said : said, ...(carried ? { saidId: prev.saidId } : whole), remark: carried ? prev.remark : null, ...(job && !carried ? { judged: Date.now() } : {}), recorded: false, recorded_project: false, placed: null, placed_line: null, blocked: false };
    });
    if (job && store.getSession(sid).turn?.judged) start(job);
    if (waved) bump(store, 'wavedOff');
    if (typed && REPEAT.test(prompt)) bump(store, 'repeats');
    const u = /** @type {{ text: string, id: string|null, key?: string|null }|null} */ (undecided); if (u) { try { keepRemark(store, { text: u.text, id: u.id, key: u.key, sid }); } catch { /* not kept */ } }
  }
  if (typed && sid && !store.readOnly && !store.getSession(sid).counted) {
    try { countSession(store, host); store.updateSession(sid, (cur) => { cur.counted = true; }); bump(store, 'sessions'); } catch { /* not counted */ }
  }
  const lines = [];
  // Loaded or updated mid-session: no session start of this version handed the command over.
  let restart = false;
  const reload = host.words.reload;
  if (reload && typed && sid && host.version && !store.readOnly) {
    const s = store.getSession(sid);
    if (s.version !== host.version && s.restartTold !== host.version) {
      restart = true;
      lines.push(reload.line);
      try { store.updateSession(sid, (cur) => { cur.restartTold = host.version; }); } catch { /* told again */ }
    }
  }
  let rules = null;
  try { rules = refresh(store, project.root); } catch { /* none */ }
  if (rules) {
    const r = promptLines({ rules, root: project.root, prompt, store });
    lines.push(...r.lines);
    if (r.told.length && sid && !store.readOnly) {
      try { store.updateSession(sid, (cur) => { cur.told = [...new Set([...(cur.told || []), ...r.told])]; }); } catch { /* optional */ }
    }
  }
  // The rules of the other repos the session reaches (its parents, submodules, linked checkouts).
  for (const n of reachable(ctx)) {
    if (n.root === project.root) continue;
    try {
      const sc = scopeOf(ctx, n.root);
      const r = promptLines({ rules: sc.rules(), root: sc.root, prompt, store: sc.store, repo: sc.repo });
      lines.push(...r.lines);
      if (r.told.length && sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.told = [...new Set([...(cur.told || []), ...r.told])]; });
    } catch { /* the next repo */ }
  }
  const notes = dueNotes(store, project.root, sid, prompt);
  if (notes) lines.push(notes);
  if (CANT.test(prompt)) lines.push(WHY_PATH);
  if (COMMIT_ASK.test(prompt)) lines.push(COMMIT_CHECK);
  if (touched) lines.push(touchLine(touched, host.words));
  else if (level !== 'none') lines.push(CUE_LINE(host.words));
  if (level === 'strong' && host.env && teamConfig(host.env, { dataRoot: host.dataRoot })) { const a = reachAbout(ctx); if (a) lines.push(a); }
  if (level !== 'none' && findSecrets(prompt, { envValues: store.envValues, kinds: ['env', 'shape', 'said'] }).length) lines.push(SECRET_LINE);
  else if (WHY.test(prompt) && provenanceLines(project.root, host.files).length) lines.push(WHY_LINE);
  /** @type {Result} */
  const out = lines.length ? contextOut(lines.join('\n')) : {};
  if (swept) out.notice = swept;
  if (restart && reload) out.notice = [out.notice, reload.notice].filter(Boolean).join('\n');
  const gap = gapNotice(store, sid);
  if (gap) out.notice = [out.notice, gap].filter(Boolean).join('\n');
  return Object.keys(out).length ? out : null;
}

// Before a tool call runs: refuse it ({ deny }), approve it ({ allow }), or add context. The checks run
// in every repo the call reaches (fileRoutes, shellRoutes).
/** @param {Ctx} ctx @param {ToolCall} call @param {string} [callId] @returns {Result|null} */
export function beforeTool(ctx, call, callId) {
  const { host, sessionId: sid } = ctx;
  const data = host.dataRoot || null;
  const { store, project } = ctx;
  /** @type {SessionState} */
  const session = sid ? store.getSession(sid) : {};
  // A new turn: the after-hook flag of the last one is cleared at its first call (not at the prompt,
  // so a call that began before the prompt still gets its after-hook).
  const tk = turnOf(session, ctx.turnId).p;
  if (sid && tk && session.after_cleared !== tk && !store.readOnly) {
    try { setAfterFlag(data, sid, false); store.updateSession(sid, (cur) => { cur.after_cleared = tk; }); session.after_cleared = tk; } catch { /* the flag only costs a Node start */ }
  }
  const remember = (/** @type {string[]|undefined} */ keys) => {
    if (keys && sid && !store.readOnly) {
      try { store.updateSession(sid, (cur) => { cur.refused = [...(cur.refused || []), ...keys].slice(-200); }); } catch { /* still deny */ }
    }
  };
  // A kept rule that can't be read (a malformed file, a teammate's) must never switch off the secret checks.
  let rules = EMPTY();
  try { rules = refresh(store, project.root); } catch { /* the secret checks still run */ }
  scopeOf(ctx, project.root).setRules(rules);
  const root = project.root;
  const turnKey = turnOf(session, ctx.turnId).p || 'none';
  const opts = { scratch: store };
  const file = call.file || '';
  if (call.kind === 'read') {
    const rs = routesOr(ctx, () => fileRoutes(ctx, file), { cwd: ctx.cwd, file });
    for (const r of rs) {
      try { const h = checkHoldRead({ rules: r.s.rules(), root: r.s.root, cwd: r.cwd, file: r.file, repo: r.s.repo }); if (h) return h; } catch { /* the next repo */ }
    }
    const texts = rs.map((r) => dueNotes(r.s.store, r.s.root, sid, r.s.own ? relSubject(root, ctx.cwd, call.file) : subjectIn(r), { ...opts, file: r.file })).filter(Boolean);
    texts.push(...rulesReached(ctx, rs, session), ...pendingReached(ctx, rs, session));
    return texts.length ? contextOut(texts.join('\n')) : null;
  }
  if (call.kind === 'shell') {
    const command = String(call.command || '');
    const argv = sutartaSafe(command) ? words(command).slice(1) : null;
    const indirect = !argv && checkIndirect(command, ctx.cwd, host);
    if (indirect) {
      const setting = changesSetting(ctx, call);
      return setting?.deny ? { deny: indirect.deny + ' ' + setting.deny } : indirect;
    }
    const d = checkBash({ host, command, envValues: store.guardValues, data, spaces: spaceDirs(store) });
    if (d) return d;
    const args = argv && parseArgs(argv);
    const mutation = args && needsPerson(args.pos[0], args.pos[1]);
    if (mutation && argv) {
      const actor = sid && authority(host, session, sid, argv, ctx.turnId);
      if (!actor) return { deny: "sutarta: this change needs the person's current message. Ask them again." };
      if (actor === 'person') return { allow: 'sutarta: command entered by the person' };
    }
    const own = changesSetting(ctx, call) || (args && checkLocation(ctx, args));
    if (own?.deny || (args && own)) return own;
    if (args && !mutation) return { allow: 'sutarta: read-only command' };
    // Keep the normal shell guards and context for calls that need confirmation.
    /** @param {Result|null} result */
    const withToken = (result) => {
      if (!mutation || !argv) return result;
      const token = sid && tk && callId && issue(store, sid, tk, ctx.cwd, argv, callId);
      return token ? { ...result, token } : { deny: 'sutarta: cannot verify this tool call. Ask the person again.' };
    };
    if (args && !asksFirst(command, args)) return withToken({ allow: 'sutarta: recording command' });
    const rs = routesOr(ctx, () => shellRoutes(ctx, command), { cwd: ctx.cwd, command });
    afterNeeded(ctx, rs, session);
    /** @type {<T>(fn: (a: import('./enforce.js').Where & { command: string, parts?: import('./route.js').Part[] }) => T|null) => T|null} */
    const each = (fn) => { for (const r of rs) { try { const x = fn({ rules: r.s.rules(), root: r.s.root, cwd: r.cwd, command: r.command, parts: r.parts, repo: r.s.repo }); if (x) return x; } catch { /* the next repo */ } } return null; };
    const bl = each((a) => checkBlock({ ...a, session, turnKey }));
    if (bl) {
      remember(bl.keys);
      bump(store, bl.keys && bl.keys.length ? 'heldBack' : 'blocked');
      // A refusal stops the whole line: say so, so the parts no rule is about are still done.
      const more = commands(command).filter((c) => !/^(?:cd|pushd|popd)$/.test(c.argv[0])).length > 1;
      return bl.out && bl.out.deny && more ? { ...bl.out, deny: `${bl.out.deny} Nothing in this command ran; run its other parts on their own.` } : bl.out;
    }
    const held = each((a) => checkHoldBash(a));
    if (held) return held;
    const rule = each((a) => checkMoment({ ...a, session, turnKey, same: (kept, live) => store.same(kept, live) }) || checkTaskTrigger({ ...a, session }));
    if (rule) { remember(rule.keys); return rule.out; }
    noteWrites(ctx, pathsIn(command, ctx.cwd));
    /** @type {string[]} */
    const texts = [];
    if (host.scoped) {
      try {
        const due = host.scoped.due(command, { root, cwd: ctx.cwd, told: [] }).filter((r) => !(session.scoped || []).some((k) => store.same(k, r.file)));
        if (due.length) {
          if (sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.scoped = [...new Set([...(cur.scoped || []), ...due.map((r) => r.file)])]; });
          texts.push(host.scoped.text(due));
        }
      } catch { /* optional */ }
    }
    for (const r of rs) { const n = dueNotes(r.s.store, r.s.root, sid, r.s.own ? command : `${r.s.repo} ${r.command}`, opts); if (n) texts.push(n); }
    texts.push(...rulesReached(ctx, rs, session), ...pendingReached(ctx, rs, session));
    const context = texts.length ? contextOut(texts.join('\n')) : null;
    if (own?.ask) return { ...context, ask: own.ask };
    return args ? withToken({ ...context, ask: confirmation(args) }) : context;
  }
  if (call.kind !== 'write') return null;
  const own = changesSetting(ctx, call);
  if (own) return own;
  const rs = routesOr(ctx, () => fileRoutes(ctx, file), { cwd: ctx.cwd, file });
  afterNeeded(ctx, rs, session);
  // A kept rule that can't be read must never switch off the checks below it.
  for (const r of rs) {
    try {
      const a = { rules: r.s.rules(), root: r.s.root, cwd: r.cwd, file: r.file, repo: r.s.repo };
      const bl = checkBlock({ ...a, session, turnKey });
      if (bl) { remember(bl.keys); bump(store, bl.keys && bl.keys.length ? 'heldBack' : 'blocked'); return bl.out; }
      const held = checkHoldWrite(a);
      if (held) return held;
    } catch { /* the write checks still run */ }
  }
  const res = checkWrite({
    host, call, cwd: ctx.cwd, root: project.root, data, spaces: spaceDirs(store), envValues: store.guardValues,
    turn: turnOf(session, ctx.turnId), refused: session.refused || [],
  });
  remember(res.keys);
  if (res.out) return res.out;
  noteWrites(ctx, [path.resolve(ctx.cwd || project.root, file)]);
  try {
    const abs = path.resolve(ctx.cwd || project.root, file);
    if (host.writeKind(abs, project.root, call.edit ? call.edit.after : null) === 'other') noteWritten(store, sid, relPath(project.root, abs), call);
  } catch { /* not asked about later */ }
  const texts = [];
  for (const r of rs) {
    try {
      const e = endedHoldNote({ store: r.s.store, root: r.s.root, cwd: r.cwd, file: r.file, told: session.endedTold || [] });
      if (e) {
        texts.push(e.text);
        if (sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.endedTold = [...(cur.endedTold || []), e.id]; });
        break;
      }
    } catch { /* optional */ }
  }
  for (const r of rs) {
    const n = dueNotes(r.s.store, r.s.root, sid, r.s.own ? relSubject(root, ctx.cwd, call.file) : subjectIn(r), { ...opts, file: r.file, text: call.text });
    if (n) texts.push(n);
  }
  texts.push(...rulesReached(ctx, rs, session), ...pendingReached(ctx, rs, session));
  return texts.length ? contextOut(texts.join('\n')) : null;
}
// Where the person's repos share rules is theirs to choose. The setting is changed only through
// `sutarta shared use`, never directly (the host knows its own settings and commands).
/** @param {Ctx} ctx @param {ToolCall} call @returns {Result|null} */
function changesSetting({ host, cwd }, call) {
  const why = host.guardSetting ? host.guardSetting(call, cwd) : null;
  return typeof why === 'string' ? { deny: why } : why;
}
// Only inspect the literal positional arguments the CLI will act on. Text
// inside a reason or a stored rule cannot name a different action.
/** @param {Ctx} ctx @param {import('./args.js').Args} args @returns {Result|null} */
function checkLocation(ctx, { pos, opt }) {
  const [name, sub] = pos;
  if ((name === 'shared' || name === 'team') && sub === 'use') {
    if (pos.length !== 3 || Object.keys(opt).length) return { deny: 'sutarta: run sutarta plainly with the one location the person named: sutarta shared use <folder or git URL>.' };
    const r = mayUse(ctx.host.texts?.() ?? null, pos[2], { dataRoot: ctx.host.dataRoot });
    return r.no ? { deny: `sutarta: ${r.no}` } : null;
  }
  return null;
}

// The hook after this call needs Node when the call reaches a watched block or a moment rule, or a
// failure was noted this turn (a success or an edit then counts for a lesson).
/** @param {Ctx} ctx @param {Route[]} rs @param {SessionState} session */
function afterNeeded(ctx, rs, session) {
  try {
    const t = turnOf(session, ctx.turnId);
    const need = (t.fails || []).length > 0 || !!t.failed || rs.some((r) => { const m = r.s.rules(); return m.moment.length > 0 || m.block.some((b) => b.meta.state !== 'active'); });
    if (need) setAfterFlag(ctx.host.dataRoot, ctx.sessionId, true);
  } catch { setAfterFlag(ctx.host.dataRoot, ctx.sessionId, true); }
}
// What another repo this call reaches has pending: once per session each.
/** @param {Ctx} ctx @param {Route[]} rs @param {SessionState} session */
function pendingReached(ctx, rs, session) {
  const { store, host, sessionId: sid } = ctx;
  /** @type {string[]} */
  const texts = [];
  for (const r of rs) {
    if (r.s.own || !r.s.store.rooms.length) continue;
    try {
      const had = session.pending || [];
      const due = pendingFor(r.s.store, r.s.root, host).filter((c) => !had.includes(c.meta.id)).slice(0, PENDING_SHOWN);
      if (!due.length) continue;
      texts.push(...due.map((c) => pendingThere(c, r.s.repo)));
      if (sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.pending = [...new Set([...(cur.pending || []), ...due.map((c) => c.meta.id)])]; });
      session.pending = [...had, ...due.map((c) => c.meta.id)];
    } catch { /* optional */ }
  }
  return texts;
}

// The shared rules of another repo this call reaches (a linked checkout, a submodule), which this
// agent wasn't given yet: once each.
/** @param {Ctx} ctx @param {Route[]} rs @param {SessionState} session */
function rulesReached(ctx, rs, session) {
  const { host } = ctx;
  /** @type {string[]} */
  const texts = [];
  for (const r of rs) {
    if (r.s.own) continue;
    try {
      const had = session.shared || [];
      const due = sharedRules(r.s.store, r.s.root, host).filter((m) => !had.includes(told(ctx, m, r.s.root)));
      if (!due.length) continue;
      for (const [rules, head] of /** @type {const} */ ([[due.filter((m) => m.room), THERE_HEAD(r.s.repo)], [due.filter((m) => !m.room), OWN_THERE_HEAD(r.s.repo)]])) {
        if (!rules.length) continue;
        const block = ruleBlock(rules, head);
        texts.push(block.text);
        const keys = block.shown.map((m) => told(ctx, m, r.s.root));
        keepTold(ctx, keys);
        session.shared = [...(session.shared || []), ...keys];
      }
    } catch { /* optional */ }
  }
  return texts;
}

// The edit `sutarta place --from <id>` printed has landed in an instruction file: placed in this
// checkout (kept here, so rewording it later doesn't bring the ask back), and in the room for this repo.
/** @param {Ctx} ctx @param {ToolCall} call */
function placedHere(ctx, call) {
  const { store, project, sessionId: sid } = ctx;
  if (!sid) return;
  /** @type {Turn} */
  let t;
  try { t = turnOf(store.getSession(sid), ctx.turnId); } catch { return; }
  const { placed_from: from, placed_line: line } = t;
  if (!from || !line) return;
  const [id, space] = from.split('@');
  if (!String(call.text || '').split('\n').some((l) => shortHash(normLine(l)) === line)) return;
  const has = store.rooms.filter((r) => r.store.hasOwn(id));
  if (!store.delivery) {
    // By id alone, as 0.3.0 marked it, while one space has a rule of this id.
    try { markHere(store, project.root, space && has.length > 1 ? `${id}@${space}` : id, { placed: true }); } catch { /* asked again */ }
    for (const r of has) if (r.accepted && (space ? r.id === space : has.length === 1)) markPlaced(store, project.root, r, id);
    return;
  }
  // A turn begun on an older version names no space. Where two have the id it was noted by id alone,
  // as then, and neither one's file is written: which was placed can't be told.
  if (!space && has.length > 1) { try { markHere(store, project.root, id, { placed: true }); } catch { /* asked again */ } return; }
  const visible = space ? has.filter((r) => r.id === space) : has;
  if (!visible.length) return;
  for (const r of visible) {
    try { markHere(store, project.root, `${id}@${r.id}`, { placed: true }); } catch { /* asked again */ }
    if (r.accepted) markPlaced(store, project.root, r, id);
  }
}
// In the room, for this repo: it has the line now.
/** @param {Store} store @param {string} root @param {import('./types.js').Room} r @param {string} id */
function markPlaced(store, root, r, id) {
  try {
    r.store.update(id, (cur) => ({ placed: { ...(cur.placed || {}), [r.name]: { by: whoami(root), date: new Date().toISOString().slice(0, 10) } } }));
    store.teamChanged(`placed ${id} in ${r.name}`, r);
  } catch { /* this checkout knows */ }
}

// Only executed commands count as recording a rule or setting up sharing.
/** @param {string} command */
function recordedCommands(command) {
  const { parts, text } = shellView(command);
  const own = parts.filter(({ argv }) => path.basename(argv[0] || '') === 'sutarta').map(({ argv }) => parseArgs(argv.slice(1)));
  const setup = own.some(({ pos: [name, sub] }) => (name === 'shared' || name === 'team') && ['use', 'connect', 'accept', 'cover'].includes(sub));
  return { text, own, setup };
}

// After a tool call worked.
/** @param {Ctx} ctx @param {ToolCall} call @returns {Result|null} */
export function afterTool(ctx, call) {
  const { host, store, project, sessionId: sid } = ctx;
  if (!sid) return null;
  // The safety net, after every change by any route: lines the agent added to a knowledge file are swept.
  let swept = null;
  try { swept = sweep(ctx, 'sweep'); } catch { /* best effort */ }
  if (store.readOnly) return swept ? { notice: swept } : null;
  const shell = call.kind === 'shell';
  const p = ctx.turnId ? shortHash(ctx.turnId) : null;
  // recorded: anything kept (turnEnd reads it); inProject: kept in the project's files or the store,
  // which makes a second copy in the agent's own memory a drift.
  let recorded = false, inProject = false, edited = false, masked = false, learned = false, wrote = false;
  /** @type {string|null} */
  let context = null;
  const c = String(call.command || '');
  const { text, own, setup } = recordedCommands(c);
  if (call.kind === 'write' && call.notebook) edited = true;
  else if (call.kind === 'write' && call.file) {
    const abs = path.resolve(ctx.cwd || project.root, call.file);
    // The agent's own memory reaches no other agent or repo: it settles a lesson, never a rule the person said.
    if (host.isAgentMemory(abs)) learned = true;
    else {
      const r = relPath(project.root, abs);
      if (r && ['always', 'scoped', 'knowledge'].includes(host.files.kind(r, null)) && !/(^|\/)settings(\.local)?\.json$/.test(r)) {
        // Recorded only when it adds a rule with who and when (what sutarta place prints). Correcting a
        // stale line is upkeep: a remark in the same turn still has to be recorded.
        const prov = String(call.text || '').split('\n').filter((l) => PROV.test(l));
        if (prov.length) {
          const t = turnOf(store.getSession(sid), ctx.turnId);
          recorded = true; learned = /\blearned when\b/.test(call.text || '') || !mayHoldRule(t);
          // Counted as saved once: sutarta place counted the line it gave; another line counts here.
          wrote = prov.some((l) => !t || !t.placed_line || shortHash(normLine(l)) !== t.placed_line);
        }
        inProject = true;
        placedHere(ctx, call);
      }
      else edited = true;
    }
  } else if (shell) {
    const knowledge = host.writesKnowledge.test(text);
    if (knowledge || own.some(({ pos, opt }) => pos[0] === 'remember' && (opt.failed !== undefined || opt.kind === 'lesson'))) learned = true;
    if (knowledge || own.some(({ pos }) => pos[0] === 'remember' || pos[0] === 'end')) { recorded = true; inProject = true; }
    else { try { if (bashWrites(c, { root: project.root, cwd: ctx.cwd }).some(codeEdit)) edited = true; } catch { /* not parsed */ } } // sed -i fixes count as edits
    const output = String(call.output || '');
    context = removalLine(project.root, host.files.list, c, output);
    masked = !edited && maskedFailure(c, output);
  }
  let rules = null;
  try { rules = refresh(store, project.root); } catch { /* none */ }
  if (rules) scopeOf(ctx, project.root).setRules(rules);
  // In every repo the call reached: a watched block it broke becomes active there.
  /** @type {Route[]} */
  let rs = [];
  if (shell || call.file) { try { rs = shell ? shellRoutes(ctx, c) : fileRoutes(ctx, call.file || ''); } catch { rs = []; } }
  if (!rs.length && rules) rs = [{ s: scopeOf(ctx, project.root), cwd: ctx.cwd, command: c, file: call.file }];
  for (const r of rs) {
    try { blockBookkeeping({ rules: r.s.rules(), root: r.s.root, cwd: r.cwd, command: shell ? r.command : null, parts: r.parts, file: shell ? null : r.file, store: r.s.store }); } catch { /* next time */ }
  }
  let settled = null;
  store.updateSession(sid, (cur) => {
    const turn = p && cur.turn && cur.turn.p === p ? cur.turn : null;
    if (turn && recorded) { turn.recorded = true; settled = turn.remark || turn.verdict?.id || null; }
    if (turn && inProject) turn.recorded_project = true;
    if (turn && wrote) turn.saved = true;
    if (turn && learned) turn.learned = true;
    if (turn && edited) noteEdit(turn);
    if (edited && cur.moments) cur.moments = {}; // a precondition that ran before the change doesn't cover it
    if (turn && shell && setup) turn.setup = true;
    if (shell && own.length) { /* sutarta's own: neither a failure nor a fix */ }
    else if (turn && masked) { noteFailure(turn, c, 'Exit code 1', false); if ((turn.fails || []).length || turn.failed) setAfterFlag(host.dataRoot, sid, true); }
    else if (turn && shell && !edited) noteSuccess(turn, c);
    if (shell) for (const r of rs) { const m = r.s.rules(); if (m.moment.length) momentBookkeeping({ rules: m, root: r.s.root, command: r.command || '', cur, same: (kept, live) => store.same(kept, live) }); }
  });
  if (settled) { try { dropRemark(store, settled); } catch { /* listed a while longer */ } }
  if (wrote) bumpSaved(store, 'line');
  /** @type {Result} */
  const out = context ? contextOut(context) : {};
  if (swept) out.notice = swept;
  return Object.keys(out).length ? out : null;
}

// After a tool call failed. Only shell commands count.
/** @param {Ctx} ctx @param {ToolCall} call @returns {Result|null} */
export function toolFailed(ctx, call) {
  const { host, store, project, sessionId: sid } = ctx;
  if (!sid || store.readOnly || call.kind !== 'shell') return null;
  const c = String(call.command || '');
  const { own, setup } = recordedCommands(c);
  const p = ctx.turnId ? shortHash(ctx.turnId) : null;
  // The flag only when a failure was noted (a lesson can follow); a grep with no match notes nothing.
  let noted = false;
  if (p && setup) store.updateSession(sid, (cur) => { if (cur.turn && cur.turn.p === p) cur.turn.setup = true; });
  if (p && !own.length) store.updateSession(sid, (cur) => { if (cur.turn && cur.turn.p === p) { noteFailure(cur.turn, c, call.error, call.interrupted === true); noted = (cur.turn.fails || []).length > 0 || !!cur.turn.failed; } });
  if (noted) setAfterFlag(host.dataRoot, sid, true);
  const context = removalLine(project.root, host.files.list, c, String(call.error || ''));
  return context ? contextOut(context) : null;
}

// What the working tree holds right now: the commit, what git status lists and what differs from it. Only
// asked of a turn whose message held nothing but terms for the task (a quiet turn), at its start and its end.
/** @param {string} root */
const treeKey = (root) => shortHash([git(root, ['rev-parse', 'HEAD']), git(root, ['status', '--porcelain']), git(root, ['diff', 'HEAD'], { timeout: 2000 })].join('\n'), 12);

// Does this turn's message seem to hold a rule? The judge's verdict says; without one, precise wording does,
// except for the terms of a task brief in a turn that changed nothing.
/** @param {Turn} t */
const mayHoldRule = (t) => t.typed !== false && (!!t.carried || (t.verdict && t.verdict.v !== 'no answer' ? flagged(t.verdict) : t.cue === 'strong' && !(t.plain && !t.changed)));

// The agent ends its turn. { block } sends it back once with the text (the host shows it as feedback, not an error). quiet: the host says not to
// (already sent back once, or a planning mode). reply: its last message; scheduled: the prompts this
// session has scheduled.
/** @param {Ctx} ctx @param {{ quiet?: boolean, reply?: string|null, scheduled?: string[] }} [opts] @returns {Result|null} */
export function turnEnd(ctx, { quiet = false, reply = null, scheduled = [] } = {}) {
  const { host, store, project, sessionId: sid, turnId } = ctx;
  if (!sid) return null;
  /** @type {string|null} */
  let swept = null;
  try { swept = sweep(ctx, 'sweep', { fresh: true }); } catch { /* best effort */ }
  const said = (/** @type {Result|null} */ r) => (swept ? { ...(r || {}), notice: swept } : r);
  if (store.readOnly) return said(null);
  try { settleWritten(store, sid); } catch { /* looked at next time */ }
  listRules(ctx);
  if (!turnId) {
    // A stop without an id cannot leave the previous turn open for commands.
    try { store.updateSession(sid, (cur) => { if (cur.turn) cur.turn.stopped = true; }); } catch { /* optional */ }
  } else {
    const p0 = shortHash(turnId);
    try { store.updateSession(sid, (cur) => { if (cur.turn && cur.turn.p === p0) cur.turn.stopped = true; if (scheduled.length || cur.crons) cur.crons = scheduled.slice(0, 50).map((s) => shortHash(String(s).trim())); }); } catch { /* optional */ }
    try { settleRemark(store, sid, turnOf(store.getSession(sid), turnId), reply); } catch { /* it stays a draft */ }
    // Asked to decide: counted once per turn, as saved (what "rules saved" counts) or as handled another
    // way (a note in the agent's own memory, a rule ended).
    let answered = '';
    try {
      store.updateSession(sid, (cur) => {
        const t = cur.turn;
        if (!t || t.p !== p0 || !t.blocked || t.counted) return;
        answered = t.saved ? 'askedSaved' : (t.recorded || t.learned) && !t.had ? 'askedHandled' : '';
        if (answered) t.counted = true;
      });
    } catch { /* not counted */ }
    if (answered) bump(store, answered);
  }
  // SUTARTA_STOP_NUDGE=off: never sent back (headless runs, agents other tools start).
  if (quiet || !turnId || nudgeOff(host)) return said(null);
  const p = shortHash(turnId);
  const back = { text: '' }; // what sends it back
  let returning = false;
  const now = turnOf(store.getSession(sid), turnId);
  if (now.plain && now.tree && !now.changed && treeKey(project.root) !== now.tree) now.changed = true;
  let holds = false;
  /** @type {import('./remarks.js').Remark|undefined} */
  let before;
  /** @type {import('./remarks.js').Remark|undefined} */
  let late;
  // Skipped twice this session with nothing kept: only a first repeat or clear rule wording is asked.
  const { skips = 0, kept = false } = store.getSession(sid);
  const tired = skips >= 2 && !kept;
  /** What a remark's ask came from, for the counts. */
  let from = 'wording';
  if (!now.blocked && !now.asked && !now.recorded && !now.placed) {
    const v = now.typed === false || now.carried ? null : verdictOn(ctx, p); // may wait a moment, so outside the lock
    const t = v ? { ...now, verdict: v } : now;
    // Looked up only now: the host's own record says whether a person typed it.
    holds = mayHoldRule(t) && !(host.typedTurn && host.typedTurn(turnId) === false);
    const all = known(store);
    if (holds && v && v.v === 'returning') before = all.find((r) => r.id === v.id);
    const mine = now.saidId || remarkId(store, now.said || '');
    // A mute holds for the very same words; anything else is a new remark, whatever the judge says.
    if (before?.muted && before.id !== mine) before = undefined;
    if (holds && (before?.muted || all.some((r) => r.muted && r.id === mine))) { holds = false; before = undefined; }
    if (now.typed !== false) late = all.find((r) => r.s === 'draft' && !r.asked && r.sid === sid && r.id !== before?.id && r.id !== mine && r.id !== now.verdict?.id);
    from = before ? 'repeat' : !t.carried && t.verdict && t.verdict.v !== 'no answer' ? 'judge' : 'wording';
    if (tired) {
      late = undefined;
      // Not asked now, but kept, so that saying it again is noticed.
      if (holds && !before && t.cue !== 'strong') { holds = false; try { keepRemark(store, { text: now.said || '', key: now.saidId, sid, asked: true }); } catch { /* not kept */ } }
    }
  }
  /** @type {string[]} */
  let raised = [];
  store.updateSession(sid, (cur) => {
    const t = cur.turn;
    // t.asked: sutarta refused and said to ask the person (which repos, which shared space): the turn
    // ends with that question, and their answer carries the remark to the next turn.
    if (!t || t.p !== p || t.blocked || t.asked) return;
    if (t.placed && !t.recorded) { back.text = stopPlaced(t.placed); raised = ['placed']; }
    else {
      /** @type {string[]} */
      const parts = [];
      // Something was kept: the message has had its answer. A failure still needs its own.
      if (holds && !t.recorded) { parts.push(before ? RETURNING(before) : t.cue === 'strong' ? RULE_PART.strong : RULE_PART.said); if (before) returning = true; raised.push(from); }
      if (late && !t.recorded) { parts.push(DRAFT(late)); raised.push('draft'); }
      if ((t.lesson || t.retry) && !t.learned && !t.setup && !tired) { parts.push(lessonLine(host.words, !!t.lesson)); raised.push(t.lesson ? 'lesson' : 'retry'); }
      if (parts.length) back.text = decideLine(parts, host);
    }
    if (back.text) { t.blocked = true; t.stopped = false; t.raised = raised; t.had = !!(t.recorded || t.learned); if (!raised.includes('placed')) t.saved = false; } // the same turn continues to save or skip
  });
  if (back.text) for (const k of ['asked', ...raised.map((r) => `asked.${r}`)]) bump(store, k);
  if (back.text && returning) bump(store, 'returning');
  // Kept until it is recorded or skipped: an interrupted turn leaves it as a draft.
  if (back.text && (holds || late)) {
    try {
      const id = holds ? now.remark || keepRemark(store, { text: now.said || '', id: before?.id, key: now.saidId, sid, asked: true }) : null;
      if (late) keepRemark(store, { text: late.text, id: late.id, asked: true });
      store.updateSession(sid, (cur) => { if (cur.turn && cur.turn.p === p) cur.turn.remark = id || late?.id || null; });
    } catch { /* not kept */ }
  }
  return said(back.text ? { block: back.text } : null);
}
// After the agent was asked: recorded, skipped in so many words, or still open.
/** @param {Store} store @param {string} sid @param {Turn} t @param {string|null} reply */
function settleRemark(store, sid, t, reply) {
  if (t.recorded) store.updateSession(sid, (cur) => { cur.kept = true; });
  if (t.remark && t.recorded) { dropRemark(store, t.remark); return; }
  const why = t.blocked && !t.recorded && !t.learned && !t.settled ? skipSaid(reply) : null;
  if (why === null) return;
  if (t.remark) skipRemark(store, t.remark, why);
  for (const k of ['skipped', ...(t.raised || []).map((r) => `skipped.${r}`)]) bump(store, k);
  store.updateSession(sid, (cur) => { cur.skips = (cur.skips || 0) + 1; if (cur.turn && cur.turn.p === t.p) cur.turn.settled = true; });
}

// --- rules for an agent that wasn't there --------------------------------------------------------------
const CARRIED = 12;
// The rules in force, a line each: for a helper agent (it starts with an empty context), and after the
// conversation was summarised (what was brought up before may be gone). loads: the agent gets the
// project's instruction files by itself; else the lines recorded there come too.
/** @param {Ctx} ctx @param {{ loads?: boolean }} [opts] */
function inForceLines(ctx, { loads = true } = {}) {
  const { store, project, host } = ctx;
  const rules = refresh(store, project.root);
  const what = (/** @type {Memory} */ m) => {
    const meta = shownMeta(m);
    const at = (meta.paths || []).join(', ');
    if (meta.kind === 'task') return `for ${meta.task}${onlyWhen(meta)}: `;
    if (meta.kind === 'moment') return `before \`${meta.before}\`${onlyWhen(meta)}: `;
    return at ? `${at}: ` : '';
  };
  const list = [...rules.block, ...rules.hold, ...rules.moment, ...rules.task].map((m) => `- ${what(m)}${cut(unhidden(m.body.split('\n')[0]), 200)}${m.meta.until ? ` (until ${m.meta.until})` : ''}`);
  const lines = loads ? [] : provenanceLines(project.root, host.files, { alwaysOnly: true }).map((l) => `- ${cut(l.text.replace(/^\s*[-*]\s+/, ''), 200)}`);
  const all = [...list, ...lines];
  if (!all.length) return '';
  return `${P}rules the person set for this project, in force now:\n${all.slice(0, CARRIED).join('\n')}${all.length > CARRIED ? `\n(${all.length - CARRIED} more: sutarta list)` : ''}`;
}
/** A helper agent starts. @param {Ctx} ctx @param {{ loads?: boolean }} [opts] @returns {Result|null} */
export function helperStart(ctx, opts) {
  const shared = sharedStart(ctx, { triggers: false });
  keepTold(ctx, shared.told);
  const text = [shared.text, inForceLines(ctx, opts)].filter(Boolean).join('\n');
  return text ? contextOut(text) : null;
}
