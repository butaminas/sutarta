// @ts-check
// Shared space: kept rules (holds, task and moment rules, blocks) and notes shared by several repos,
// kept in a folder on this machine or in a git repo (transports/). Off unless the person sets one
// (the setting SUTARTA_SHARED); without one nothing here runs and nothing leaves the machine. A
// project belongs to the shared space whose repos.json lists it (exactly, or by a pattern such as
// github.com/acme/*); a project none lists keeps its memory to itself.
//
// In a shared space (a folder, or a git repo's clone under <data root>/shared/<id>/repo):
//   repos.json           which project repos it covers ({ repos: { name: { match } } }); a match is a
//                        repo (github.com/acme/app, or its git URL) or a pattern (github.com/acme/*:
//                        * is one path part, a final ** any number)
//   memories/<id>.md     one file per memory, the same format as per repo, with `repo: <name>`
//
// Reading follows repos.json: a project it lists gets its rules. Writing to a git repo needs the
// person's yes once per project and repo (sutarta team connect), kept on this machine: a line a
// teammate adds to repos.json never sends this person's rules anywhere by itself. A folder stays on
// this machine, so being listed in its repos.json is the yes, and every memory of a listed project
// is kept there, where every agent on this machine reads it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normaliseRemote } from './project.js';
import { shortHash, writeChecked, dirLock, messageOf, roomYes, yesAddress } from './store.js';
import { CERTAIN, findSecrets, redact } from './secrets.js';
import { credentialed, clonedFrom } from './transports/git.js';
import { transportFor } from './transports/index.js';
import { nearMisses, firstCommit } from './repos.js';
import { base, inside, real } from './machine.js';

/** @import { BadLocation, BadTeamConfig, EnvValue, Location, Memory, Meta, Project, ReposEntry, ReposJson, TeamConfig, TeamMatch } from './types.js' */
/** @import { BeginResult, Transport } from './transports/index.js' */
/** @import { Env, Host } from './host.js' */

export { teamRoot, clonePath, ensureClone, pull, commit, push, syncLater, cloneLater, main } from './transports/git.js';

// --- configuration -------------------------------------------------------------------------------

// Where shared spaces are kept: the setting SUTARTA_SHARED (the host maps its own option to it),
// one or more locations separated by spaces, each a folder (/… or ~/…) or a git URL. A location
// with a space in it goes in double quotes. What can't be used is left out with a warning.
const SCHEMES = new Set(['ssh', 'git+ssh', 'ssh+git', 'git', 'http', 'https', 'file']);
const CREDENTIAL = 'a shared space URL holds a password or token, which would be kept on disk, so it is left out. Give the URL without it; git uses your credential helper or ssh key.';
// What git reads as an address, written plainly: a scheme with a host (file:// needs none), or host:path.
// Anything else (a second @, ext::, an odd host) is refused, so what a person is asked about is what git opens,
// unless it is theirs already: in the setting they saved, or a place they said yes to before (agreed).
const HOST_PART = '(?:[\\p{L}\\p{N}_](?:[\\p{L}\\p{M}\\p{N}._-]*[\\p{L}\\p{M}\\p{N}_])?|\\[[^\\]\\s@/]+\\])';
const ADDRESS = new RegExp(`^(?:file://${HOST_PART}?/|[a-z][a-z0-9+.-]*://(?:[^\\s/@:]+@)?${HOST_PART}(?::\\d+)?(?:/|$)|(?:[^\\s/@:]+@)?${HOST_PART}:(?!:|//)[^/@]*(?:/|$))`, 'iu');
// A line break or a hidden character: not what it looks like. The joiner inside an emoji is none.
const hides = (/** @type {string} */ x) => /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(x.replace(/(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d(?=\p{Extended_Pictographic})/gu, ''));
const UNREAD = "a location in the Shared space setting can't be read as a plain address (it may hold a password), so it is left out. Give a folder, https://host/owner/repo or git@host:owner/repo.";
/** @param {string|null|undefined} raw */
export function splitLocations(raw) {
  return [...String(raw || '').matchAll(/"([^"]*)"|(\S+)/g)].map((m) => (m[1] ?? m[2]).trim()).filter(Boolean);
}
// One location: { kind: 'folder', location, path, id } | { kind: 'git', url, id } | { warning }.
// theirs: x is what the person saved in their own setting, so it is read however it is spelled.
/** @typedef {{ dataRoot?: string|null, home?: string, theirs?: boolean }} LocationOptions */
// Did they say yes to this odd address before? `evil:a@good:x` is kept under the id of `good:x` (its start is
// taken for a user name), so for such a one the yes must have been to this very spelling.
/** @param {string|null} data @param {string} id @param {string} x */
const agreed = (data, id, x) => !!data && roomYes(data, id) && (!/^[^/@]*:[^/@]*@[^/:]+:/.test(x) || yesAddress(data, id) === x || clonedFrom(data, id) === x);
/** @param {string} x @param {LocationOptions} [opts] @returns {Location|BadLocation} */
export function parseLocation(x, { dataRoot = null, home = os.homedir(), theirs = false } = {}) {
  const hidden = hides(x);
  if (x.startsWith('/') || x.startsWith('~/')) {
    const p = path.resolve(x.startsWith('~/') ? path.join(home, x.slice(2)) : x);
    if (findSecrets(p).length) return { warning: 'a folder in the Shared space setting looks like it holds a password or token, so it is left out.' };
    const id = shortHash('folder:' + p, 12);
    if (hidden && !theirs && !agreed(dataRoot, id, x)) return { warning: UNREAD };
    if (p === path.parse(p).root || p === path.resolve(home)) return { warning: `${x} in the Shared space setting is ${p === path.resolve(home) ? 'your home folder' : 'the root folder'}, so it is left out. Choose a folder of its own, such as ~/.local/share/sutarta-space.` };
    const d = dataRoot ? path.resolve(dataRoot) : null;
    if (d && (p === d || p.startsWith(d + path.sep))) return { warning: `${x} is inside the plugin's data folder, which is deleted on uninstall, so it is left out. Choose a folder of your own.` };
    const own = base();
    if (own && (inside(own, p) || inside(own, real(p)))) return { warning: `${x} is where sutarta keeps the rules your agents share on this machine, so it is left out. Choose a folder of its own, such as ~/.local/share/sutarta-space.` };
    return { kind: 'folder', location: x, url: x, path: p, id, ...(hidden ? { odd: true } : {}) };
  }
  /** @returns {Location|BadLocation} */
  const git = () => {
    if (credentialed(x) || findSecrets(x).length) return { warning: CREDENTIAL };
    const id = shortHash(normaliseRemote(x) || x, 12);
    if (!hidden && !holdsCredential(x) && ADDRESS.test(x)) return { kind: 'git', url: x, id };
    return theirs || agreed(dataRoot, id, x) ? { kind: 'git', url: x, id, odd: true } : { warning: UNREAD };
  };
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(x);
  if (scheme) {
    if (!SCHEMES.has(scheme[1].toLowerCase())) return hidden ? { warning: UNREAD } : { warning: `"${scheme[1]}://" in the Shared space setting is not a kind of location sutarta knows (a folder, or a git URL over ssh, https, git or file), so it is left out.` };
    return git();
  }
  // git's own rule for the scp form (git@host:owner/repo): a colon before any slash. A drive letter
  // (C:/x) or a backslash is a Windows path, which is not read.
  const c = x.indexOf(':'), sl = x.indexOf('/');
  if (c > 1 && (sl === -1 || c < sl) && c < x.length - 1 && !x.includes('\\')) return git();
  return hidden ? { warning: UNREAD } : { warning: `"${x}" in the Shared space setting is neither a folder (starting with / or ~/) nor a git URL, so it is left out.` };
}
/** @param {string|null|undefined} raw @param {LocationOptions} [opts] */
export function parseLocations(raw, opts = {}) {
  const items = splitLocations(raw);
  if (!items.length) return null;
  /** @type {Location[]} */
  const locations = [];
  /** @type {string[]} */
  const warnings = [];
  const seen = new Set();
  for (const x of items) {
    const r = parseLocation(x, opts);
    if (r.warning !== undefined) { if (!warnings.includes(r.warning)) warnings.push(r.warning); continue; }
    if (!seen.has(r.id)) { seen.add(r.id); locations.push(r); }
  }
  return { locations, warnings };
}
// The places in the setting the person saved.
/** @param {Host} host @returns {Location[]} */
export const savedPlaces = (host) => parseLocations(host.personSet ? host.personSet() : null, { dataRoot: host.dataRoot, theirs: true })?.locations || [];
/** @param {string} x */
export const quoted = (x) => (/\s/.test(x) ? `"${x}"` : x);

// A location that holds a password or token (also in a shape that is no location at all).
/** @param {string} x @returns {boolean} */
export const holdsCredential = (x) => credentialed(x) || findSecrets(x).length > 0 || /^[^/\s]*:[^/\s]*@/.test(x.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''));

