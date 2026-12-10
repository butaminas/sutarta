// The session engine: what the plugin does at each moment of an agent session, whatever the host.
// An adapter turns its host's events into these calls (one Node start per event) and turns the
// results into what its host reads:
//   sessionStart(ctx, { source })   →  { context, notice }
//   prompt(ctx, text)               →  { context }
//   beforeTool(ctx, call)           →  { deny } | { allow } | { context }
//   afterTool(ctx, call)            →  { context }
//   toolFailed(ctx, call)           →  { context }
//   turnEnd(ctx, { quiet })         →  { block }
// Any of them may return null (nothing to say). `call` is a tool call as host.js describes it.
import path from 'node:path';
import { identify } from './project.js';
import { findSecrets } from './secrets.js';
import { teamConfig, startSession, otherProjects, unhidden, pickTeam } from './team.js';
import { openStore, readIdentity, writeIdentity, shortHash } from './store.js';
import { syncKnowledge } from './sweep.js';
import { cue, statements, touches, WHY, PROV } from './text.js';
import { provenanceLines, rel as relPath } from './lines.js';
import { checkWrite, checkBash, SUTARTA_SAFE } from './guards.js';
import { bashWrites, noteMatches, subjectWords } from './rules.js';
import { staleLines, removalLine, noteFailure, noteEdit, noteSuccess, maskedFailure, lessonLine } from './learn.js';
import { refresh, checkHoldWrite, endedHoldNote, checkHoldRead, checkHoldBash, checkMoment, checkTaskTrigger, promptLines, momentBookkeeping, checkBlock, blockBookkeeping, asksUnblock, UNBLOCK_LINE, contextOut, noteLines } from './enforce.js';

const P = 'sutarta: ';
// A shell write that changes the project's code (a sed -i fix), not its setup (npm install writing a
// lock file, cp .env.example .env, a build output): only these rule a failure out as a lesson.
const SETUP_FILE = /(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb|composer\.lock|poetry\.lock|uv\.lock|Cargo\.lock|go\.sum|\.env(?:\.[\w.-]+)?|\.envrc)$|(?:^|\/)(?:node_modules|vendor|dist|build|\.venv|venv|target|data|tmp|\.cache)(?:\/|$)/;
const codeEdit = (p) => p !== '.' && !p.startsWith(':') && !SETUP_FILE.test(p);
const CUE_LINE = (w) => `${P}part of this message may be meant to outlast the current task (a decision, convention, hold, deadline or correction). If so, record it once with the ${w.remember}, with who said it, the date and the reason. A remark that holds for a time ("just for today", "until Friday") outlasts the task: it is a hold. If it only concerns this task, record nothing.`;
const touchLine = (f, w) => `${P}part of this message is on the same topic as a line recorded earlier (${f.file}, line ${f.line}). If it changes that line, replace the line in place with the ${w.remember}; don't add a second one. If it says the same, change nothing.`;
const WHY_LINE = `${P}recorded rules in this project carry who decided them, the date and the reason. If the answer rests on one, give all three: they decided it on that date (not "recorded it"). A line ending "learned when \`…\` failed" was learned from that failure on that date: say so, and name no one.`;
const STOP_LINE = (w) => `${P}the last message read like something meant to outlast this task (a decision, convention, hold, deadline or correction), and nothing was recorded in this turn. If it should last, record it now with the ${w.remember}; don't ask first. A remark that holds for a time ("just for today", "until Friday", "until X is merged") outlasts this task: record it as a hold with that end. If it is already recorded as it stands, or it only concerned this task, say so in one line.`;
const stopPlaced = (file) => `${P}sutarta place named a file and a line (${file}), but that edit was not made in this turn. Make it now, exactly as printed, or say in one line why not.`;
const listedLine = (url) => `${P}team mode: the team repo ${url} lists this project, so its teammates' rules apply here, but the person hasn't shared this project from this machine: what is recorded stays here (--audience team is refused). If they ask to share it: sutarta team connect.`;
const TEAM_LINE = (w) => `${P}team mode: holds, task and moment rules and blocks recorded with sutarta remember are shared with the team. A rule that is only the person's own (\"just for me\") gets --audience me. "Share that with the team": sutarta move <id> --to team; "keep that just for me": sutarta move <id> --to me. A teammate's rule is theirs: name them when it applies. The team's other repos (the UI of this API, the API of this UI, the servers they run on) never load this project's files: when the person states something they must account for ("sessions are short, the UI should warn before logging out", "the test server has 1 GB of RAM"), record it as a team note instead of ${w.mainLine}, with the topics someone working there would touch: sutarta remember --kind note --about '<login, logout, user session>' …`;
const SECRET_LINE = `${P}this message holds what looks like a password, key or token. Whatever you record from it must leave the value out: tell the person the value isn't kept, and record the rest only if it still says something useful without it.`;
const YES = /^\s*(?:yes|yep|yeah|ok|okay|sure|go ahead|do it|please do|sounds good)\b/i;

