// @ts-check
// `sutarta place`: where a lasting rule goes and the exact line, computed by code so the agent never
// formats a date or picks a file by guesswork. It writes nothing; the agent makes the edit, so the
// person sees it. Which file is the host's (host.files): its main file, or a folder-rule file.
import fs from 'node:fs';
import path from 'node:path';
import { localDate } from './render.js';
import { whoami } from './project.js';
import { sameTopic, topicScore, rulePart, PROV, tokens } from './text.js';
import { topFolders, folderOf, stripFrontmatterWithOffset, readSafe } from './lines.js';
import { validDay } from './rules.js';
import { commands } from './shell.js';
import { unsaidWords, unsaidRefusal } from './heard.js';

/** @import { Host } from './host.js' */
/** @import { EnvEntry } from './types.js' */
/** @import { FileLine } from './lines.js' */
/** @import { ListFiles } from './learn.js' */
/** The command's options: a value, or true when it was given without one. @typedef {Record<string, string|boolean|undefined>} Options */

export class Refusal extends Error {
  /** @param {number} code @param {string} message */
  constructor(code, message) { super(message); this.code = code; }
}

// --- who and when -----------------------------------------------------------------------------------

const ME = /^(?:me|i|myself|user|the user|you|the person|me \(the user\))$/i;

/** @param {unknown} who @param {string} root */
export function resolveWho(who, root) {
  const names = String(who || '').split(/\s*(?:,|&|\band\b|\+)\s*/i).map((s) => s.trim()).filter(Boolean)
    .map((n) => (ME.test(n) ? whoami(root) : n));
  const uniq = [...new Set(names)];
  if (!uniq.length) return null;
  return uniq.length === 1 ? uniq[0] : uniq.slice(0, -1).join(', ') + ' and ' + uniq[uniq.length - 1];
}

/** @type {Record<string, number>} */
const NUMBERS = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// today | yesterday | N days ago | a weekday (the most recent one before today) | YYYY-MM-DD. Not the future.
/** @param {unknown} when @param {Date} [now] */
export function resolveWhen(when, now = new Date()) {
  const w = String(when || 'today').trim().toLowerCase().replace(/[.!]+$/, '');
  const back = (/** @type {number} */ n) => { const d = new Date(now); d.setDate(d.getDate() - n); return localDate(d); };
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return validDay(w) && w <= localDate(now) ? w : null;
  if (/^(?:today|now|just now|this morning|this afternoon|this evening|tonight|earlier|earlier today)$/.test(w)) return back(0);
  if (/^(?:yesterday|last night|yesterday (?:morning|afternoon|evening))$/.test(w)) return back(1);
  let m = w.match(/^(\d+|a|one|two|three|four|five|six) days? ago$/);
  if (m) { const n = NUMBERS[m[1]] ?? Number(m[1]); return back(n); }
  m = w.match(/^(?:last |on )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/);
  if (m) { const diff = (now.getDay() - WEEKDAYS.indexOf(m[1]) + 7) % 7 || 7; return back(diff); }
  return null;
}

// --- the line ---------------------------------------------------------------------------------------

// A lesson learned from a failure says so instead of naming a person: "— learned when `npm test`
// failed, 2026-12-07: …". Nobody decided it; a command failed.
/** @param {{ text: string, who: string|null, date: string, why?: string|null, failed?: string|null }} parts */
export function buildLine({ text, who, date, why, failed }) {
  const trimStop = (/** @type {string} */ x) => String(x).trim().replace(/(?<!\.)\.$/, ''); // one full stop, not an ellipsis
  const rule = trimStop(String(text).trim().replace(/^[-*]\s+/, ''));
  const reason = why && !/^(?:none|-|n\/a|no reason)$/i.test(String(why).trim()) ? trimStop(why) : '';
  const by = failed ? `learned when \`${failed}\` failed` : who;
  return `- ${rule} — ${by}, ${date}${reason ? `: ${reason}` : ''}`;
}