// Does what stands before a name take it back ("not ~/x", "every repo except acme")?
const takenBack = (/** @type {string} */ before) => /\b(?:do not|don'?t|never|not|instead of|rather than|avoid|except)\b[^.?!,;]{0,40}$/i.test(before.replace(/’/g, "'"));

// The location the person named in their own messages (texts), in their spelling, when it is the one
// wanted; null when they never named it. The same place in another spelling counts (~/x and its full
// path, https and ssh), but theirs is what is used: the agent can't change the host part or scheme.
// Their latest mention decides ("not ~/x" takes back an earlier "use ~/x").
/** @param {string[]|null} texts @param {string} want @param {LocationOptions} [opts] */
export function saidLocation(texts, want, opts = {}) {
  const target = parseLocation(want, opts);
  if (!target.id) return null;
  const home = opts.home || os.homedir();
  // A folder with a space in its name is looked for written out as it is.
  const spaced = target.kind === 'folder' && /\s/.test(target.path)
    ? [target.path, ...(target.path.startsWith(home + path.sep) ? ['~' + target.path.slice(home.length)] : [])] : [];
  for (const t of [...(texts || [])].reverse()) {
    const text = String(t);
    /** @type {{ at: number, x: string }[]} */
    const hits = [];
    for (const m of text.matchAll(/[^\s`"'“”‘’<>()[\]{},;]+/g)) {
      const x = [m[0], m[0].replace(/[.:!?]+$/, '')].find((w) => w && parseLocation(w, opts).id === target.id);
      if (x) hits.push({ at: m.index, x });
    }
    for (const x of spaced) {
      for (let i = text.indexOf(x); i >= 0; i = text.indexOf(x, i + 1)) {
        if (/^(?:$|[\s`"'”’,;:!?)\]]|\/?\.?(?:\s|$))/.test(text.slice(i + x.length)) && /(?:^|[\s`"'“‘(])$/.test(text.slice(0, i))) hits.push({ at: i, x });
      }
    }
    const last = hits.sort((p, q) => p.at - q.at).pop();
    if (!last) continue;
    return takenBack(text.slice(0, last.at)) ? null : last.x;
  }
  return null;
}

// The location `sutarta shared use` is given, read, or { no }: why it can't be one. A credential is never
// repeated in the answer.
/** @param {unknown} where @param {LocationOptions} [opts] @returns {(Location & { no?: undefined }) | { no: string }} */
export function placeOf(where, opts = {}) {
  const x = typeof where === 'string' ? where.trim() : '';
  if (!x) return { no: 'give the folder or git URL the person named: sutarta shared use <location>' };
  if (holdsCredential(x)) return { no: 'that location holds a password or token. It is not saved and not repeated here. Ask the person for the URL without it (git uses their ssh key or credential helper), and suggest they replace that token: it is in this conversation now.' };
  const loc = parseLocation(x, opts);
  return loc.warning !== undefined ? { no: loc.warning.replace(/, so it is left out\b/, ', so it can\'t be used') } : loc;
}

// null when no shared space is set; { teams: [location], url, warning? } (url: the usable ones, for
// the hand-off to the command); { error } when none of them can be used.
/** @param {Env} [env] @param {{ dataRoot?: string|null }} [opts] @returns {TeamConfig|BadTeamConfig|null} */
export function teamConfig(env = process.env, { dataRoot = null } = {}) {
  const p = parseLocations(env.SUTARTA_SHARED, { dataRoot });
  if (!p) return null;
  if (!p.locations.length) return { error: `no shared space can be used: ${p.warnings.join(' ')}` };
  return { teams: p.locations, url: p.locations.map((l) => quoted(l.url)).join(' '), ...(p.warnings.length ? { warning: p.warnings.join(' ') } : {}) };
}

// The project as the team knows it: its origin (host/owner/name), else its first commit. Never a path:
// an origin on this machine (a folder, file://) is no remote (an identity cached by an older version
// may still hold one).
/** @param {Pick<Project, 'origin'|'rootCommit'>} project */
export function repoKey(project) {
  const o = project.origin && !/^[/.~]/.test(project.origin) ? project.origin : null;
  return o || (project.rootCommit ? `root:${project.rootCommit}` : null);
}

// repos.json, with entries that aren't { match: [strings] } left out (it is teammates' text).
/** @param {string} dir @returns {ReposJson} */
export function manifest(dir) {
  /** @type {ReposJson} */
  const out = { version: 1, repos: {} };
  let m;
  try { m = JSON.parse(fs.readFileSync(path.join(dir, 'repos.json'), 'utf8')); } catch { return out; }
  if (!m || typeof m !== 'object') return out;
  // The room's own name (people say "the restricted memory"), when it has a usable one.
  if (typeof m.name === 'string' && /^[a-z0-9._-]{1,40}$/.test(m.name)) out.name = m.name;
  if (!m.repos || typeof m.repos !== 'object' || Array.isArray(m.repos)) return out;
  const listed = /** @type {Record<string, { match?: unknown, about?: unknown }|null>} */ (m.repos);
  for (const [name, r] of Object.entries(listed).slice(0, 1000)) {
    if (!/^[a-z0-9._-]{1,40}$/.test(name) || !r || !Array.isArray(r.match)) continue;
    // about: teammates' text, at most a line, hidden characters out (secrets are redacted where it is shown).
    const { about, match, abouts, ...rest } = /** @type {{ about?: unknown, match: unknown[], abouts?: unknown }} */ (r);
    /** @type {ReposEntry} */
    const entry = { ...rest, match: match.filter((x) => typeof x === 'string' && x.length <= 200).map(String).slice(0, 50) };
    // abouts: on a pattern entry, one line per repo it covers ({ "github.com/acme/api": "…" }).
    if (plain(abouts)) entry.abouts = Object.fromEntries(Object.entries(abouts).filter(([k, v]) => k.length <= 200 && typeof v === 'string').slice(0, 1000).map(([k, v]) => [k, oneLine(v, 120)]));
    if (typeof about === 'string') entry.about = oneLine(about, 120);
    out.repos[name] = entry;
  }
  return out;
}

// How well one match entry fits a project key, or null. An exact repo beats any pattern; a pattern
// with more fixed path parts beats a looser one. Patterns go part by part (no regex: repos.json is
// teammates' text): a fixed host and owner first, then fixed parts or *, and ** only last.
/** @param {unknown} entry @param {string|null} key @returns {{ score: number, exact?: boolean }|null} */
export function fit(entry, key) {
  if (typeof entry !== 'string' || !key || entry.length > 200) return null;
  const e = entry.trim();
  if (!e) return null;
  if (!e.includes('*')) return (e.startsWith('root:') ? e : normaliseRemote(e)) === key ? { score: 10000, exact: true } : null;
  const pat = (normaliseRemote(e.replace(/\*/g, '\u0000')) || '').replace(/\u0000/g, '*').split('/');
  const parts = key.split('/');
  if (pat.length < 3 || pat[0].includes('*') || pat[1].includes('*')) return null; // "*", "github.com/*/*": everything
  let fixed = 0;
  for (let i = 0; i < pat.length; i++) {
    const p = pat[i];
    if (p === '**') { if (i !== pat.length - 1 || parts.length <= i) return null; return { score: fixed }; }
    if (i >= parts.length) return null;
    if (p === '*') continue;
    if (p.includes('*') || p !== parts[i]) return null;
    fixed++;
  }
  return parts.length === pat.length ? { score: fixed } : null;
}

// The name this project's rules carry in the team, and how well it fits, or null. An exact entry
// names it (so several URLs of one repo share it); a pattern names it by its own origin, which no
// edit of repos.json changes. Its rules are found under either name.
// entry: the repos.json entry that matched; about: its line for this repo (an exact entry's about, a
// pattern entry's abouts[key]), '' when none.
/** @typedef {{ name: string, score: number, exact: boolean, entry: string, about: string }} RepoMatch */
/** @param {string} dir @param {string|null} key @returns {RepoMatch|null} */
export function repoMatch(dir, key) {
  if (!key) return null;
  /** @type {RepoMatch|null} */
  let best = null;
  for (const [name, r] of Object.entries(manifest(dir).repos)) {
    for (const e of r.match || []) {
      const f = fit(e, key);
      if (f && (!best || f.score > best.score)) best = { name: f.exact ? name : key, score: f.score, exact: !!f.exact, entry: name, about: (f.exact ? r.about : r.abouts?.[key]) || '' };
    }
  }
  return best;
}
/** @param {string} dir @param {string|null} key */
export const repoName = (dir, key) => repoMatch(dir, key)?.name || null;
// The other projects a team lists (for telling the agent which repos a team note reaches).
/** @param {string} dir @param {string[]} [names] */
export function otherProjects(dir, names = []) {
  try { return Object.keys(manifest(dir).repos).filter((n) => !names.includes(n)).slice(0, 12); } catch { return []; }
}
/** @param {string[]} others */
export const noteHint = (others) => `The other repos it lists (${others.join(', ')}) never load this project's files. A fact said here that they must account for (a limit, a contract, a behaviour their code has to handle) is a note, not a line in this project's files: sutarta remember --kind note --text '…' --who '…' --why '…' --about '<topics someone working there would touch>' --files '<the files there it concerns>'. A way of working they must follow (a term, a pattern) is a convention for them: sutarta place --kind convention … --repos <names>.`;

// Every shared space (of those with a copy here) that lists this project, the best fit first; a tie
// goes to the URL that sorts first, so every teammate picks the same one whatever order they listed
// them in.
/** A shared space that lists a project, and how well. @typedef {{ dir: string, id: string, url: string, name: string, score: number, exact: boolean, key: string, transport: Transport }} Listed */
/** @param {string} data @param {TeamConfig} cfg @param {string|null} key @returns {Listed[]} */
function listing(data, cfg, key) {
  if (!key) return [];
  /** @type {Listed[]} */
  const found = [];
  for (const t of cfg.teams || []) {
    try {
      const transport = transportFor(t, data);
      if (!transport.ready()) continue;
      const dir = transport.dir;
      const m = repoMatch(dir, key);
      if (m) found.push({ dir, id: t.id, url: t.url, name: m.name, score: m.score, exact: m.exact, key, transport });
    } catch { /* one unreadable team never hides the others */ }
  }
  const norm = (/** @type {string} */ u) => normaliseRemote(u) || u;
  return found.sort((a, b) => b.score - a.score || (norm(a.url) < norm(b.url) ? -1 : 1));
}
// The one a memory for this project alone goes to. `others`: how many more fit as well.
/** @param {string} data @param {TeamConfig} cfg @param {string|null} key @returns {(Listed & { others: number })|null} */
function bestTeam(data, cfg, key) {
  const found = listing(data, cfg, key);
  if (!found.length) return null;
  return { ...found[0], others: found.filter((f) => f.score === found[0].score).length - 1 };
}

// What openStore needs, from what is on disk (no git call, no network): null unless team mode is on,
// a clone exists and lists this project.
/** @param {Project} project @param {string} data @param {Env} [env] @returns {TeamMatch[]} */
export function teamsFor(project, data, env = process.env) {
  const cfg = teamConfig(env, { dataRoot: data });
  if (!cfg || cfg.error !== undefined) return [];
  return listing(data, cfg, repoKey(project)).map((b) => ({ dir: b.dir, id: b.id, name: b.name, names: [...new Set([b.name, b.key])], url: b.url, transport: b.transport, kind: transportKind(b.transport) }));
}
/** @param {Project} project @param {string} data @param {Env} [env] */
export const teamFor = (project, data, env = process.env) => teamsFor(project, data, env)[0] || null;
/** @param {Transport} t @returns {'git'|'folder'} */
const transportKind = (t) => (t.leavesMachine ? 'git' : 'folder');

// Where a room's memory applies: in the repos its `repos` names (or every repo the room lists, '*'),
// else in its home repo only. names: this repo's names in that room (its name, its key).
/** @param {Meta} meta @param {string[]} names */
export function appliesIn(meta, names) {
  if (Array.isArray(meta.repos)) return meta.repos.includes('*') || meta.repos.some((n) => names.includes(n));
  return names.includes(meta.repo || '');
}
// A memory's globs as one repo reads them: `<repo>:<glob>` only in that repo (without the prefix), a
// plain glob in every repo it applies in.
/** @param {string[]} paths @param {string[]} names */
export function pathsFor(paths, names) {
  /** @type {string[]} */
  const out = [];
  for (const g of paths) {
    const m = /^([a-z0-9._-]{1,40}):(.+)$/.exec(String(g));
    if (!m) out.push(g);
    else if (names.includes(m[1])) out.push(m[2]);
  }
  return out;
}
// A memory recorded for some agents only (`for`) is left out for the others.
/** @param {Meta} meta @param {string|null} host */
export const forHost = (meta, host) => !Array.isArray(meta.for) || !host || meta.for.includes(host);
// What an agent can name by its id: also what it kept for another one itself, so that can be taken back where it was said.
/** @param {Meta} meta @param {string|null} host */
export const inReach = (meta, host) => forHost(meta, host) || !meta.host || meta.host === host;


// Session start: every shared space syncs at once (what teammates pushed comes in; what waits goes
// out; a missing clone is made), each in a process of its own. The session waits for them up to
// WAIT_MS (FIRST_WAIT_MS while one has no copy yet); what isn't done by then goes on behind it, and
// this session uses the copy it has. A repo that failed to clone is left alone for ten minutes.
// Returns { name, dir, id, url } when one lists this project, and { error } only then (an unlisted
// project keeps its memories on this machine).
const WAIT_MS = 1500, FIRST_WAIT_MS = 5000;
/** @param {number} ms */
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
/** What a session start learned of the shared spaces. @typedef {{ name?: string, dir?: string, id?: string, url?: string, others?: number, error?: string, hint?: string }} Started */
/** @param {string} data @param {Project} project @param {TeamConfig|BadTeamConfig} cfg @param {{ source?: string|null }} [opts] @returns {Started} */
export function startSession(data, project, cfg, { source = 'startup' } = {}) {
  if (cfg.error !== undefined) return { error: cfg.error };
  const key = repoKey(project);
  if (!key) {
    const why = project.shallow ? 'this repo is a shallow clone with no remote, so other machines can\'t recognise it (its first commit isn\'t known); its memories stay on this machine.' : '';
    return cfg.warning || why ? { error: [why, cfg.warning].filter(Boolean).join(' ') } : {};
  }
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const cloneErrors = [];
  /** @type {string[]} */
  const pending = [];
  /** @type {{ t: Location, r: BeginResult }[]} */
  const started = cfg.teams.map((t) => { try { return { t, r: transportFor(t, data).begin({ source }) }; } catch (e) { return { t, r: { error: messageOf(e) } }; } });
  const jobs = started.flatMap((x) => x.r.job || []);
  const end = Date.now() + (jobs.some((j) => j.first) ? FIRST_WAIT_MS : WAIT_MS);
  while (jobs.some((j) => !j.done()) && Date.now() < end) sleep(20);
  for (const { t, r: b } of started) {
    /** @type {import('./transports/index.js').SyncResult} */
    const r = b.job ? (b.job.done() ? b.job.result() : b.job.first ? { pending: true } : {}) : b;
    if (r.pending) pending.push(t.url);
    if (r.cloneError) cloneErrors.push(`${t.url}: ${r.cloneError}`);
    if (r.error) errors.push(`${t.url}: ${r.error}`);
  }
  const mine = bestTeam(data, cfg, key);
  const mineErrors = mine ? errors.filter((e) => e.startsWith(`${mine.url}:`)) : [];
  const error = [
    pending.length ? `the first copy of ${pending.join(', ')} is being made in the background (a big shared space); its memories come with the next session.` : '',
    cloneErrors.length ? `can't clone the shared space ${cloneErrors.join('; ')}; check the URL and your access (tried again in ten minutes).` : '',
    mineErrors.length ? `shared space unavailable (${mineErrors.join('; ')}); this session uses what was last synced.` : '',
    cfg.warning || '',
  ].filter(Boolean).join(' ');
  // Not listed, but a listed repo has the same owner and name under another host: said, never guessed.
  let hint = null;
  if (!mine) {
    /** @type {string|null|undefined} */
    let rootCommit;
    for (const t of cfg.teams) {
      try {
        const tr = transportFor(t, data);
        if (!tr.ready()) continue;
        if (rootCommit === undefined) rootCommit = project.root ? firstCommit(project.root) : null;
        const [near] = nearMisses(manifest(tr.dir).repos, key, { rootCommit });
        if (near) { hint = `this repo (${key}) isn't listed in ${t.url}, but "${near.name}" there is ${near.entry}, which looks like it (the same owner and name, or an entry an older version wrote). If it is the same repo (an ssh host alias, a url.insteadOf git didn't apply, or the same repo before it had a remote), connect it as "${near.name}": sutarta shared connect --as ${near.name}. If it is a fork or a copy, it is a repo of its own.`; break; }
      } catch { /* one unreadable room never hides the others */ }
    }
  }
  return { ...(mine ? { name: mine.name, dir: mine.dir, id: mine.id, url: mine.url, others: mine.others } : {}), ...(error ? { error } : {}), ...(hint ? { hint } : {}) };
}

// Which configured team `sutarta team connect --team x` means: its URL, or a part of it.
/** @param {TeamConfig} cfg @param {string|null} want @returns {{ team: Location, error?: undefined } | { error: string, team?: undefined }} */
export function pickTeam(cfg, want) {
  if (cfg.teams.length === 1 && !want) return { team: cfg.teams[0] };
  if (!want) return { error: `there are ${cfg.teams.length} shared spaces; say which with --team <url>: ${cfg.teams.map((t) => t.url).join(', ')}` };
  const w = normaliseRemote(String(want)) || String(want).toLowerCase();
  const asFolder = parseLocation(String(want), { theirs: true }); // only compared with the spaces in use
  const hits = cfg.teams.filter((t) => (t.kind === 'folder' && asFolder.kind === 'folder' && asFolder.path === t.path) || (normaliseRemote(t.url) || t.url.toLowerCase()) === w);
  const loose = hits.length ? hits : cfg.teams.filter((t) => (normaliseRemote(t.url) || t.url.toLowerCase()).includes(w));
  if (loose.length === 1) return { team: loose[0] };
  return { error: `--team ${want} names ${loose.length ? 'more than one' : 'none'} of the shared spaces: ${cfg.teams.map((t) => t.url).join(', ')}` };
}

// The space `shared connect` puts this project in: the one named, else the one that lists it.
/** @param {string} data @param {TeamConfig} cfg @param {string} key @param {string|null} team */
export function connectsTo(data, cfg, key, team) {
  const best = bestTeam(data, cfg, key);
  const fits = !team && best ? cfg.teams.find((t) => t.id === best.id) : null;
  return { best, ...(fits ? { team: fits } : pickTeam(cfg, team)) };
}

// `sutarta team connect`: the person's yes to sharing this project with a team. Adds it to that team's
// repos.json when it isn't listed there exactly yet. Returns the team ({ id, url, name }) to record
// as accepted on this machine.
// `join`: the name of a project already in repos.json (say the UI repo) that this repo (the API) is part of:
// the two then share one memory.
// as: the name of a listed entry this repo is the same repo as (an ssh alias, an old entry): allowed
// only for a near miss, so it can't merge two different repos into one entry for everyone.
/**
 * @typedef {object} ConnectOptions
 * @property {string|null} [name]
 * @property {string|null} [join]
 * @property {string|null} [as]
 * @property {string|null} [team]
 * @property {EnvValue[]} [envValues]
 */
/** @typedef {{ dir: string, id: string, name: string, url: string, already?: boolean, inFolder: boolean, pushed?: boolean, pushError?: string, error?: undefined, refused?: undefined, listedIn?: undefined }} Connected */
/** @typedef {{ error: string, refused?: boolean, listedIn?: string, unreached?: boolean }} NotConnected unreached: git couldn't, not a mistake in the command */
/** @param {string} data @param {TeamConfig} cfg @param {Project} project @param {ConnectOptions} [opts] @returns {Connected|NotConnected} */
export function connect(data, cfg, project, { name = null, join = null, as = null, team = null, envValues = [] } = {}) {
  const key = repoKey(project);
  if (!key) return { error: 'this project has no git history yet, so other checkouts could not recognise it. Commit once, then connect.' };
  const { best, ...pick } = connectsTo(data, cfg, key, team);
  if (!pick.team) return { error: pick.error };
  const t = pick.team;
  if (best && best.id !== t.id && best.exact) return { error: `${best.url} already lists this project by name, and a listed repo wins over a pattern only, not over another listed repo. Remove it from that repos.json first, or share it there: sutarta shared connect --team ${best.url}`, listedIn: best.url };
  const transport = transportFor(t, data);
  const c = transport.ensure({ envValues });
  if (c.error !== undefined) return { error: `can't ${c.step === 'fetch' ? 'fetch' : 'reach'} the shared space: ${c.error}`, unreached: true };
  if (as) {
    const near = nearMisses(manifest(c.dir).repos, key, { rootCommit: project.root ? firstCommit(project.root) : null });
    if (!near.some((n) => n.name === as)) return { error: `--as ${as}: "${as}" in that shared space doesn't look like this repo (${key}): --as is only for the same repo under another URL (an ssh host alias) or an entry an older version wrote. A different repo is listed on its own: sutarta shared connect`, refused: true };
    join = as;
  }
  const inFolder = !transport.leavesMachine;
  // Read, change and write repos.json under the memory lock: in a folder, agents with other data
  // folders may add their repo at the same moment; in a git clone, a background sync may be merging.
  const r = dirLock(transport.lockPath, () => addRepo(c.dir, key, { best, t, name, join, envValues, folder: project.root ? path.basename(project.root) : null }), { staleMs: transport.lockStaleMs || 10000, tries: 1500 });
  if (r.error !== undefined) return r;
  if (r.already) return { dir: c.dir, id: t.id, name: r.name, url: t.url, already: true, inFolder };
  const n = r.name;
  const cm = transport.record(`sutarta: share ${n}`, { envValues });
  if (cm.error) return { error: cm.error, unreached: true };
  const ps = transport.send({ envValues });
  return { dir: c.dir, id: t.id, name: n, url: t.url, pushed: !ps.error, pushError: ps.error, inFolder };
}

// The repos.json part of connect: { name, already } or { error }.
/**
 * @param {string} dir
 * @param {string} key
 * @param {{ best: Listed|null, t: Location, name: string|null, join: string|null, envValues: EnvValue[], folder?: string|null }} opts
 * @returns {{ name: string, already?: boolean, error?: undefined } | { error: string }}
 */
function addRepo(dir, key, { best, t, name, join, envValues, folder = null }) {
  const have = repoMatch(dir, key);
  if (have && join && have.exact && have.name !== join) return { error: `that shared space already lists this repo as "${have.name}". To join it to "${join}", move its line in repos.json.` };
  if (have && (have.exact || !best || best.id === t.id) && (!join || have.name === join)) return { name: have.name, already: true };
  // Add the one entry to repos.json as the team wrote it: what this version doesn't read is kept.
  /** @type {{ version?: number, repos?: Record<string, ReposEntry> }} */
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(path.join(dir, 'repos.json'), 'utf8')); } catch { /* none yet */ }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
  const repos = raw.repos && typeof raw.repos === 'object' && !Array.isArray(raw.repos) ? raw.repos : {};
  raw.repos = repos;
  let n;
  if (join) {
    const g = Object.hasOwn(repos, join) ? repos[join] : null;
    if (!g || typeof g !== 'object' || !Array.isArray(g.match)) return { error: `no project "${join}" in that shared space's repos.json (sutarta shared status lists the names)` };
    g.match.push(key);
    n = join;
  } else {
    // A repo with no remote is known by its first commit; its name is its folder's.
    n = String(name || (key.startsWith('root:') ? folder : key.split('/').pop()) || 'project').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 40) || 'project';
    for (let i = 2; Object.hasOwn(repos, n); i++) n = `${n.replace(/-\d+$/, '')}-${i}`;
    repos[n] = { match: [key] };
  }
  raw.version = raw.version || 1;
  writeChecked(path.join(dir, 'repos.json'), JSON.stringify(raw, null, 2) + '\n', envValues, CERTAIN);
  return { name: n };
}

