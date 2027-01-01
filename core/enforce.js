// @ts-check
// Acting on the rules the plugin keeps (holds, moment rules, task rules) during a session. Each one
// reaches the agent only when it applies: a hold when a held path is about to change (or is read), a
// moment rule when its command is about to run, a task rule when its command is about to run.
import path from 'node:path';
import { attribution } from './render.js';
import { whoami } from './project.js';
import { shortHash } from './store.js';
import { over, branchGone, dayOver, endsInGit, holdFor, writesIn, triggerIndex, heredocs, chainedBefore, runsBlocked, runsScript, hitsPath, leaves, canonical, noteMatches, subjectWords, noteTopics, taskWords } from './rules.js';
import { rel as relPath } from './lines.js';
import { globPrefix } from './glob.js';
import { commands } from './shell.js';
import { partsBlocked, namesPackage, scriptBlocked, runsInside } from './route.js';
import { plainlyElsewhere } from './elsewhere.js';
import { chainOf, realish } from './repos.js';
import { unhidden } from './team.js';
import { cameUp } from './unused.js';
import { inTerminal } from './approval.js';

/** @import { Memory, Meta, Rules, SessionState } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */
/** @import { Part } from './route.js' */
/** What a moment in a session gives back (session.js); null: nothing to say. ask: the host asks the person, and on their yes runs `command` instead (unasked: the refusal, where the CLI doesn't ask about such a call). @typedef {{ deny?: string, allow?: string, ask?: string, unasked?: string, command?: string, context?: string, notice?: string }} Result */
/** A refusal, and the refuse-once keys to keep. @typedef {{ out: Result, keys?: string[] }} Refused */
/** Where a check looks: one repo's rules, and the folder the call runs in. repo: its name, when it isn't the session's. others: other checkouts of it that a shell command reaches. inner: the parts of the command that run in a repo inside it. @typedef {{ rules: Rules, root: string, cwd?: string, repo?: string|null, inner?: Part[], others?: import('./rules.js').Checkouts, host?: Host, helper?: boolean }} Where */

const P = 'sutarta: ';
const KEPT = ['hold', 'moment', 'task', 'block'];

// Active kept rules, with those whose end has come ended on the way, whatever their kind (by the plugin, with why).
// Notes come up by themselves (dueNotes), so of them only the ones with an end are looked at here.
/** @param {Store} store @param {string} root @param {Date} [now] @returns {Rules} */
export function refresh(store, root, now = new Date()) {
  /** @type {Rules} */
  const out = { hold: [], moment: [], task: [], block: [] };
  /** @type {import('./rules.js').BranchCache} */
  let cache = {};
  let before = '{}';
  try { cache = store.getState('branches', cache); before = JSON.stringify(cache); } catch { /* none */ }
  /** @type {Set<string>} */
  const waits = new Set(); // for a branch
  for (const m of store.list({ kind: [...KEPT, 'note'], pre: ({ meta }) => meta.kind !== 'note' || !!(meta.last_day || endsInGit(meta)) })) {
    const done = over(m, { root, home: store.team?.name, now, cache });
    if (done) {
      if (store.readOnly) continue;
      try {
        const mine = store.endActive(m.meta.id, { by: 'sutarta', why: done });
        // What stopped the agent is over because of a merge or a tag, which it can make itself: the person hears so (endedNotice).
        if (mine && (m.meta.kind === 'hold' || m.meta.kind === 'block') && !dayOver(m.meta, now)) store.updateState('ended-in-git', (cur) => ({ ...cur, [m.meta.id]: `the ${m.meta.audience === 'team' ? 'shared ' : ''}${m.meta.kind} ${said(m, root, { asked: true }).replace(/^shared rule /, '')} is over: ${done}.` }), /** @type {Record<string, string>} */ ({}));
      } catch { /* next time */ }
      continue;
    }
    if (m.meta.branch) waits.add(m.meta.id);
    const { kind } = m.meta;
    if (kind === 'hold' || kind === 'moment' || kind === 'task' || kind === 'block') out[kind].push(m);
  }
  if (!store.readOnly) {
    // hot: file reads go through Node (a hold to check, or a team note a read can bring up).
    // A note can come up on any read; a hold only on reads under its paths.
    try {
      // A note comes up on a read whose path holds every word of one of its topics: the runner looks for
      // the first word of each (words are stems, and a stem is the start of the word it comes from).
      // A note that names files, or a topic with no word to look for: every read.
      const metas = store.noteMetas();
      const words = metas.flatMap((m) => noteTopics(unhidden(m.about)).map((t) => taskWords(t)[0] || ''));
      const every = metas.some((m) => (m.files || []).length) || words.some((w) => !/^[a-z0-9]{2,}$/.test(w));
      store.setHot(out.hold.length > 0 || metas.length > 0, { prefixes: every ? null : out.hold.flatMap((h) => (h.meta.paths || []).map(globPrefix)), words: every ? [] : [...new Set(words)] });
    } catch { /* optional */ }
    const live = Object.fromEntries(Object.entries(cache).filter(([id]) => waits.has(id)));
    if (JSON.stringify(live) !== before) { try { store.setState('branches', live); } catch { /* next time */ } }
  }
  return out;
}