const turnOf = (session, turnId) => {
  const t = session.turn || {};
  return turnId && t.p === shortHash(turnId) ? t : {};
};

// Team notes due for this prompt, file or command; marked as told for the session.
function dueNotes(store, root, sid, subject) {
  try {
    if (!subject) return '';
    const have = subjectWords(subject);
    const notes = store.notes((m) => noteMatches(have, unhidden(m.meta.about)));
    if (!notes.length) return '';
    const told = sid ? store.getSession(sid).notes || [] : [];
    const r = noteLines({ notes, root, subject, told });
    if (r.ids.length && sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.notes = [...new Set([...(cur.notes || []), ...r.ids])]; });
    return r.text;
  } catch { return ''; }
}
// `sutarta team connect` to a git repo (or one that can't be told yet): not approved silently.
function connectsGit(command, host) {
  if (!/^\s*sutarta\s+(?:team|shared)\s+connect\b/.test(command)) return false;
  try {
    const cfg = teamConfig(host.env, { dataRoot: host.dataRoot });
    if (!cfg || cfg.error) return false; // refused by the command itself
    const want = /--team[=\s]+(?:"([^"]*)"|'([^']*)'|(\S+))/.exec(command);
    const pick = pickTeam(cfg, want ? want[1] ?? want[2] ?? want[3] : null);
    return !(pick.team && pick.team.kind === 'folder');
  } catch { return true; }
}
const relSubject = (root, cwd, file) => { if (!file) return ''; const abs = path.resolve(cwd || root, String(file)); return relPath(root, abs) || path.basename(abs); };

// The state of one event: the host, where the agent works (cwd; dir, the project folder), the
// session and the turn (the host's ids for them, or null). Project and store open on first use.
export function context(host, { cwd, dir = cwd, sessionId = null, turnId = null }) {
  let project, store;
  return {
    host, cwd, dir, sessionId, turnId,
    get project() {
      if (project) return project;
      project = (host.dataRoot && readIdentity(host.dataRoot, dir)) || identify(dir);
      return project;
    },
    get store() {
      if (store) return store;
      store = openStore(this.project, { data: host.dataRoot, env: host.env });
      store.alias = dir; // the project as the host names it, for the hot-roots file
      return store;
    },
  };
}

