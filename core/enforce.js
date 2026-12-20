// @ts-check
// Acting on the rules the plugin keeps (holds, moment rules, task rules) during a session. Each one
// reaches the agent only when it applies: a hold when a held path is about to change (or is read), a
// moment rule when its command is about to run, a task rule when the person asks for that task.
import path from 'node:path';
import { attribution } from './render.js';
import { whoami } from './project.js';
import { shortHash, keyOf, rekey, namesOf, listed, shownMeta } from './store.js';
import { conditionMet, endHere, commitTouches, pushTouches, changeTouches, holdFor, bashWrites, triggerIndex, triggerCommands, chainedBefore, taskMatches, runsBlocked, hitsPath, leaves, canonical, noteMatches, subjectWords, noteTopics, taskWords } from './rules.js';
import { rel as relPath } from './lines.js';
import { globPrefix } from './glob.js';
import { commands } from './shell.js';
import { partsBlocked, namesPackage } from './route.js';
import { unhidden } from './team.js';
import { cameUp } from './unused.js';

/** @import { Memory, Meta, Rules, SessionState } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Part } from './route.js' */
/** What a moment in a session gives back (session.js); null: nothing to say. @typedef {{ deny?: string, allow?: string, ask?: string, token?: string, context?: string, notice?: string, block?: string }} Result */
/** A refusal, and the refuse-once keys to keep. @typedef {{ out: Result, keys?: string[] }} Refused */
/** Where a check looks: one repo's rules, and the folder the call runs in. repo: its name, when it isn't the session's. @typedef {{ rules: Rules, root: string, cwd?: string, repo?: string|null }} Where */

const P = 'sutarta: ';
const KEPT = ['hold', 'moment', 'task', 'block'];

// Active kept rules, with the holds whose condition is met ended on the way (by the plugin, with why).
/** @param {Store} store @param {string} root @param {Date} [now] @returns {Rules} */
export function refresh(store, root, now = new Date()) {
  /** @type {Rules} */
  const out = { hold: [], moment: [], task: [], block: [] };
  /** @type {import('./rules.js').BranchCache} */
  let cache = {};
  let before = '{}';
  try { cache = store.getState('branches', cache); before = JSON.stringify(cache); } catch { /* none */ }
  const kept = store.list({ kind: KEPT });
  rekey(cache, kept);
  for (const m of kept) {
    if (m.meta.kind === 'hold' || (m.meta.until && (m.meta.kind === 'task' || m.meta.kind === 'moment'))) {
      const done = conditionMet(endHere(m, store), { root, now, cache, key: keyOf(m) });
      if (done) {
        // The file that was listed is the one ended, and only if, read again, it is still done.
        const file = store.again(m);
        if (!store.readOnly && file && conditionMet(endHere(file, store), { root, now, cache, key: keyOf(file) })) { try { store.endMemory(file, { by: 'sutarta', why: done }); } catch { /* next time */ } }
        continue;
      }
    }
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
    const live = Object.fromEntries(Object.entries(cache).filter(([key]) => out.hold.some((h) => keyOf(h) === key)));
    if (JSON.stringify(live) !== before) { try { store.setState('branches', live); } catch { /* next time */ } }
  }
  return out;
}

// A rule as it is brought up. asked: only listed, on a question about the rules: that is no use of it.
/** @param {Memory} m @param {string} root @param {{ asked?: boolean }} [opts] */
function said(m, root, { asked = false } = {}) {
  if (!asked) cameUp.add(keyOf(m));
  const me = whoami(root);
  const why = shownMeta(m).why ? `: ${shownMeta(m).why}` : '';
  return `${m.meta.audience === 'team' ? 'shared rule ' : ''}"${m.body.split('\n')[0]}" — ${attribution(shownMeta(m), { me })}${why}`;
}