/** Rules that wait for a branch that is gone without a merge: the person is asked what ends them now, once for each. @param {Store} store @param {string} root */
export function goneLine(store, root) {
  if (store.readOnly) return '';
  const at = { root, home: store.team?.name, cache: store.getState('branches', /** @type {import('./rules.js').BranchCache} */ ({})) }, asked = store.getState('gone-asked', /** @type {string[]} */ ([]));
  const gone = store.list({ kind: [...KEPT, 'note'], pre: ({ meta }) => !!meta.branch && !asked.includes(meta.id) }).filter((m) => branchGone(m, at) && !over(m, at)).slice(0, 3);
  if (!gone.length) return '';
  store.setState('gone-asked', [...asked, ...gone.map((m) => m.meta.id)].slice(-200));
  return `${P}these rules end when a branch is merged, but the branch is gone from git here and no merge of it is seen, so they stay:\n${gone.map((m) => `- ${m.meta.kind} ${m.meta.id}, waiting for ${m.meta.branch}: ${said(m, root, { asked: true })}`).join('\n')}\nAsk the person, once, whether each is over (it may have been squash-merged, which git can't always show once the branch is gone; then: sutarta end <id> --why '<their words>') or what ends it now (then record it again with --replaces <id> and that end). Until they answer it holds.`;
}
/** The holds and blocks that a merge or a tag ended, for the person, once. @param {Store} store */
export function endedNotice(store) {
  if (store.readOnly) return '';
  const none = /** @type {Record<string, string>} */ ({});
  if (!Object.keys(store.getState('ended-in-git', none)).length) return ''; // most hooks: no lock taken
  /** @type {string[]} */
  let ended = [];
  store.updateState('ended-in-git', (cur) => { ended = Object.values(cur); return {}; }, none); // in one step: hooks run in parallel
  return ended.map((t) => P + t).join('\n');
}

// A rule as it is brought up. asked: only listed, on a question about the rules: that is no use of it.
/** @param {Memory} m @param {string} root @param {{ asked?: boolean }} [opts] */
function said(m, root, { asked = false } = {}) {
  if (!asked) cameUp.add(m.meta.id);
  const me = whoami(root);
  const why = m.meta.why ? `: ${m.meta.why}` : '';
  return `${m.meta.audience === 'team' ? 'shared rule ' : ''}"${m.body.split('\n')[0]}" — ${attribution(m.meta, { me })}${why}`;
}