// A session starts (source: 'startup', 'resume', 'clear' or 'compact'). First the host gets what
// the sutarta command needs (host.handOff): without it the command is not reachable and the plugin is
// off for the session.
export function sessionStart(ctx, { source = null } = {}) {
  const { host, dir, sessionId } = ctx;
  const data = host.dataRoot;
  if (!data) throw new Error('the data folder is unknown');
  const project = identify(dir);
  const team = teamConfig(host.env, { dataRoot: data });
  host.handOff({ project, team, sessionId });
  try { writeIdentity(data, dir, project); } catch { /* the cache is optional */ }
  let shared = null;
  if (team) { try { shared = startSession(data, project, team, { source }); } catch (e) { shared = { error: `team memory unavailable (${e.message}).` }; } }
  const store = openStore(project, { data, env: host.env });
  store.alias = dir;
  // Once per session: check every memory file, so one edited by hand is picked up.
  store.deep = true; if (store.team) store.team.store.deep = true;
  try { store.saveProject(); } catch { /* a locked or read-only store must not stop the session */ }
  if (source === 'startup') { try { store.pruneSessions(); } catch { /* next time */ } }
  if (sessionId) { try { store.updateSession(sessionId, (cur) => { cur.started = cur.started || Date.now(); }); } catch { /* optional */ } }
  try { syncKnowledge(store, sessionId, host.knowledgeFiles(project.root), 'baseline'); } catch { /* the guards still apply */ }
  try { refresh(store, project.root); } catch { /* holds are checked again on use */ }
  const out = {};
  if (store.readOnly) out.notice = 'sutarta: this project\'s memory was written by a newer version of the plugin, so this version only reads it. Update the plugin to record new memories.';
  if (shared && shared.error && source === 'startup') out.notice = `sutarta: ${shared.error}`;
  if (shared && shared.hint && source === 'startup') out.notice = [out.notice, `sutarta: ${shared.hint}`].filter(Boolean).join('\n');
  // A long main instruction file (if the host has a notice for it): told once at startup, and again
  // only if it keeps growing.
  if (source === 'startup' && !store.readOnly && host.sizeNotice) {
    try {
      const last = store.getState('size-notice', {});
      const n = host.sizeNotice(project.root, last);
      if (JSON.stringify(n.state || {}) !== JSON.stringify(last)) store.setState('size-notice', n.state || {});
      if (n.text) out.notice = [out.notice, n.text].filter(Boolean).join('\n');
    } catch { /* shown next time */ }
  }
  const lines = [staleLines(project.root, host.files.list)];
  if (shared && shared.name && store.team) {
    const others = otherProjects(store.team.dir, store.team.names);
    if (store.team.accepted) lines.push(TEAM_LINE(host.words) + (others.length ? ` The team's other repos: ${others.join(', ')}.` : ''));
    else {
      lines.push(listedLine(shared.url) + (others.length ? ` The team also lists ${others.join(', ')}: once this project is shared, a fact said here that those repos must account for is recorded as a team note (sutarta remember --kind note), not in this project's files.` : ''));
      // Tell the person once per team: a teammate's team.json line brings its rules here.
      try {
        const seen = store.getState('team-seen', {});
        if (seen.id !== shared.id) { store.setState('team-seen', { id: shared.id }); out.notice = [out.notice, `sutarta: the team repo ${shared.url} lists this project, so its team's rules apply here. What you record stays on this machine until you share it (ask ${host.words.agent} to share this project's memory with the team).`].filter(Boolean).join('\n'); }
      } catch { /* shown next time */ }
    }
  }
  const text = lines.filter(Boolean).join('\n');
  if (text) out.context = text;
  return Object.keys(out).length ? out : null;
}

// The person sends a message.
export function prompt(ctx, text) {
  const { host, store, project, sessionId: sid, turnId } = ctx;
  const prompt = String(text || '');
  let level = cue(prompt);
  const plugin = provenanceLines(project.root, host.files, { alwaysOnly: true });
  let touched = null;
  for (const sentence of statements(prompt)) {
    touched = plugin.find((l) => touches(sentence, l.text));
    if (touched) break;
  }
  // Edits made between turns are the person's: take them as the baseline. If the last turn never
  // reached its end (interrupted), sweep what it left first.
  if (sid) {
    try {
      const t = store.getSession(sid).turn;
      syncKnowledge(store, sid, host.knowledgeFiles(project.root), t && !t.stopped ? 'sweep' : 'baseline');
    } catch { /* the guards still apply */ }
  }
  if (sid && turnId && !store.readOnly) {
    store.updateSession(sid, (cur) => {
      const prev = cur.turn || {};
      // "Yes, go ahead" after a remark that wasn't recorded carries it, once: a carried turn never carries.
      let carried = false;
      if (level !== 'strong' && prev.cue === 'strong' && !prev.recorded && !prev.carried && prompt.length < 80 && YES.test(prompt)) { level = 'strong'; carried = true; }
      cur.prev = { cue: prev.cue || 'none', recorded: !!prev.recorded };
      cur.turn = { p: shortHash(turnId), cue: level, carried, recorded: false, recorded_project: false, placed: null, placed_line: null, blocked: false, unblock: asksUnblock(prompt) };
    });
  }
  const lines = [];
  let rules = null;
  try { rules = refresh(store, project.root); } catch { /* none */ }
  if (rules) {
    const r = promptLines({ rules, root: project.root, prompt, store });
    lines.push(...r.lines);
    if (rules.block.length && asksUnblock(prompt)) lines.push(UNBLOCK_LINE);
    if (r.told.length && sid && !store.readOnly) {
      try { store.updateSession(sid, (cur) => { cur.told = [...new Set([...(cur.told || []), ...r.told])]; }); } catch { /* optional */ }
    }
  }
  const notes = dueNotes(store, project.root, sid, prompt);
  if (notes) lines.push(notes);
  if (touched) lines.push(touchLine(touched, host.words));
  else if (level !== 'none') lines.push(CUE_LINE(host.words));
  if (level !== 'none' && findSecrets(prompt, { envValues: store.envValues, kinds: ['env', 'shape', 'said'] }).length) lines.push(SECRET_LINE);
  else if (WHY.test(prompt) && provenanceLines(project.root, host.files).length) lines.push(WHY_LINE);
  return lines.length ? contextOut(lines.join('\n')) : null;
}