// repo: the repo the path is in, when it isn't the session's (its rules apply there).
/** @param {string|null|undefined} repo */
const inRepo = (repo) => (repo ? ` (in ${repo})` : '');
// A path under a rule's globs, as printed: the globs' cleaned form where they hold a secret.
/** @param {Memory} m @param {string} where */
const under = (m, where) => {
  if (!m.printed) return where;
  const paths = shownMeta(m).paths || [];
  return JSON.stringify(paths) === JSON.stringify(m.meta.paths || []) ? where : paths.join(', ');
};

/** @param {Memory} m @param {string} root @param {string} where @param {string|null} [repo] */
const holdNote = (m, root, where, repo = null) => `${P}${where}${inRepo(repo)} is on hold: ${said(m, root)}. It ends when: ${shownMeta(m).until}. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end ${m.meta.id} --why '<what they said>'.`;

// Results in core's own terms (see host.js); the adapter turns them into what its host reads.
/** @param {string} reason @returns {Result} */
export function denyOut(reason) { return { deny: reason }; }
/** @param {string} text @returns {Result} */
export function contextOut(text) { return { context: text }; }

// --- before a tool call -----------------------------------------------------------------------------

/** @param {Where & { file?: string }} input */
export function checkHoldWrite({ rules, root, cwd, file, repo = null }) {
  if (!rules.hold.length || !file) return null;
  const r = relPath(root, path.resolve(cwd || root, file));
  const h = holdFor(rules.hold, r);
  return h && r ? denyOut(holdNote(h, root, under(h, r), repo)) : null;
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
  const recent = ended.filter((m) => m.meta.ended_at && now.getTime() - new Date(m.meta.ended_at).getTime() < ENDED_DAYS * 864e5 && !listed(told, m));
  const h = holdFor(recent, r);
  if (!h) return null;
  return { id: keyOf(h), text: `${P}${under(h, r)} was on hold: ${said(h, root)}. That hold ended on ${String(h.meta.ended_at).slice(0, 10)} (${shownMeta(h).ended_why || 'lifted'}), so this change can go ahead. Tell the person in one line that the hold is over and why.` };
}

const NOTES_SHOWN = 3;
const TASKS_SHOWN = 4;

// Team notes whose topic this prompt, file or command touches, each once per session. They go to
// the agent, to shape the work, not to the person.
// also(m): another reason a note is due (a file it names with --files was touched).
/** @param {{ notes: Memory[], root: string, subject: Set<string>|string, told?: string[], also?: ((m: Memory) => boolean)|null }} input */
export function noteLines({ notes, root, subject, told = [], also = null }) {
  // The newest first, at most NOTES_SHOWN: after years a busy topic has many, and the context stays small.
  const have = subject instanceof Set ? subject : subjectWords(subject);
  const due = (notes || []).filter((m) => !listed(told, m) && (noteMatches(have, m.meta.about) || (also && also(m))))
    .sort((a, b) => String(b.meta.recorded_at || b.meta.id).localeCompare(String(a.meta.recorded_at || a.meta.id)));
  if (!due.length) return { text: '', ids: [] };
  const me = whoami(root);
  const shown = due.slice(0, NOTES_SHOWN);
  for (const m of shown) cameUp.add(keyOf(m));
  const names = new Set(shown.map((m) => m.meta.repo).filter(Boolean));
  const more = due.length - shown.length;
  const lines = shown.map((m) => `- ${m.meta.repo ? `from ${shownMeta(m).repo}: ` : ''}"${m.body.split('\n')[0]}" — ${attribution(shownMeta(m), { me })}${m.meta.why ? `: ${shownMeta(m).why}` : ''}`);
  return {
    ids: due.map(keyOf),
    text: `${P}the shared space keeps ${shown.length > 1 ? 'these notes' : 'this note'} about what you are working on${names.size ? ' (recorded in a related repo)' : ''}:\n${lines.join('\n')}${more ? `\n(${more} older note(s) on the same topic: sutarta list --kind note)` : ''}\nIt is a fact about the system this code is part of. Let it shape what you build here, without being asked (for example handle the case it describes), and tell the person in one line how it did. Don't record it again.`,
  };
}