// repo: the repo the path is in, when it isn't the session's (its rules apply there).
/** @param {string|null|undefined} repo */
const inRepo = (repo) => (repo ? ` (in ${repo})` : '');
// What the agent does when the person asks for just what the hold stops. Where they can't be asked, they get the whole
// command that ends it; a helper agent, which can't ask anyone, reports to the agent that started it.
/** @param {Memory} m @param {string} root @param {string|null} repo @param {Host|undefined} host @param {boolean} helper */
function overYet({ meta: { id } }, root, repo, host, helper) {
  if (helper) return "If your task asks for this very change, don't just leave it out: say so in your report to the agent that started you, with this hold.";
  const ask = "If their message asks for this very change, don't just leave it out: ask whether the hold is over";
  if (!host || host.asks) return `${ask}. Once they say so, run: sutarta end ${id} --why '<what they said>'.`;
  return `${ask}, and give them this command, whole, which ends it, for their own terminal ${repo ? `in the folder ${root}` : 'in this folder'}:\n${inTerminal(host, ['end', String(id)])} --why '<what ended it>'`;
}
/** @param {Memory} m @param {string} root @param {string} where @param {{ repo?: string|null, host?: Host, helper?: boolean }} [at] */
const holdNote = (m, root, where, { repo = null, host, helper = false } = {}) => `${P}${where}${inRepo(repo)} is on hold: ${said(m, root)}. It ends when: ${m.meta.until}. Leave it unchanged and tell ${helper ? 'the agent that started you' : 'the person'} why. ${overYet(m, root, repo, host, helper)}`;

// Results in core's own terms (see host.js); the adapter turns them into what its host reads.
/** @param {string} reason @returns {Result} */
export function denyOut(reason) { return { deny: reason }; }
/** @param {string} text @returns {Result} */
export function contextOut(text) { return { context: text }; }

// --- before a tool call -----------------------------------------------------------------------------

/** @param {Where & { file?: string }} input */
export function checkHoldWrite({ rules, root, cwd, file, repo = null, host, helper }) {
  if (!rules.hold.length || !file) return null;
  const r = relPath(root, path.resolve(cwd || root, file));
  const h = holdFor(rules.hold, r, root);
  return h && r ? denyOut(holdNote(h, root, r, { repo, host, helper })) : null;
}

// A write under a hold that ended in the last week: said once per session, so the agent can tell the
// person the hold is over and why instead of going ahead without a word.
const ENDED_DAYS = 7;
/** @param {{ store: Store|null, root: string, cwd?: string, file?: string, told?: string[], now?: Date }} input */
export function endedHoldNote({ store, root, cwd, file, told = [], now = new Date() }) {
  if (!store || !file) return null;
  const r = relPath(root, path.resolve(cwd || root, file));
  if (!r) return null;
  /** @type {Memory[]} */
  let ended = [];
  try { ended = store.list({ status: 'ended', kind: ['hold'] }); } catch { return null; }
  const recent = ended.filter((m) => m.meta.ended_at && now.getTime() - new Date(m.meta.ended_at).getTime() < ENDED_DAYS * 864e5 && !told.includes(m.meta.id));
  const h = holdFor(recent, r, root);
  if (!h) return null;
  return { id: h.meta.id, text: `${P}${r} was on hold: ${said(h, root)}. That hold ended on ${String(h.meta.ended_at).slice(0, 10)} (${h.meta.ended_why || 'lifted'}), so this change can go ahead. Tell the person in one line that the hold is over and why.` };
}

const NOTES_SHOWN = 3;

// Team notes whose topic this prompt, file or command touches, each once per session. They go to
// the agent, to shape the work, not to the person.
// also(m): another reason a note is due (a file it names with --files was touched).
/** @param {{ notes: Memory[], root: string, subject: Set<string>|string, told?: string[], also?: ((m: Memory) => boolean)|null }} input */
export function noteLines({ notes, root, subject, told = [], also = null }) {
  // The newest first, at most NOTES_SHOWN: after years a busy topic has many, and the context stays small.
  const have = subject instanceof Set ? subject : subjectWords(subject);
  const due = (notes || []).filter((m) => !told.includes(m.meta.id) && (noteMatches(have, m.meta.about) || (also && also(m))))
    .sort((a, b) => String(b.meta.recorded_at || b.meta.id).localeCompare(String(a.meta.recorded_at || a.meta.id)));
  if (!due.length) return { text: '', ids: [] };
  const me = whoami(root);
  const shown = due.slice(0, NOTES_SHOWN);
  for (const m of shown) cameUp.add(m.meta.id);
  const names = new Set(shown.map((m) => m.meta.repo).filter(Boolean));
  const more = due.length - shown.length;
  const lines = shown.map((m) => `- ${m.meta.repo ? `from ${m.meta.repo}: ` : ''}"${m.body.split('\n')[0]}" — ${attribution(m.meta, { me })}${m.meta.why ? `: ${m.meta.why}` : ''}`);
  return {
    ids: due.map((m) => m.meta.id),
    text: `${P}the shared space keeps ${shown.length > 1 ? 'these notes' : 'this note'} about what you are working on${names.size ? ' (recorded in a related repo)' : ''}:\n${lines.join('\n')}${more ? `\n(${more} older note(s) on the same topic: sutarta list --kind note)` : ''}\nMake what you change here fit ${shown.length > 1 ? 'them' : 'it'} too, and tell the person in one line what you did for ${shown.length > 1 ? 'them' : 'it'}, or why nothing. Don't record ${shown.length > 1 ? 'them' : 'it'} again.`,
  };
}