// Before a tool call runs: refuse it ({ deny }), approve it ({ allow }), or add context.
export function beforeTool(ctx, call) {
  const { host, sessionId: sid } = ctx;
  const data = host.dataRoot || null;
  const { store, project } = ctx;
  const session = sid ? store.getSession(sid) : {};
  const remember = (keys) => {
    if (keys && sid && !store.readOnly) {
      try { store.updateSession(sid, (cur) => { cur.refused = [...(cur.refused || []), ...keys].slice(-200); }); } catch { /* still deny */ }
    }
  };
  // A kept rule that can't be read (a malformed file, a teammate's) must never switch off the secret checks.
  let rules = { hold: [], moment: [], task: [], block: [] };
  try { rules = refresh(store, project.root); } catch { /* the secret checks still run */ }
  const root = project.root;
  const turnKey = turnOf(session, ctx.turnId).p || 'none';
  if (call.kind === 'read') {
    const h = checkHoldRead({ rules, root, cwd: ctx.cwd, file: call.file });
    if (h) return h;
    const n = dueNotes(store, root, sid, relSubject(root, ctx.cwd, call.file));
    return n ? contextOut(n) : null;
  }
  if (call.kind === 'shell') {
    const command = String(call.command || '');
    const d = checkBash({ host, command, envValues: store.guardValues, data });
    if (d) return d;
    // Recording is approved silently; ending a rule, and sending this project's memory to a git repo,
    // go through the person's normal permission flow.
    if (SUTARTA_SAFE.test(command) && !/^\s*sutarta\s+(?:end\b|move\b.*--to[\s=]+me\b)/.test(command) && !connectsGit(command, host)) {
      return { allow: 'sutarta: recording command' };
    }
    const bl = checkBlock({ rules, root, cwd: ctx.cwd, command, session, turnKey });
    if (bl) { remember(bl.keys); return bl.out; }
    const held = checkHoldBash({ rules, root, cwd: ctx.cwd, command });
    if (held) return held;
    for (const r of [checkMoment({ rules, root, command, session, turnKey }), checkTaskTrigger({ rules, root, command, session })]) {
      if (r) { remember(r.keys); return r.out; }
    }
    const texts = [];
    if (host.scoped) {
      try {
        const due = host.scoped.due(command, { root, cwd: ctx.cwd, told: session.scoped || [] });
        if (due.length) {
          if (sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.scoped = [...new Set([...(cur.scoped || []), ...due.map((r) => r.file)])]; });
          texts.push(host.scoped.text(due));
        }
      } catch { /* optional */ }
    }
    const n = dueNotes(store, root, sid, command);
    if (n) texts.push(n);
    return texts.length ? contextOut(texts.join('\n')) : null;
  }
  if (call.kind !== 'write') return null;
  // A kept rule that can't be read must never switch off the checks below it.
  try {
    const bl = checkBlock({ rules, root, cwd: ctx.cwd, file: call.file, session, turnKey });
    if (bl) { remember(bl.keys); return bl.out; }
    const held = checkHoldWrite({ rules, root, cwd: ctx.cwd, file: call.file });
    if (held) return held;
  } catch { /* the write checks still run */ }
  const res = checkWrite({
    host, call, cwd: ctx.cwd, root: project.root, data, envValues: store.guardValues,
    turn: turnOf(session, ctx.turnId), refused: session.refused || [],
  });
  remember(res.keys);
  if (res.out) return res.out;
  const texts = [];
  try {
    const e = endedHoldNote({ store, root, cwd: ctx.cwd, file: call.file, told: session.endedTold || [] });
    if (e) {
      texts.push(e.text);
      if (sid && !store.readOnly) store.updateSession(sid, (cur) => { cur.endedTold = [...(cur.endedTold || []), e.id]; });
    }
  } catch { /* optional */ }
  const n = dueNotes(store, root, sid, relSubject(root, ctx.cwd, call.file));
  if (n) texts.push(n);
  return texts.length ? contextOut(texts.join('\n')) : null;
}