// `sutarta shared cover <host>/<owner>/*`: every repo of an owner shares rules in the space, by one
// pattern entry. The pattern as written: github.com/acme/*, github.com/acme, https://github.com/acme,
// git@github.com:acme/* (a group with subgroups too: gitlab.com/acme/web/*). Returns { pattern, owner }
// (owner: the last fixed part, which the person must have named) or { error }.
/** @param {unknown} raw @returns {{ pattern: string, owner: string, error?: undefined } | { error: string }} */
export function coverPattern(raw) {
  const x = typeof raw === 'string' ? raw.trim() : '';
  const usage = 'give the owner as <host>/<owner>/*, for example github.com/acme/*';
  if (!x) return { error: usage };
  if (holdsCredential(x)) return { error: 'that holds a password or token. It is not saved and not repeated here. Give the owner as github.com/<owner>/*.' };
  const parts = (normaliseRemote(x.replace(/(?:\/\*\*?)+$/, '').replace(/\*/g, '\u0000')) || '').split('/').filter(Boolean);
  if (parts.length < 2 || parts.length > 4 || parts.some((p) => p.includes('\u0000'))) return { error: `${x}: ${usage} (one owner; a * only at the end)` };
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$|^localhost$/.test(parts[0])) return { error: `${x}: "${parts[0]}" is not a host; ${usage}` };
  if (parts.slice(1).some((p) => !/^[a-z0-9._-]{1,100}$/.test(p))) return { error: `${x}: ${usage}` };
  return { pattern: `${parts.join('/')}/*`, owner: parts[parts.length - 1] };
}