/** @param {Where & { file?: string }} input */
export function checkHoldRead({ rules, root, cwd, file, repo = null, host, helper }) {
  if (!rules.hold.length || !file) return null;
  const r = relPath(root, path.resolve(cwd || root, file));
  const h = holdFor(rules.hold, r, root);
  return h && r ? contextOut(holdNote(h, root, r, { repo, host, helper })) : null;
}

/** @param {Where & { command: string }} input */
export function checkHoldBash({ rules, root, cwd, command, others, repo = null, host, helper }) {
  if (!rules.hold.length) return null;
  for (const { p, at } of writesIn(command, { root, cwd }, others)) {
    for (const h of rules.hold) {
      const g = hitsPath(p, h.meta.paths, at);
      if (g) return denyOut(holdNote(h, root, p.startsWith(':') || p === '.' ? `${g} (this command would change it)` : p, { repo, host, helper }));
    }
  }
  return null;
}

// A moment rule's two commands: the one it comes before, and the one that must run first.
/** @param {Memory} m */
const momentOf = (m) => ({ before: m.meta.before, run: typeof m.meta.run === 'string' ? m.meta.run : undefined });
// A block's commands.
/** @param {Memory} b */
export const runsOf = (b) => (Array.isArray(b.meta.run) ? b.meta.run.filter((r) => typeof r === 'string') : []);

// An edit before it in the same command didn't happen either, and an agent that goes on after the refusal misses that.
const noneRan = (/** @type {string} */ command, /** @type {string|undefined} */ trigger) => (trigger && triggerIndex(command, trigger) > 0 ? ' Nothing in this command ran, an edit in it neither.' : '');

/** A rule for what a command is about to do, not met yet. run: what has to run first; for: the task it is about. @typedef {{ m: Memory, root: string, repo?: string|null, trigger: string, command: string, key: string, run?: string }} Due */