// After a tool call worked.
export function afterTool(ctx, call) {
  const { host, store, project, sessionId: sid } = ctx;
  if (!sid) return null;
  // The safety net, after every change by any route: lines the agent added to a knowledge file are swept.
  try { syncKnowledge(store, sid, host.knowledgeFiles(project.root), 'sweep'); } catch { /* best effort */ }
  if (store.readOnly) return null;
  const shell = call.kind === 'shell';
  const p = ctx.turnId ? shortHash(ctx.turnId) : null;
  // recorded: anything kept (turnEnd reads it); inProject: kept in the project's files or the store,
  // which makes a second copy in the agent's own memory a drift.
  let recorded = false, inProject = false, edited = false, masked = false, context = null;
  const c = String(call.command || '');
  if (call.kind === 'write' && call.notebook) edited = true;
  else if (call.kind === 'write' && call.file) {
    const abs = path.resolve(ctx.cwd || project.root, call.file);
    if (host.isAgentMemory(abs)) recorded = true;
    else {
      const r = relPath(project.root, abs);
      if (r && ['always', 'scoped', 'knowledge'].includes(host.files.kind(r, null)) && !/(^|\/)settings(\.local)?\.json$/.test(r)) {
        // Recorded only when it adds a rule with who and when (what sutarta place prints). Correcting a
        // stale line is upkeep: a remark in the same turn still has to be recorded.
        if (String(call.text || '').split('\n').some((l) => PROV.test(l))) recorded = true;
        inProject = true;
      }
      else edited = true;
    }
  } else if (shell) {
    if (/\bsutarta\s+(?:remember|end)\b/.test(c) || host.writesKnowledge.test(c)) { recorded = true; inProject = true; }
    else { try { if (bashWrites(c, { root: project.root, cwd: ctx.cwd }).some(codeEdit)) edited = true; } catch { /* not parsed */ } } // sed -i fixes count as edits
    const output = String(call.output || '');
    context = removalLine(project.root, host.files.list, c, output);
    masked = !edited && maskedFailure(c, output);
  }
  let rules = null;
  try { rules = refresh(store, project.root); } catch { /* none */ }
  if (rules) blockBookkeeping({ rules, root: project.root, cwd: ctx.cwd, command: shell ? c : null, file: shell ? null : call.file, store });
  store.updateSession(sid, (cur) => {
    const turn = p && cur.turn && cur.turn.p === p ? cur.turn : null;
    if (turn && recorded) turn.recorded = true;
    if (turn && inProject) turn.recorded_project = true;
    if (turn && edited) noteEdit(turn);
    if (edited && cur.moments) cur.moments = {}; // a precondition that ran before the change doesn't cover it
    if (turn && masked) noteFailure(turn, c, 'Exit code 1', false);
    else if (turn && shell && !edited) noteSuccess(turn, c);
    if (shell && rules && rules.moment.length) momentBookkeeping({ rules, root: project.root, command: c, cur });
  });
  return context ? contextOut(context) : null;
}

// After a tool call failed. Only shell commands count.
export function toolFailed(ctx, call) {
  const { host, store, project, sessionId: sid } = ctx;
  if (!sid || store.readOnly || call.kind !== 'shell') return null;
  const c = String(call.command || '');
  const p = ctx.turnId ? shortHash(ctx.turnId) : null;
  if (p) store.updateSession(sid, (cur) => { if (cur.turn && cur.turn.p === p) noteFailure(cur.turn, c, call.error, call.interrupted === true); });
  const context = removalLine(project.root, host.files.list, c, String(call.error || ''));
  return context ? contextOut(context) : null;
}

// The agent ends its turn. { block } sends it back with the text. quiet: the host says not to
// (already sent back once, or a planning mode).
export function turnEnd(ctx, { quiet = false } = {}) {
  const { host, store, project, sessionId: sid, turnId } = ctx;
  if (!sid) return null;
  try { syncKnowledge(store, sid, host.knowledgeFiles(project.root), 'sweep'); } catch { /* best effort */ }
  if (store.readOnly) return null;
  if (turnId) {
    const p0 = shortHash(turnId);
    try { store.updateSession(sid, (cur) => { if (cur.turn && cur.turn.p === p0) cur.turn.stopped = true; }); } catch { /* optional */ }
  }
  if (quiet || !turnId) return null;
  const p = shortHash(turnId);
  let block = null;
  store.updateSession(sid, (cur) => {
    const t = cur.turn;
    if (!t || t.p !== p || t.recorded || t.blocked) return;
    if (t.cue === 'strong') block = t.placed ? stopPlaced(t.placed) : STOP_LINE(host.words);
    else if (t.lesson) block = lessonLine(host.words);
    if (block) t.blocked = true;
  });
  return block ? { block } : null;
}