/** @param {Where & { file?: string }} input */
export function checkHoldRead({ rules, root, cwd, file, repo = null }) {
  if (!rules.hold.length || !file) return null;
  const r = relPath(root, path.resolve(cwd || root, file));
  const h = holdFor(rules.hold, r);
  return h && r ? contextOut(holdNote(h, root, under(h, r), repo)) : null;
}

/** @param {Where & { command: string }} input */
export function checkHoldBash({ rules, root, cwd, command, repo = null }) {
  if (!rules.hold.length) return null;
  for (const p of bashWrites(command, { root, cwd })) {
    for (const h of rules.hold) {
      const g = hitsPath(p, h.meta.paths, root);
      if (g) return denyOut(holdNote(h, root, under(h, p.startsWith(':') || p === '.' ? `${g} (this command would change it)` : p), repo));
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

// What a moment rule's precondition has run of, this session.
/** @param {NonNullable<SessionState['moments']>} moments @param {Memory} m */
const ranOf = (moments, m) => namesOf(m).map((n) => moments[n]).find((x) => x !== undefined);
const equal = (/** @type {string} */ kept, /** @type {string} */ live) => kept === live;

// A moment rule: its command is about to run without the precondition. Denied (at most twice per
// prompt, so a precondition that can't run doesn't trap the agent), unless it ran earlier in the
// session since the last time, or runs first in the same command line.
/** @param {Where & { command: string, session: SessionState, turnKey: string, same?: (kept: string, live: string) => boolean }} input @returns {Refused|null} */
export function checkMoment({ rules, root, cwd, command, session, turnKey, repo = null, same = equal }) {
  for (const m of rules.moment) {
    const { before, run } = momentOf(m);
    if (!before || !run || triggerIndex(command, before) < 0) continue;
    const touches = /^\s*git\s+push\b/.test(before) ? pushTouches : commitTouches;
    if (!touches(m.meta, { command, root, cwd })) continue; // its condition is false for this change
    if (chainedBefore(command, run, before, root)) continue;
    const ran = ranOf(session.moments || {}, m);
    if (ran === true || (Array.isArray(ran) && leaves(run, root).every((x) => ran.some((k) => same(k, x))))) continue;
    const key = `m:${turnKey}:${keyOf(m)}`;
    const keys = namesOf(m).map((x) => `m:${turnKey}:${x}`);
    const n = (session.refused || []).filter((k) => keys.includes(k)).length;
    if (n >= 2) continue;
    return {
      out: denyOut(`${P}${repo || 'this project'} has a rule for this moment, before \`${shownMeta(m).before}\`: ${said(m, root)}. Run \`${shownMeta(m).run}\` first and fix what it reports, then run this again (or chain them: \`${shownMeta(m).run} && …\`).`),
      keys: [key],
    };
  }
  return null;
}

// `git tag -l`, `git tag --contains x`, `git tag --sort=-v:refname`: listing, not doing the task. Only
// the commands that list have such forms (`git push -v` and `-d` push): with one of these flags, or
// naming nothing. The trigger as it is written is never read-only: a listing written that way ('bare')
// is held back like the rest, but doesn't use up the reminder for the command that does the task.
const LISTS = /^(?:git (?:tag|branch)|npm version)\b/;
const READ_FLAGS = new Set(['-l', '--list', '-d', '--delete', '-v', '--verify', '--contains', '--no-contains', '--points-at', '--merged', '--no-merged', '-n', '--help', '-h', '--dry-run']);
const VALUED = new Set(['--sort', '--format', '--color', '--column', '--abbrev']);
/** @param {string[]} argv @param {string} trigger @returns {'read'|'bare'|'does'} */
function formOf(argv, trigger) {
  const base = canonical(commands(trigger)[0]?.argv || []);
  const rest = canonical(argv).slice(base.length);
  if (!LISTS.test(base.join(' '))) return rest.some((x) => /^(?:--help|-h|--dry-run)$/.test(x)) ? 'read' : 'does';
  if (!rest.length) return 'bare';
  const named = rest.some((x, i) => !x.startsWith('-') && !VALUED.has(rest[i - 1]));
  return rest.some((x) => READ_FLAGS.has(x)) || !named ? 'read' : 'does';
}

// A task rule with trigger commands (e.g. `git tag`): the first trigger in a session is held back
// once, with the rule, also when a prompt mentioned it earlier (that was before the work, maybe long
// before).
/** @param {Where & { command: string, session: SessionState }} input @returns {Refused|null} */
export function checkTaskTrigger({ rules, root, cwd, command, session, repo = null }) {
  for (const t of rules.task) {
    const triggers = String(t.meta.trigger || '').split(',').map((s) => s.trim()).filter(Boolean);
    const forms = triggers.flatMap((tr) => triggerCommands(command, tr).map((argv) => formOf(argv, tr)));
    const does = forms.includes('does');
    if (!does && !forms.includes('bare')) continue;
    // Its condition is false for this change, and for what a push on the line sends.
    if (!changeTouches(t.meta, { root, command, cwd }) && !(triggers.some((tr) => /^git\s+push\b/.test(tr) && triggerIndex(command, tr) >= 0) && pushTouches(t.meta, { command, root, cwd }))) continue;
    const key = `${does ? 'task' : 'listing'}:${keyOf(t)}`;
    if (listed(session.refused || [], t, 'task:') || (!does && listed(session.refused || [], t, 'listing:'))) continue;
    return { out: denyOut(`${P}${repo || 'this project'} has a rule for ${shownMeta(t).task}: ${said(t, root)}. If this command follows it, run it again; otherwise change it first.`), keys: [key] };
  }
  return null;
}

// A block: a rule that was broken before. Active: every command or write it covers is stopped,
// with nothing said about it in advance. Watched (an unwritten rule, broken once): the first attempt
// in a turn is held back as a reminder; running it anyway is the second breach, and it blocks.
const EVERYTHING = /^(?:\.\/?|\*+(?:\/\*+)*)$/;
/** @param {Where & { command?: string|null, parts?: Part[], file?: string|null }} input @returns {{ b: Memory, what: string }|null} */
function blockHit({ rules, root, cwd, command, parts, file }) {
  if (command && rules.block.length) {
    const cs = commands(command);
    if (cs.length === 1 && cs[0].argv[0] === 'sutarta' && !cs[0].redirects.length) return null;
  }
  for (const b of rules.block) {
    const runs = runsOf(b);
    const paths = (b.meta.paths || []).filter((g) => typeof g === 'string' && !EVERYTHING.test(g.trim()));
    if (command) {
      const r = runs.length ? runsBlocked(command, parts ? runs.filter((x) => !namesPackage(x, root)) : runs, root) || partsBlocked(parts || [], runs, root) : null;
      if (r) return { b, what: `\`${r}\`` };
      for (const p of bashWrites(command, { root, cwd })) { const g = hitsPath(p, paths, root); if (g) return { b, what: p.startsWith(':') || p === '.' ? `this command (it would change ${g})` : p }; }
    }
    if (file) {
      const r = relPath(root, path.resolve(cwd || root, file));
      if (r && hitsPath(r, paths, root)) return { b, what: r };
    }
  }
  return null;
}

/** @param {Memory} b @param {string} root @param {string} what @param {string|null|undefined} repo */
const blockedText = (b, root, what, repo) => `${P}stopped before it ran: ${what} breaks ${b.meta.start === 'strict' ? 'a rule of' : 'a rule that was broken before in'} ${repo || 'this project'}: ${said(b, root)}. Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end ${b.meta.id} --why '<their words>')${b.meta.audience === 'team' ? '; that lifts it for everyone who shares it' : ''}.`;
/** @param {Memory} b @param {string} root @param {string} what @param {string|null|undefined} repo */
const watchText = (b, root, what, repo) => `${P}held back: ${what} would break a rule recorded for ${repo || 'this project'}: ${said(b, root)}. Tell the person. If they have changed the rule, record that (sutarta end ${b.meta.id}); running it anyway counts as breaking it again, and from then on it is blocked.`;

/** @param {Where & { command?: string|null, parts?: Part[], file?: string|null, session: SessionState, turnKey: string }} input @returns {Refused|null} */
export function checkBlock({ rules, root, cwd, command, parts, file, session, turnKey, repo = null }) {
  if (!rules.block.length) return null;
  const hit = blockHit({ rules, root, cwd, command, parts, file });
  if (!hit) return null;
  if (hit.b.meta.state === 'active') return { out: denyOut(blockedText(hit.b, root, hit.what, repo)) };
  const key = `b:${turnKey}:${keyOf(hit.b)}`;
  if (listed(session.refused || [], hit.b, `b:${turnKey}:`)) return null;
  return { out: denyOut(watchText(hit.b, root, hit.what, repo)), keys: [key] };
}

// After a command or write went through: a watched block it broke becomes active.
/** @param {Where & { command?: string|null, parts?: Part[], file?: string|null, store: Store }} input */
export function blockBookkeeping({ rules, root, cwd, command, parts, file, store }) {
  if (!rules.block.length || store.readOnly) return;
  const hit = blockHit({ rules, root, cwd, command, parts, file });
  if (!hit || hit.b.meta.state === 'active') return;
  try { store.updateMemory(hit.b, (m) => ({ state: 'active', breaches: (m.breaches || 1) + 1, active_since: new Date().toISOString(), ...(store.hostName ? { breach_host: store.hostName } : {}) })); } catch { /* next time */ }
}

// --- a prompt -------------------------------------------------------------------------------------

// The words of a held path someone would use for it: the last one or two named segments, skipping
// generic folder names (src, components, ui); a file by its whole name or its name without extension.
const GENERIC = new Set(['src', 'lib', 'app', 'apps', 'ui', 'web', 'server', 'client', 'api', 'components', 'component', 'pages', 'views', 'utils', 'util', 'common', 'shared', 'core', 'test', 'tests', 'spec', 'docs', 'doc', 'public', 'assets', 'styles', 'packages', 'internal', 'pkg', 'cmd', 'resources', 'config', 'scripts', 'stores', 'models', 'services']);
/** @param {string} glob */
function holdWords(glob) {
  const segs = glob.split('/').filter((x) => x && !/[*?[{]/.test(x)).slice(-2);
  /** @type {string[]} */
  const out = [];
  for (const seg of segs) {
    const low = seg.toLowerCase();
    if (low.includes('.')) { out.push(low); const base = low.replace(/\.[^.]+$/, ''); if (base.length >= 6 && !GENERIC.has(base) && base !== 'package' && base !== 'index') out.push(base); }
    else if (!GENERIC.has(low) && low.length >= 3) {
      out.push(low.replace(/[^a-z0-9]/g, ''));
      // app-footer, user_settings: the distinctive part is the word people say ("the footer").
      for (const part of low.split(/[-_]+/)) if (part !== low && part.length >= 5 && !GENERIC.has(part)) out.push(part);
    }
  }
  return out;
}

const LIST_Q = /\b(?:on hold|hold(?:ing)? (?:off|back)|held(?: back)?|blocked|(?:what|which|any)(?:thing)? (?:rules?|conventions?|decisions?)\b(?! for\b| on\b)|what (?:did|have) (?:i|we) (?:agree|decide|ask)|what(?:'s| is| are) (?:remembered|recorded|kept))/i;

// What a rule given --files is limited to, said wherever the rule is carried without being checked.
/** @param {Partial<Meta>} meta */
export const onlyWhen = (meta) => (meta.files?.length ? `, only when the change touches ${meta.files.join(', ')}` : '');

// repo: the name of the repo these rules are for, when it isn't the session's (a submodule, a linked checkout).
/** @param {{ rules: Rules, root: string, prompt: string, store?: Store|null, now?: Date, repo?: string|null }} input */
export function promptLines({ rules, root, prompt, store = null, now = new Date(), repo = null }) {
  /** @type {string[]} */
  const lines = [];
  /** @type {string[]} */
  const told = [];
  const here = repo || 'this project';
  for (const t of rules.task) {
    if (told.length >= TASKS_SHOWN) break;
    if (taskMatches(prompt, t.meta.task, t.meta.also) && changeTouches(t.meta, { root })) {
      lines.push(`${P}${here} has a rule for ${shownMeta(t).task}: ${said(t, root)}. Follow it in this task${repo ? ` when it touches ${repo}` : ''}.`);
      told.push(keyOf(t));
    }
  }
  const flat = String(prompt).toLowerCase().replace(/[^a-z0-9.]+/g, '');
  const words = new Set(String(prompt).toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean));
  for (const h of rules.hold) {
    if ((h.meta.paths || []).some((g) => holdWords(g).some((w) => (w.includes('.') ? words.has(w) || flat.includes(w) : words.has(w) || flat.includes(w) && w.length >= 8)))) {
      lines.push(holdNote(h, root, (shownMeta(h).paths || []).join(', '), repo));
    }
  }
  // Asked what is on hold or what the rules are: say it here, with what ended lately, rather than
  // leave the agent to look (it searches the docs and misses what the plugin keeps).
  if (LIST_Q.test(prompt) && !/\b(?:code )?block in\b/i.test(prompt)) {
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
    if (kept.length || recent.length) {
      const what = (/** @type {Memory} */ m) => m.meta.kind === 'hold' ? `until ${String(shownMeta(m).until).replace(/^\s*(?:until|till)\s+/i, '')}` : m.meta.kind === 'task' ? `for ${shownMeta(m).task}${onlyWhen(shownMeta(m))}${m.meta.until ? `, ${m.meta.until}` : ''}` : m.meta.kind === 'moment' ? `before \`${shownMeta(m).before}\`${onlyWhen(shownMeta(m))}${m.meta.until ? `, ${m.meta.until}` : ''}` : 'blocked';
      const rows = [
        ...kept.slice(0, 12).map((m) => `- in force (${m.meta.kind}, ${what(m)}): ${said(m, root, { asked: true })}`),
        ...recent.slice(-5).map((m) => `- ended ${String(m.meta.ended_at).slice(0, 10)} (${m.meta.ended_why || 'lifted'}): "${m.body.split('\n')[0]}"`),
      ];
      lines.push(`${P}what ${here} keeps outside its instruction files (holds, blocks, task and moment rules):\n${rows.join('\n')}\nAnswer from this together with the instruction files; say plainly which are in force and which have ended.`);
    }
  }
  return { lines, told };
}

// --- after a tool call -----------------------------------------------------------------------------

// After a shell command succeeded: a precondition that ran counts until its moment's command runs.
/** @param {{ rules: Rules, root: string, command: string, cur: SessionState, same?: (kept: string, live: string) => boolean }} input */
export function momentBookkeeping({ rules, root, command, cur, same = equal }) {
  for (const m of rules.moment) {
    const { before, run } = momentOf(m);
    if (!before || !run) continue;
    const ran = cur.moments || (cur.moments = {});
    const ranBefore = triggerIndex(command, before) >= 0;
    if (ranBefore) { for (const n of namesOf(m)) delete ran[n]; cameUp.add(keyOf(m)); continue; }
    const want = leaves(run, root);
    const now = new Set(leaves(command, root, true));
    const was = ranOf(ran, m);
    const had = Array.isArray(was) ? was : [];
    const got = want.filter((x) => now.has(x) || had.some((k) => same(k, x)));
    if (got.length) ran[keyOf(m)] = got;
  }
}

export { shortHash };