// All of them are named in one refusal: one at a time, each would stop the command anew.
/** @param {Due[]} all @returns {Refused|null} */
export function refuseDue(all) {
  const due = all.filter((d, i) => all.findIndex((x) => x.key === d.key) === i);
  if (!due.length) return null;
  const rule = (/** @type {Due} */ d) => `${d.repo || 'this project'} has a rule for ${d.run ? `this moment, before \`${d.trigger}\`` : d.m.meta.task}: ${said(d.m, d.root)}.`;
  const none = due.map((d) => noneRan(d.command, d.trigger)).find(Boolean) || '', runs = [...new Set(due.flatMap((d) => d.run || []))], keys = due.map((d) => d.key);
  const first = (/** @type {string} */ what) => `Run ${what} first and fix what ${runs.length > 1 ? 'they report' : 'it reports'}, then run this again (or chain them: \`${runs.join(' && ')} && …\`).`;
  if (due.length === 1) return { out: denyOut(`${P}${rule(due[0])}${none} ${runs.length ? first(`\`${runs[0]}\``) : 'If this command follows it, run it again; otherwise change it first.'}`), keys };
  return { out: denyOut(`${P}${due.length} rules are about this command:\n${due.map((d) => `- ${rule(d)}${d.run ? ` First: \`${d.run}\`.` : ' Change the command if it doesn\'t follow it.'}`).join('\n')}\n${none.trim()}${none ? ' ' : ''}${runs.length ? first(runs.map((r) => `\`${r}\``).join(', then ')) : 'If it follows them, run it again.'}`), keys };
}

// A moment rule: its command is about to run without the precondition. Denied (at most twice per
// prompt, so a precondition that can't run doesn't trap the agent), unless it ran earlier in the
// session since the last time, or runs first in the same command line.
/** @param {Where & { command: string, session: SessionState, turnKey: string }} input @returns {Due[]} */
export function momentsDue({ rules, root, command, session, turnKey, repo = null }) {
  /** @type {Due[]} */
  const out = [];
  for (const m of rules.moment) {
    const { before, run } = momentOf(m);
    if (!before || !run || triggerIndex(command, before) < 0) continue;
    if (chainedBefore(command, run, before, root)) continue;
    const ran = (session.moments || {})[m.meta.id];
    if (ran === true || (Array.isArray(ran) && leaves(run, root).every((x) => ran.includes(x)))) continue;
    const key = `m:${turnKey}:${m.meta.id}`;
    const n = (session.refused || []).filter((k) => k === key).length;
    if (n >= 2) continue;
    out.push({ m, root, repo, trigger: before, command, key, run });
  }
  return out;
}

// `git tag -l`, `git tag --contains x`, a bare `git tag`: listing, not doing the task.
const READ_FLAGS = new Set(['-l', '--list', '-d', '--delete', '-v', '--verify', '--contains', '--no-contains', '--points-at', '--merged', '--no-merged', '-n', '--help', '-h', '--dry-run']);
/** @param {string[]} argv @param {string} trigger */
function readOnlyForm(argv, trigger) {
  const rest = canonical(argv).slice(canonical(commands(trigger)[0]?.argv || []).length);
  return !rest.length || rest.some((x) => READ_FLAGS.has(x));
}

// A task rule with trigger commands (e.g. `git tag`): the first trigger in a session that wasn't told
// about the rule is held back once, with the rule.
/** @param {Where & { command: string, session: SessionState }} input @returns {Due[]} */
export function tasksDue({ rules, root, command, session, repo = null }) {
  /** @type {Due[]} */
  const out = [];
  for (const t of rules.task) {
    const triggers = String(t.meta.trigger || '').split(',').map((s) => s.trim()).filter(Boolean);
    const hit = triggers.find((tr) => { const i = triggerIndex(command, tr); return i >= 0 && !readOnlyForm(commands(heredocs(command).text)[i]?.argv || [], tr); });
    if (!hit) continue;
    const key = `task:${t.meta.id}`;
    if ((session.refused || []).includes(key)) continue;
    out.push({ m: t, root, repo, trigger: hit, command, key });
  }
  return out;
}

// A block: a rule that was broken before. Active: every command or write it covers is stopped,
// with nothing said about it in advance. Watched (an unwritten rule, broken once): the first attempt
// in a turn is held back as a reminder; running it anyway is the second breach, and it blocks.
const EVERYTHING = /^(?:\.\/?|\*+(?:\/\*+)*)$/;
/** Does the command, or a part of it, run one of these? @param {string} command @param {Part[]|undefined} parts @param {string[]} runs @param {string} root @param {string} [cwd] */
const runHit = (command, parts, runs, root, cwd = root) => (runs.length ? scriptBlocked(parts || [{ dir: cwd, text: command }], runs, root)
  || runsBlocked(command, parts ? runs.filter((x) => !namesPackage(x, root) || runsScript(x, root)) : runs, root)
  || partsBlocked(parts || [], runs.filter((x) => !runsScript(x, root)), root) : null);
/** @param {Part[]} parts */
const lineOf = (parts) => parts.map((p) => p.text).join(' && ');
// A block's commands, in the repo it is kept in and in the repos inside it. A submodule's folder under --paths is a repo
// of its own: a command is matched there as if the block were kept in it. When --paths are such folders and nothing else,
// `git clean` in another submodule is not what the block is about, on a line that plainly runs there (elsewhere.js).
/** @param {{ runs: string[], paths: string[], root: string, cwd?: string, command: string, parts?: Part[], inner?: Part[], typed?: { cwd: string, command: string } }} input @returns {string|null} */
function runsHit({ runs, paths, root, cwd, command, parts, inner = [], typed }) {
  if (!runs.length) return null;
  /** @type {Map<string, Part[]>} */
  const repos = new Map();
  for (const p of inner) { const r = chainOf(realish(p.dir))[0]; if (r) repos.set(r, [...(repos.get(r) || []), p]); }
  for (const [r, ps] of repos) {
    const there = runsInside(runs, paths, root, r), hit = runHit(lineOf(ps), ps, there, r);
    if (hit) return hit;
  }
  const hit = runHit(command, parts, runs, root, cwd);
  if (!hit || !inner.length || parts?.length) return hit;
  return plainlyElsewhere({ line: typed?.command ?? command, cwd: typed?.cwd ?? cwd ?? root, root, runs, paths }) ? null : hit;
}
/** @param {Where & { command?: string|null, parts?: Part[], file?: string|null }} input @returns {{ b: Memory, what: string }|null} */
function blockHit({ rules, root, cwd, command, parts, inner, others, file }) {
  if (command && /^\s*sutarta\b/.test(command)) return null; // the plugin's own command: never blockable
  for (const b of rules.block) {
    const runs = runsOf(b);
    const paths = (b.meta.paths || []).filter((g) => typeof g === 'string' && !EVERYTHING.test(g.trim()));
    if (command) {
      const r = runsHit({ runs, paths: (b.meta.paths || []).filter((g) => typeof g === 'string'), root, cwd, command, parts, inner, typed: others });
      if (r) return { b, what: `\`${r}\`` };
      for (const { p, at } of paths.length ? writesIn(command, { root, cwd }, others) : []) { const g = hitsPath(p, paths, at); if (g) return { b, what: p.startsWith(':') || p === '.' ? `this command (it would change ${g})` : p }; }
    }
    if (file) {
      const r = relPath(root, path.resolve(cwd || root, file));
      if (r && hitsPath(r, paths, root)) return { b, what: r };
    }
  }
  return null;
}