// Whether the person named the owner in their own messages (texts): the word itself, in any case,
// and not taken back ("not acme"). Their latest mention decides. null texts (unreadable): no.
/** @param {string[]|null} texts @param {string} owner */
export function ownerSaid(texts, owner) {
  if (!owner) return false;
  const esc = owner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![a-z0-9_.-])${esc}(?![a-z0-9_-])`, 'gi');
  for (const t of [...(texts || [])].reverse()) {
    const text = String(t);
    const hits = [...text.matchAll(re)];
    if (!hits.length) continue;
    const last = /** @type {RegExpMatchArray} */ (hits[hits.length - 1]);
    return !takenBack(text.slice(0, last.index));
  }
  return false;
}

// The repos.json part of cover, under the lock: { name, already } (the entry that has the pattern).
/** @param {string} dir @param {string} pattern @param {string} owner @param {EnvValue[]} envValues */
function addPattern(dir, pattern, owner, envValues) {
  for (const [name, r] of Object.entries(manifest(dir).repos)) if ((r.match || []).some((e) => e.trim().toLowerCase() === pattern)) return { name, already: true };
  /** @type {{ version?: number, repos?: Record<string, ReposEntry> }} */
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(path.join(dir, 'repos.json'), 'utf8')); } catch { /* none yet */ }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
  const repos = raw.repos && typeof raw.repos === 'object' && !Array.isArray(raw.repos) ? raw.repos : {};
  raw.repos = repos;
  let n = `${owner}-all`.replace(/[^a-z0-9._-]+/g, '-').slice(0, 40);
  for (let i = 2; Object.hasOwn(repos, n); i++) n = `${n.replace(/-\d+$/, '')}-${i}`;
  repos[n] = { match: [pattern] };
  raw.version = raw.version || 1;
  writeChecked(path.join(dir, 'repos.json'), JSON.stringify(raw, null, 2) + '\n', envValues, CERTAIN);
  return { name: n };
}

/** @typedef {{ dir: string, id: string, url: string, name: string, already?: boolean, inFolder: boolean, pushed?: boolean, pushError?: string, error?: undefined }} Covered */
/** @param {string} data @param {TeamConfig} cfg @param {{ pattern: string, owner: string, team?: string|null, envValues?: EnvValue[] }} opts @returns {Covered|{ error: string }} */
export function cover(data, cfg, { pattern, owner, team = null, envValues = [] }) {
  const pick = pickTeam(cfg, team);
  if (!pick.team) return { error: pick.error };
  const t = pick.team;
  const transport = transportFor(t, data);
  const c = transport.ensure({ envValues });
  if (c.error !== undefined) return { error: `can't ${c.step === 'fetch' ? 'fetch' : 'reach'} the shared space: ${c.error}` };
  const inFolder = !transport.leavesMachine;
  const r = dirLock(transport.lockPath, () => addPattern(c.dir, pattern, owner, envValues), { staleMs: transport.lockStaleMs || 10000, tries: 1500 });
  if (r.already) return { dir: c.dir, id: t.id, url: t.url, name: r.name, already: true, inFolder };
  const cm = transport.record(`sutarta: cover ${pattern}`, { envValues });
  if (cm.error) return { error: cm.error };
  const ps = transport.send({ envValues });
  return { dir: c.dir, id: t.id, url: t.url, name: r.name, pushed: !ps.error, pushError: ps.error, inFolder };
}