// The failed command as it goes in the line: no `cd …`, no VAR=value (a value may be a secret), no
// absolute path (a home or temp folder means nothing to the next person), short.
/** @param {string} raw */
export function failedCommand(raw) {
  const parts = commands(String(raw || '').replace(/`/g, ''))
    .filter((c) => !['cd', 'pushd', 'export', 'source', '.'].includes(path.basename(c.argv[0])))
    .map((c) => c.argv.map((a) => (/^(?:\/|~)/.test(a) ? path.basename(a) || a : a)).join(' '));
  let s = parts.join(' && ').replace(/\s+/g, ' ').trim();
  if (s.length > 55) s = s.slice(0, 55).replace(/\s+\S*$/, '') + ' …';
  return s || null;
}

// --- where it goes ----------------------------------------------------------------------------------


/** @param {string} root */
function folderList(root) { return topFolders(root).join(', ') || '(none)'; }

/** @param {string|boolean|undefined} where @param {string} root @param {string} text @param {string[]} [ownDirs] @returns {{ all: true, glob?: undefined, dir?: undefined } | { all: false, glob: string, dir: string }} */
export function resolveWhere(where, root, text, ownDirs = []) {
  if (typeof where !== 'string' || !where) {
    const dir = folderOf(root, text, ownDirs);
    throw new Refusal(2, dir
      ? `sutarta place: the text names the folder ${dir}/. Add --where ${dir} to load the rule only there, or --where all if it applies to the whole project.`
      : `sutarta place: add --where '<folder>' if the rule is about one folder, or --where all if it applies to the whole project. Top-level folders here: ${folderList(root)}.`);
  }
  const w = String(where).trim().replace(/^\.\//, '');
  if (/^(?:all|project|everywhere|\.|\/)$/i.test(w)) return { all: true };
  const given = w.replace(/\/\*\*.*$|\/\*.*$/, '').replace(/\/+$/, '');
  const base = onDisk(root, given);
  const isGlob = /[*?{]/.test(w); // app/[slug] is a folder's name
  let full = null;
  try { full = base ? fs.statSync(path.join(root, base)) : null; } catch { /* not there */ }
  if (!base || !full || (!full.isDirectory() && (isGlob || !full.isFile()))) {
    throw new Refusal(2, `sutarta place: --where '${w}' is not a folder in this project. Top-level folders here: ${folderList(root)}. Pass a folder (ui), a file, a glob (ui/**/*.js) or all.`);
  }
  if (full.isFile()) return { all: false, glob: base, dir: path.posix.dirname(base) === '.' ? base : path.posix.dirname(base) };
  return { all: false, glob: isGlob ? base + w.slice(given.length) : `${base}/**`, dir: base };
}

// The path as it is spelled on disk (UI → ui on a case-insensitive disk), or null if it isn't there:
// a scope glob is matched case-sensitively, so it must use the real name.
/** @param {string} root @param {string} rel */
function onDisk(root, rel) {
  /** @type {string[]} */
  const out = [];
  for (const seg of rel.split('/').filter((x) => x && x !== '.')) {
    let names;
    try { names = fs.readdirSync(path.join(root, ...out)); } catch { return null; }
    const name = names.find((n) => n === seg) || names.find((n) => n.toLowerCase() === seg.toLowerCase());
    if (!name) return null;
    out.push(name);
  }
  return out.join('/');
}

// --- finding a line to replace ----------------------------------------------------------------------

/** @param {string} root @param {string} file */
function ruleLines(root, file) {
  return stripFrontmatterWithOffset(readSafe(path.join(root, file))).lines
    .filter(({ line }) => line.trim() && !/^\s*#/.test(line) && !/^\s*```/.test(line) && !/^---\s*$/.test(line));
}

/** @param {string} s */
const backticked = (s) => [...String(s).matchAll(/`([^`]+)`/g)].map((m) => commands(m[1]).map((c) => c.argv.join(' ')).join(' && ')).filter(Boolean);

/** A recorded line on the same topic. plugin: the plugin wrote it. @typedef {FileLine & { rank: number, plugin: boolean, sameCommand: boolean }} Same */
/** @param {string} root @param {ListFiles} list @param {string} target @param {string} text @param {string} kind @returns {Same|null} */
export function findSameTopic(root, list, target, text, kind) {
  const files = [target, ...list(root).filter((f) => f !== target)];
  const cmds = kind === 'lesson' ? new Set(backticked(text)) : new Set();
  /** @type {Same|null} */
  let best = null;
  for (const file of files) {
    for (const { n, line } of ruleLines(root, file)) {
      const score = topicScore(line, text);
      const sameCommand = cmds.size > 0 && backticked(line).some((c) => cmds.has(c));
      // A much longer plugin line holding nearly all of the new rule's words ("commit messages … without
      // a scope (e.g. …)") may be its earlier version, or a broader rule the new one only adds to: a
      // hint, not an instruction to replace.
      const close = sameTopic(line, text);
      const maybe = !close && PROV.test(line) && score.shared >= 3 && score.ratio >= 0.8;
      if (!close && !sameCommand && !maybe) continue;
      const rank = score.shared + (sameCommand ? 10 : 0) + (file === target ? 0.5 : 0);
      if (!best || rank > best.rank) best = { file, line: n, text: line, rank, plugin: PROV.test(line) && !maybe, sameCommand };
    }
  }
  return best;
}

// Looser than findSameTopic, for a hint only: lines a person may have reworded or that may say the
// opposite ("we don't use axios for new requests anymore…" vs "No new axios calls in the UI…").
// A line counts when it shares two words with the rule that are rare in the instruction files
// (axios, fetch), or three words of which one is rare. Code finds candidates; the agent, who reads them, decides.
/** @param {string} root @param {ListFiles} list @param {string} text @param {{ file: string, line: number }|null} [skip] @param {number} [max] */
export function relatedLines(root, list, text, skip = null, max = 3) {
  const want = tokens(rulePart(text));
  /** @type {(FileLine & { t: Set<string> })[]} */
  const all = [];
  const seen = new Set();
  for (const file of list(root)) {
    let real = file;
    try { real = fs.realpathSync(path.join(root, file)); } catch { /* as listed */ }
    if (seen.has(real)) continue; // one file linked to another (an instruction file as a link to AGENTS.md): one file
    seen.add(real);
    for (const { n, line } of ruleLines(root, file)) all.push({ file, line: n, text: line, t: tokens(rulePart(line)) });
  }
  const df = new Map();
  for (const l of all) for (const w of l.t) if (want.has(w)) df.set(w, (df.get(w) || 0) + 1);
  const rare = (/** @type {string} */ w) => w.length >= 4 && (df.get(w) || 0) <= 2;
  const out = [];
  for (const l of all) {
    if (skip && l.file === skip.file && l.line === skip.line) continue;
    const shared = [...l.t].filter((w) => want.has(w));
    const r = shared.filter(rare).length;
    if (!(r >= 2 || (r >= 1 && shared.length >= 3))) continue;
    out.push({ ...l, rank: shared.length + r });
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, max);
}

// Where a new line goes: after the last bullet of the section that holds the most related line, or of
// a section about conventions (commands for a lesson), else at the end.
/** @param {string} root @param {string} file @param {string} text @param {string} kind */
export function insertionPoint(root, file, text, kind) {
  const all = readSafe(path.join(root, file)).split('\n');
  /** @typedef {{ heading: string|null, start: number, lastBullet: number|null }} Section */
  /** @type {Section[]} */
  const sections = [];
  /** @type {Section} */
  let cur = { heading: null, start: 0, lastBullet: null };
  all.forEach((line, i) => {
    if (/^#{1,6}\s/.test(line)) { sections.push(cur); cur = { heading: line.trim(), start: i, lastBullet: null }; return; }
    if (/^\s*[-*]\s/.test(line)) cur.lastBullet = i;
  });
  sections.push(cur);
  /** @type {Section|null} */
  let best = null;
  let bestShared = 0;
  for (const s of sections) {
    if (s.lastBullet == null) continue;
    for (let i = s.start; i <= s.lastBullet; i++) {
      const sh = topicScore(all[i], text).shared;
      if (sh > bestShared) { bestShared = sh; best = s; }
    }
  }
  if (!best || bestShared < 2) {
    const want = kind === 'lesson' ? /command|script|test|build|run/i : /convention|rule|guideline|decision|style/i;
    best = sections.find((s) => s.heading && want.test(s.heading) && s.lastBullet != null) || null;
  }
  if (!best || best.lastBullet == null) {
    let last = all.length;
    while (last > 0 && !all[last - 1].trim()) last--;
    return { after: last, heading: null };
  }
  return { after: best.lastBullet + 1, heading: best.heading };
}

// The length of a file, in lines.
/** @param {string} root @param {string} file */
function fileLines(root, file) {
  const text = readSafe(path.join(root, file));
  return { file, lines: text ? text.replace(/\n$/, '').split('\n').length : 0 };
}

export const HAND_LINE = 'Never add a `— name, date` ending to a line that has none: a person wrote it, and the ending would say they decided it today.';

// --- the whole command ------------------------------------------------------------------------------

// host: the host object (host.js); heard: () => the person's words this session (a Set), or null.
/** What place prints, and the edit it stands for; there: the rule is in that file already, and no edit is given.
 * @typedef {{ text: string, target: string, line: string, replaces?: Same|null, after?: Same, there?: boolean }} Placing */

// The files a rule for the whole project may stand in, each read as a whole.
/** @param {string} root @param {Host} host @param {boolean} together */
const wholeFiles = (root, host, together) => [host.files.main(root), ...(host.files.mains ? host.files.mains(root) : []), ...(together && host.files.unloaded ? host.files.unloaded(root).filter((f) => !f.paths.length).map((f) => f.file) : [])];
const sameText = (/** @type {string} */ s) => s.normalize('NFC').replace(/\s+/g, ' ').trim().replace(/(?<!\.)\.$/, '');
// The lines sutarta wrote in a file, as it wrote them: "- <rule> — <who>, <date>: <why>", each a bullet of its own and
// whole. Not what a code block or a comment shows, nor a line that goes on below (an exception, a list of its own).
/** @param {string} root @param {string} file */
function ownLines(root, file) {
  const lines = stripFrontmatterWithOffset(readSafe(path.join(root, file))).lines, out = [];
  let fence = '', comment = false;
  for (const [i, { n, line }] of lines.entries()) {
    const mark = comment ? null : /^\s*(?:[-*+]\s+)?(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) { if (mark && mark[1].startsWith(fence) && !mark[2].trim()) fence = ''; continue; }
    if (mark) { fence = mark[1]; continue; }
    const inside = comment;
    /** @type {number} */
    const end = comment ? line.indexOf('-->') : -3;
    if (inside && end < 0) continue;
    comment = line.slice(end + 3).replace(/<!--.*?-->/g, '').includes('<!--');
    const own = !inside && !comment && line.startsWith('- ') && PROV.exec(line);
    if (!own) continue;
    const next = lines[i + 1]?.line || '', below = lines.slice(i + 1).find((l) => l.line.trim())?.line || '';
    if (/^\s/.test(below) || (next.trim() && !/^(?:[-*+]\s|\d+[.)]\s|#|<!--|`{3}|~{3})/.test(next))) continue;
    out.push({ n, line, rule: rulePart(line), why: own[3] || '' });
  }
  return out;
}
// The line that says this rule already, where it would go. A reason its ending doesn't give is news.
/** @param {Options} opt @param {string} root @param {Host} host @param {boolean} together @returns {FileLine|null} */
function standing(opt, root, host, together) {
  const { kind, text, why } = opt;
  if (typeof text !== 'string' || typeof why !== 'string') return null;
  /** @type {string[]} */
  let files;
  try {
    const where = kind === 'lesson' ? { all: true, glob: '' } : resolveWhere(opt.where, root, text, host.files.ownDirs);
    files = where.all ? wholeFiles(root, host, together) : [host.files.folderFile(root, /** @type {string} */ (where.glob)).file];
  } catch { return null; } // refused below, with what is wrong
  const none = /^(?:none|-|n\/a|no reason)$/i.test(why.trim());
  for (const file of new Set(files)) {
    const l = ownLines(root, file).find((x) => sameText(x.rule) === sameText(text) && (none || sameText(x.why) === sameText(why)));
    if (l) return { file, line: l.n, text: l.line };
  }
  return null;
}
// together: the person's other agents share the project's rules (together.js), so the files only those read count too.
/** @param {Options} opt @param {{ root: string, host: Host, now?: Date, heard?: () => Set<string>|null, together?: boolean }} ctx @returns {Placing} */
export function place(opt, { root, host, now = new Date(), heard = () => null, together = false }) {
  const files = host.files, words = host.words;
  const { kind, text, why } = opt;
  if (typeof kind !== 'string' || !['decision', 'convention', 'lesson'].includes(kind)) {
    throw new Refusal(2, 'sutarta place: --kind must be decision, convention or lesson. For a hold, a task rule or a moment rule use: sutarta remember --kind hold|task|moment');
  }
  if (typeof text !== 'string' || !text) throw new Refusal(2, "sutarta place: add --text '<the rule in one sentence, in the person's words>'");
  if (opt.failed !== undefined && kind !== 'lesson') throw new Refusal(2, 'sutarta place: --failed is for a lesson learned from a failure (--kind lesson).');
  const failed = kind === 'lesson' && opt.failed !== undefined ? failedCommand(typeof opt.failed === 'string' ? opt.failed : '') : null;
  if (opt.failed !== undefined && !failed) throw new Refusal(2, "sutarta place: --failed takes the command that failed, e.g. --failed 'npm test'");
  if (!failed && (!opt.who || opt.who === true)) throw new Refusal(2, `sutarta place: add --who '<who decided or said it>' (me = the person you are talking to; several: 'Ana, me')${kind === 'lesson' ? ", or --failed '<the command that failed>' for a lesson learned from a failure" : ''}`);
  if (typeof why !== 'string' || !why) throw new Refusal(2, "sutarta place: add --why '<the reason they gave>', or --why none if they gave none");
  const there = opt.from === undefined ? standing(opt, root, host, together) : null; // a kept rule is marked as placed by its edit
  if (there) return { text: `Already recorded in ${there.file}, line ${there.line}: nothing to do.\n`, target: there.file, line: there.text, there: true };
  // A lesson's reason comes from the failure and the code, not from the person.
  if (kind !== 'lesson' && unsaidWords(why, heard).length) throw new Refusal(2, unsaidRefusal('sutarta place', why));
  const date = resolveWhen(opt.when ?? 'today', now);
  if (!date) throw new Refusal(2, `sutarta place: --when '${opt.when}' is not a day I can resolve. Use today, yesterday, 'N days ago', a weekday name, or YYYY-MM-DD.`);
  /** @type {ReturnType<typeof resolveWhere>} */
  const where = kind === 'lesson' ? { all: true } : resolveWhere(opt.where, root, text, files.ownDirs);
  const who = failed ? null : resolveWho(opt.who, root);
  if (!failed && !who) throw new Refusal(2, "sutarta place: --who has no name in it. Give who decided or said it (me = the person you are talking to; several: 'Ana, me')");
  const line = buildLine({ text, who, date, why, failed });

  const glob = where.all ? null : where.glob;
  const to = where.all ? { file: files.main(root), isNew: false } : files.folderFile(root, where.glob);
  // An earlier version is replaced where it stands, when that file is read as a whole all the same.
  const theirs = together && files.unloaded ? files.unloaded(root) : [];
  const list = () => [...new Set([...files.list(root), ...theirs.map((f) => f.file)])];
  const same = findSameTopic(root, list, to.file, text, kind);
  const wide = where.all ? wholeFiles(root, host, together) : [];
  const target = same && (same.plugin || same.sameCommand) && wide.includes(same.file) ? same.file : to.file;
  let isNew = to.isNew;
  if (!isNew && !fs.existsSync(path.join(root, target))) isNew = true;

  const loaded = where.all ? 'loaded in every session' : where.glob === `${where.dir}/**` ? `loads only when files under ${where.dir}/ are read` : `loads only when files matching ${where.glob} are read`;
  const out = [`Target: ${target}${isNew ? ' (new' + (glob ? '; ' : ', ') + loaded + ')' : ` (${loaded})`}`];

  if (same && same.plugin && same.file === target) {
    out.push(`Line ${same.line} is an earlier version of this rule. Replace it with ${words.editOnce}:`, '',
      `old: ${same.text.trim()}`, `new: ${line}`, '', "Don't keep both lines.");
    return { text: out.join('\n') + '\n', target, line, replaces: same };
  }
  // Merged only into a line the plugin wrote: a line a person wrote stays as it is (an ending on it
  // would say they decided all of it today), and the lesson goes right after it.
  if (same && same.sameCommand && kind === 'lesson' && same.file === target && !PROV.test(same.text)) {
    out.push(`Line ${same.line} is about the same command and was written by hand: leave it as it is. Add this line right after it (after line ${same.line}):`, '',
      line, '', "Don't add a `— name, date` ending to line " + same.line + ', and write this rule nowhere else.');
    return { text: out.join('\n') + '\n', target, line, after: same };
  }
  if (same && same.sameCommand && kind === 'lesson' && same.file === target) {
    const merged = buildLine({ text: `${rulePart(same.text).replace(/(?<!\.)\.$/, '')}. ${text.trim()}`, who, date, why, failed });
    out.push(`Line ${same.line} is about the same command. Replace it with one line that keeps what it says and carries the lesson (adjust the wording if needed, keep the end):`, '',
      `old: ${same.text.trim()}`, `new: ${merged}`, '', "Don't add a second line about the command.");
    return { text: out.join('\n') + '\n', target, line: merged, replaces: same };
  }
  if (isNew) {
    const body = glob ? files.folderBody(glob, line) : `${line}\n`;
    out.push(`Create it ${words.create}, exactly:`, '', body.trimEnd(), '');
  } else {
    const at = insertionPoint(root, target, text, kind);
    const size = where.all ? fileLines(root, target) : null;
    if (size && size.lines > files.longLines) {
      out.push(`${target} is already ${size.lines} lines (${words.longFile(files.longLines)}). Before adding: if a line there already covers this, edit that line instead; if the rule is really about one folder, run this again with --where <folder>. Add it only if neither fits.`, '');
    }
    out.push(at.heading ? `Add this line after line ${at.after}, the last bullet under "${at.heading}":` : `Add this line at the end (after line ${at.after}):`, '', line, '');
  }
  if (same && same.plugin) out.push(`Also delete line ${same.line} of ${same.file}, the earlier version of this rule.`);
  else if (same) {
    out.push(`Line ${same.line} of ${same.file} may be on the same topic: "${rulePart(same.text).slice(0, 120)}". If the new rule replaces it, edit that line instead of adding one.`);
    if (!PROV.test(same.text)) out.push(`That line was written by hand. If the new rule replaces all of it, put the line above in its place. If part of it still holds, keep that part as it is and add the line above after it. ${HAND_LINE}`);
  }
  else {
    const near = relatedLines(root, list, text);
    if (near.length) {
      out.push(`${near.length > 1 ? 'These lines' : 'This line'} may say the same thing in other words, or the opposite:`,
        ...near.map((l) => `  ${l.file}:${l.line}: "${rulePart(l.text).slice(0, 140)}"`),
        'If the new rule repeats one, change nothing. If it changes or contradicts one, edit that line instead of adding a new one (keep the person\'s own wording where it still holds).',
        HAND_LINE);
    }
  }
  out.push("Don't write this rule anywhere else.");
  return { text: out.join('\n') + '\n', target, line, replaces: same };
}