/** The block that would stop this command here, or null. @param {Memory[]} blocks @param {string} root @param {string} command */
export const stoppedBy = (blocks, root, command) => blocks.find((b) => blockHit({ rules: { hold: [], task: [], moment: [], block: [b] }, root, cwd: root, command })) || null;

// asks: can the CLI put a question to the person? If not, they end a block in their own terminal.
/** @param {Memory} b @param {string} root @param {string} what @param {string|null|undefined} repo @param {boolean} asks */
const blockedText = (b, root, what, repo, asks) => `${P}stopped before it ran: ${what} breaks ${b.meta.start === 'strict' ? 'a rule of' : 'a rule that was broken before in'} ${repo || 'this project'}: ${said(b, root)}. Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, ${asks ? `by saying so in their own message (then: sutarta end ${b.meta.id} --why '<their words>')` : `in their own terminal. If they want that, run sutarta end ${b.meta.id} --why '<their words>' here: it is refused, and prints the whole command to give them`}${b.meta.audience === 'team' ? '; that lifts it for everyone who shares it' : ''}.${b.meta.until ? ` It ends when: ${b.meta.until}.` : ''}`;
/** @param {Memory} b @param {string} root @param {string} what @param {string|null|undefined} repo */
const watchText = (b, root, what, repo) => `${P}held back: ${what} would break a rule recorded for ${repo || 'this project'}: ${said(b, root)}. Tell the person. If they have changed the rule, record that (sutarta end ${b.meta.id}); running it anyway counts as breaking it again, and from then on it is blocked.`;

/** @param {Where & { command?: string|null, parts?: Part[], file?: string|null, session: SessionState, turnKey: string, asks?: boolean }} input @returns {Refused|null} */
export function checkBlock({ rules, root, cwd, command, parts, inner, others, file, session, turnKey, repo = null, asks = true }) {
  if (!rules.block.length) return null;
  const hit = blockHit({ rules, root, cwd, command, parts, inner, others, file });
  if (!hit) return null;
  if (hit.b.meta.state === 'active') return { out: denyOut(blockedText(hit.b, root, hit.what, repo, asks)) };
  const key = `b:${turnKey}:${hit.b.meta.id}`;
  if ((session.refused || []).includes(key)) return null;
  return { out: denyOut(watchText(hit.b, root, hit.what, repo)), keys: [key] };
}