// `sutarta shared about '<line>'`: this repo's one line in the space that lists it, written where the
// match is (an exact entry's about, a pattern entry's abouts). Never over one already there: a person
// may have written it. { name, url } or { error, refused? }.
export const ABOUT_MAX = 80;
/** The longest text a rule can have, in characters: also what a version before 0.6.1 reads of a teammate's. */
export const TEXT_MAX = 600;
/** @param {{ dir: string, transport: Transport }} room @param {string} key @param {unknown} text @param {EnvValue[]} [envValues] @returns {{ name: string, pushed?: boolean, pushError?: string, error?: undefined } | { error: string, refused?: boolean }} */
export function setAbout(room, key, text, envValues = []) {
  const line = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  if (!line) return { error: "give the line: sutarta shared about '<what this repo is, from its README or package description>'", refused: true };
  if (line.length > ABOUT_MAX) return { error: `that is ${line.length} characters; keep it to ${ABOUT_MAX} or fewer, one line.`, refused: true };
  if (unhidden(line) !== line) return { error: 'that line has hidden characters or an HTML comment; write it as plain text.', refused: true };
  if (findSecrets(line, { envValues, kinds: CERTAIN }).length) return { error: 'that line holds a secret, so it is not saved and not repeated. Describe the repo without it.', refused: true };
  /** @returns {{ name: string, changed: boolean } | { error: string, refused: boolean }} */
  const write = () => {
    const m = repoMatch(room.dir, key);
    if (!m) return { error: `that shared space doesn't list ${key}.`, refused: true };
    if (m.about) return { error: `${m.exact ? `"${m.name}"` : key} already has a line there ("${m.about}"); it stays: a person may have written it. To change it, they edit repos.json.`, refused: true };
    /** @type {{ repos?: Record<string, ReposEntry & { abouts?: Record<string, string> }> }} */
    const raw = JSON.parse(fs.readFileSync(path.join(room.dir, 'repos.json'), 'utf8'));
    const e = raw.repos && raw.repos[m.entry];
    if (!e || typeof e !== 'object') return { error: `that shared space doesn't list ${key}.`, refused: true };
    if (m.exact) e.about = line;
    else e.abouts = { ...(plain(e.abouts) ? e.abouts : {}), [key]: line };
    writeChecked(path.join(room.dir, 'repos.json'), JSON.stringify(raw, null, 2) + '\n', envValues, CERTAIN);
    return { name: m.name, changed: true };
  };
  const r = dirLock(room.transport.lockPath, write, { staleMs: room.transport.lockStaleMs || 10000, tries: 1500 });
  if ('error' in r) return r;
  const cm = room.transport.record(`sutarta: about ${r.name}`, { envValues });
  if (cm.error) return { error: cm.error };
  const ps = room.transport.send({ envValues });
  return { name: r.name, pushed: !ps.error, pushError: ps.error };
}

// For `sutarta team status`.
/** @param {string} data @param {Project} project @param {Env} [env] */
export function describe(data, project, env = process.env) {
  const cfg = teamConfig(env, { dataRoot: data });
  if (!cfg) return 'shared space: none set (memories stay per repo, on this machine)';
  if (cfg.error !== undefined) return `shared space: not working: ${cfg.error}`;
  const mine = bestTeam(data, cfg, repoKey(project));
  const lines = [];
  if (cfg.warning) lines.push(`warning: ${cfg.warning}`);
  for (const t of cfg.teams) {
    const transport = transportFor(t, data);
    const dir = transport.dir;
    lines.push(`shared space: ${t.url} (${t.kind})`, ...transport.status());
    if (t.kind === 'folder' && project.root && (dir === project.root || dir.startsWith(project.root + path.sep))) lines.push(`  warning: ${dir} is inside this project's repo; its memories would be committed with the code.`);
    if (!transport.ready()) continue;
    const names = Object.keys(manifest(dir).repos);
    lines.push(`  projects in repos.json: ${names.length ? names.slice(0, 30).join(', ') + (names.length > 30 ? `, and ${names.length - 30} more` : '') : 'none yet'}`);
  }
  if (!mine) lines.push(`this project: not shared (memories stay on this machine; to share it: sutarta shared connect${cfg.teams.length > 1 ? ' --team <url>' : ''})`);
  else {
    const yes = !mine.transport.leavesMachine || roomYes(data, mine.id, project.key);
    lines.push(yes ? `this project: shared as "${mine.name}" with ${mine.url}; everyone with access to that repo reads its kept rules`
      : `this project: listed by ${mine.url} as "${mine.name}"; its rules apply here, but what you record stays on this machine until the person says yes to it here (sutarta shared accept)`);
    if (mine.others) lines.push(`warning: ${mine.others} other shared spaces list this project too; it uses ${mine.url}. Remove it from the others' repos.json.`);
  }
  return lines.join('\n');
}