// After a command or write went through: a watched block it broke becomes active.
/** @param {Where & { command?: string|null, parts?: Part[], file?: string|null, store: Store }} input */
export function blockBookkeeping({ rules, root, cwd, command, parts, inner, others, file, store }) {
  if (!rules.block.length || store.readOnly) return;
  const hit = blockHit({ rules, root, cwd, command, parts, inner, others, file });
  if (!hit || hit.b.meta.state === 'active') return;
  try { store.update(hit.b.meta.id, (m) => ({ state: 'active', breaches: (m.breaches || 1) + 1, active_since: new Date().toISOString(), ...(store.hostName ? { breach_host: store.hostName } : {}) })); } catch { /* next time */ }
}

// --- a prompt -------------------------------------------------------------------------------------

const LIST_Q = /\b(?:on hold|hold(?:ing)? (?:off|back)|held(?: back)?|blocked|(?:what|which|any)(?:thing)? (?:rules?|conventions?|decisions?)\b(?! for\b| on\b)|what (?:did|have) (?:i|we) (?:agree|decide|ask)|what(?:'s| is| are) (?:remembered|recorded|kept))/i;

/** Asked what is on hold or what the rules are: the answer, or null. @param {{ rules: Rules, root: string, prompt: string, store?: Store|null, now?: Date, repo?: string|null }} input */
export function rulesAnswer({ rules, root, prompt, store = null, now = new Date(), repo = null }) {
  // Said here, with what ended lately, rather than leave the agent to look (it searches the docs and
  // misses what the plugin keeps).
  if (!LIST_Q.test(prompt) || /\b(?:code )?block in\b/i.test(prompt)) return null;
  const kept = [...rules.hold, ...rules.block, ...rules.task, ...rules.moment];
  /** @type {Memory[]} */
  const recent = [];
  if (store) {
    try {
      for (const m of store.list({ status: 'ended', kind: ['hold', 'block', 'task', 'moment'] })) {
        if (m.meta.ended_at && now.getTime() - new Date(m.meta.ended_at).getTime() < 14 * 864e5) recent.push(m);
      }
    } catch { /* none */ }
  }
  if (!kept.length && !recent.length) return null;
  const what = (/** @type {Memory} */ m) => m.meta.kind === 'hold' ? `until ${String(m.meta.until).replace(/^\s*(?:until|till)\s+/i, '')}` : m.meta.kind === 'task' ? `for ${m.meta.task}${m.meta.until ? `, ${m.meta.until}` : ''}` : m.meta.kind === 'moment' ? `before \`${m.meta.before}\`${m.meta.until ? `, ${m.meta.until}` : ''}` : `blocked${m.meta.until ? `, ${m.meta.until}` : ''}`;
  const rows = [
    ...kept.slice(0, 12).map((m) => `- in force (${m.meta.kind}, ${what(m)}): ${said(m, root, { asked: true })}`),
    ...recent.slice(-5).map((m) => `- ended ${String(m.meta.ended_at).slice(0, 10)} (${m.meta.ended_why || 'lifted'}): "${m.body.split('\n')[0]}"`),
  ];
  return `${P}what ${repo || 'this project'} keeps outside its instruction files (holds, blocks, task and moment rules):\n${rows.join('\n')}\nAnswer from this together with the instruction files; say plainly which are in force and which have ended.`;
}

// --- after a tool call -----------------------------------------------------------------------------

// After a shell command succeeded: a precondition that ran counts until its moment's command runs.
/** @param {{ rules: Rules, root: string, command: string, cur: SessionState }} input */
export function momentBookkeeping({ rules, root, command, cur }) {
  for (const m of rules.moment) {
    const { before, run } = momentOf(m);
    if (!before || !run) continue;
    const ran = cur.moments || (cur.moments = {});
    const ranBefore = triggerIndex(command, before) >= 0;
    if (ranBefore) { delete ran[m.meta.id]; cameUp.add(m.meta.id); continue; }
    const want = leaves(run, root);
    const now = new Set(leaves(command, root));
    const was = ran[m.meta.id];
    const had = Array.isArray(was) ? was : [];
    const got = want.filter((x) => now.has(x) || had.includes(x));
    if (got.length) ran[m.meta.id] = got;
  }
}

export { shortHash };