// Team memories are teammates' text. Before it reaches the agent: a file whose fields don't have the
// shapes the plugin writes is left out (it could otherwise break the checks); hidden characters and
// HTML comments are stripped; a value from this machine's .env is shown as [removed].
export const KINDS = new Set(['hold', 'task', 'moment', 'block', 'note', 'convention', 'decision']);
const LISTS = ['paths', 'decided_by'];
const TEXTS = ['id', 'status', 'kind', 'until', 'branch', 'into', 'base', 'branch_tip', 'tag', 'last_day', 'task', 'also', 'trigger', 'before', 'state', 'about', 'said_at', 'recorded_at', 'recorded_by', 'why', 'repo', 'audience', 'written', 'ended_at', 'ended_by', 'ended_why', 'active_since', 'group', 'ends_in'];
// Fields that say where a memory applies: a list of names, and only a list ("submodule-b-extra" as
// a string would match "submodule-b" by .includes). Any other shape leaves the whole memory out.
const NAME = /^[a-z0-9._-]{1,40}$/, HOST = /^[a-z0-9-]{1,32}$/;
/** @type {Record<string, (x: string) => boolean>} */
const SCOPES = { repos: (x) => x === '*' || NAME.test(x), pending: (x) => x === '*' || NAME.test(x), for: (x) => HOST.test(x), files: (x) => x.length > 0 && x.length <= 200 };
// Who wrote, ended or broke it: a malformed one is dropped, the memory kept.
const HOSTS = ['host', 'ended_host', 'breach_host'];
/** @param {unknown} v @returns {v is Record<string, unknown>} */
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** @param {unknown} v @returns {v is string[]} */
const strings = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
// A block's run is a list of commands; a moment rule's is the one command that must run first.
/** @param {unknown} kind @param {unknown} run */
const runOk = (kind, run) => run == null || (kind === 'moment' ? typeof run === 'string' : strings(run));
// placed: { <repo>: <date> | { by, date, hash } }; it only stops asking again, so a bad one is dropped.
/** @param {unknown} v */
const placedOk = (v) => plain(v) && Object.keys(v).length <= 200 && Object.entries(v).every(([k, x]) => NAME.test(k) && (typeof x === 'string' || (plain(x) && Object.values(x).every((y) => typeof y === 'string'))));
const HIDDEN = /<!--[\s\S]*?-->|[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g; // taken out of what is kept, paths too: no wider, as a file's name may hold others (a soft hyphen)
// A teammate's text with hidden characters taken out, for a cheap test before it is cleaned in full.
/** @param {unknown} v */
export const unhidden = (v) => (typeof v === 'string' ? v.replace(HIDDEN, '') : '');
/** A stored text on one line, at most n characters: no line break or hidden character in a field gets through. @param {unknown} v @param {number} n */
export const oneLine = (v, n) => { const s = unhidden(String(v ?? '')).replace(/\p{Cf}/gu, '').replace(/[\s\p{Cc}]+/gu, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s; };
/** @param {{ meta: Meta, body: string }} m @param {EnvValue[]} [envValues] @returns {Memory|null} */
export function sanitize(m, envValues = []) {
  const meta = /** @type {Record<string, unknown>} */ ({ ...m.meta }); // nothing here is known to be what Meta says yet
  if (!KINDS.has(String(meta.kind)) || typeof m.body !== 'string') return null;
  if (LISTS.some((k) => meta[k] != null && !strings(meta[k])) || !runOk(meta.kind, meta.run)) return null;
  if (TEXTS.some((k) => meta[k] != null && typeof meta[k] !== 'string')) return null;
  if (Object.entries(SCOPES).some(([k, ok]) => { const v = meta[k]; return v != null && !(strings(v) && v.length <= 50 && v.every(ok)); })) return null;
  const keep = Object.entries(meta).filter(([k, v]) => !(HOSTS.includes(k) && !(typeof v === 'string' && HOST.test(v))) && !(k === 'placed' && !placedOk(v)));
  const cleanText = (/** @type {string} */ v) => redact(v.replace(HIDDEN, ''), { envValues, kinds: CERTAIN }).text;
  /** @type {(v: unknown) => unknown} */
  const clean = (v) => (typeof v === 'string' ? cleanText(v) : Array.isArray(v) ? v.map(clean) : plain(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v);
  const checked = /** @type {Record<string, unknown>} */ (Object.fromEntries(keep.map(([k, v]) => [k, clean(v)])));
  return { meta: /** @type {Meta} */ (checked), body: cleanText(m.body).slice(0, TEXT_MAX) };
}
