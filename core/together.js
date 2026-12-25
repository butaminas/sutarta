// @ts-check
// One person, one machine, one project, several agents with sutarta: the rules said in one hold in the others.
// Installing sutarta in both and using both here is the person's consent, so nothing is asked. Each agent's own
// session start notes itself in the place (machine.js); once two different agents were seen in a project, they
// share its rules. What a rule is `for` (one agent only) stays as it was. docs/design/one-project-two-tools.md.
import fs from 'node:fs';
import path from 'node:path';
import { FORMAT, ID_RE, copyKept, dirLock, newId, privateDir, removeDir, removeFile, roomYes, writeChecked } from './store.js';
import { NOTE, foldersOf, home, inside, isTheirs, joinedAt, lookAt, readPlace, real } from './machine.js';
import { parse, serialize } from './frontmatter.js';
import { CERTAIN, findSecrets, storeSecrets } from './secrets.js';
import { attribution } from './render.js';
import { oneLine, parseLocation, quoted, repoKey, repoMatch, savedPlaces, splitLocations } from './team.js';
import { transportFor } from './transports/index.js';
import { provenanceIn, readSafe } from './lines.js';
import { normLine } from './text.js';
import { realish } from './repos.js';

/** @import { Env, Host } from './host.js' */
/** @import { Memory, Project } from './types.js' */
/** @import { PlaceFile, Space, Tool } from './machine.js' */
/** @import { Store } from './store.js' */

const P = 'sutarta: ';
const README = `Sutarta keeps the rules of projects here that you work on with more than one agent on this
machine, each with the Sutarta plugin, so that a rule said in one holds in the other.

Uninstalling the plugin from one of them, or from all, leaves this folder. When no agent uses
Sutarta any more, delete it. The rules from before they were shared are still in each plugin's
own data folder, as they were that day.
`;

// --- who is here ------------------------------------------------------------------------------------

// The data folder this agent's own CLI gave the plugin, when it counts: in the person's home folder and not in the
// project. One set by a variable never does (host.givenData is missing then).
/** @param {Host} host @param {Project} project */
function ownFolder(host, project) {
  const h = home();
  if (!host.givenData || !h) return null;
  const dir = real(host.givenData);
  return inside(h, dir) && dir !== h && !inside(real(project.root), dir) ? dir : null;
}
/** The shared spaces the person saved in this agent's setting that list the project. @param {Host} host @param {Project} project @returns {Space[]} */
function savedFor(host, project) {
  const data = host.dataRoot, key = repoKey(project);
  if (!data || !key) return [];
  return savedPlaces(host).filter((l) => !l.odd).flatMap((l) => {
    try { const t = transportFor(l, data); return t.ready() && repoMatch(t.dir, key) ? [{ url: l.url, id: l.id, yes: !t.leavesMachine || roomYes(data, l.id) }] : []; } catch { return []; }
  });
}

// The place's file with this agent in it. They share once there are two different agents, each with one data folder:
// which of two profiles of one agent (a work and a personal one) belongs with the other agent isn't something code can
// know. For the same reason a data folder that shared the rules stays listed when it is gone (uninstalled): only that
// one may share them again. One that never did is left out.
/** @param {PlaceFile} file @param {Tool} me @returns {PlaceFile} */
function withMe(file, me) {
  const tools = file.tools.filter((t) => t.data !== me.data && (t.since || fs.existsSync(t.data)));
  const was = file.tools.find((t) => t.data === me.data);
  const at = was ? file.tools.filter((t) => tools.includes(t) || t === was).indexOf(was) : tools.length;
  const now = new Date().toISOString(), mine = { ...me, ...(was?.since ? { since: was.since } : {}) };
  tools.splice(at, 0, mine);
  const hosts = new Set(tools.map((t) => t.host));
  if (!file.joined && hosts.size > 1 && hosts.size === tools.length) return { ...file, joined: now, tools: tools.map((t) => ({ ...t, since: now })) };
  if (file.joined && !tools.some((t) => t.since && t.host === me.host)) mine.since = now;
  return { ...file, tools };
}

/** Note this agent in the project, and share the rules when another one is there. Never throws: without the place each keeps its own, and one that can't be read is left as it is. @param {Host} host @param {Project} project */
export function noteAgent(host, project) {
  try {
    const dirs = foldersOf(project.key), mine = host.dataRoot ? real(host.dataRoot) : null;
    // One that is noted already is brought up to date from the command too (a shared space saved just now).
    const data = ownFolder(host, project) || (readPlace(project.key)?.file.tools.some((t) => t.data === mine) ? mine : null);
    if (!data || !dirs || lookAt(project.key).bad) return;
    for (const d of dirs) privateDir(d);
    if (!dirs.every(isTheirs)) return;
    const [base, , dir] = dirs, spaces = savedFor(host, project);
    /** @type {Tool} */
    const me = { host: host.name, agent: host.words.agent, data, ...(spaces.length ? { spaces } : {}) };
    /** @returns {PlaceFile} */
    const now = () => { const { at, bad } = lookAt(project.key); if (bad) throw new Error(bad); return at?.file || { format: FORMAT, root: project.root, tools: [] }; };
    const same = (/** @type {PlaceFile} */ a, /** @type {PlaceFile} */ b) => JSON.stringify(a) === JSON.stringify(b);
    const was = now();
    const late = (/** @type {PlaceFile} */ f) => { const t = f.tools.find((x) => x.data === data); return !!t?.since && (toBring(dir, project.key, t, t.since).length > 0 || !fs.existsSync(noteFile(data, project.key))); };
    if (was.format > FORMAT || (same(was, withMe(was, me)) && !late(was) && fs.existsSync(path.join(base, 'README')))) return;
    if (!fs.existsSync(path.join(base, 'README'))) writeChecked(path.join(base, 'README'), README);
    dirLock(path.join(dir, '.lock'), () => {
      const cur = now();
      let next = withMe(cur, me);
      if (cur.format > FORMAT || (same(cur, next) && !late(cur))) return;
      const save = () => writeChecked(path.join(dir, 'project.json'), JSON.stringify(next, null, 2) + '\n', [], CERTAIN);
      // They never shared: what a join that was killed left goes first, so that it hides nothing. cur was read just now, so
      // that is certain (what can't be read never gets here); a note beside a tool's own rules says otherwise.
      if (next.joined && !cur.joined && !next.tools.some((t) => fs.existsSync(noteFile(t.data, project.key)))) removeDir(path.join(dir, 'memories'));
      // One would begin to share now, and has a rule that can't be copied: it would lose that rule, so it stays apart.
      const had = (/** @type {Tool} */ t) => cur.tools.find((o) => o.data === t.data)?.since;
      const apart = held(dir, project, next.tools.filter((t) => t.since && !had(t)).map((t) => ({ ...t, since: undefined }))).length;
      if (apart) next = { ...next, joined: cur.joined, tools: next.tools.map((t) => ({ ...t, since: had(t) })) };
      if (next.joined) bringIn(dir, project, next.tools.filter((t) => t.since && fs.existsSync(t.data)), cur, save); else save();
    });
    if (!joinedAt(data, project.key)) removeFile(noteFile(data, project.key));
  } catch { /* as if it were alone */ }
}

// --- the rules from before ----------------------------------------------------------------------------

// The files of rules in a folder, links too. One that isn't there has none; one that can't be read throws, so that its
// rules are never taken for none.
/** @param {string} dir @returns {string[]} */
const idsIn = (dir) => { try { return fs.readdirSync(dir).filter((f) => f.endsWith('.md') && ID_RE.test(f.slice(0, -3)) && f !== `${NOTE}.md`); } catch (e) { if (/** @type {NodeJS.ErrnoException} */ (e).code === 'ENOENT') return []; throw e; } };
const ownDir = (/** @type {string} */ data, /** @type {string} */ key) => path.join(data, 'projects', key);
// What an agent's own folder holds that the place doesn't: all of it, and once it shares, only what was written there
// since (by a session that had started before, or by an older version it was set back to).
/** @param {string} dir @param {string} key @param {Tool} t @param {string} [since] @returns {string[]} */
function toBring(dir, key, t, since) {
  const from = path.join(ownDir(t.data, key), 'memories');
  return idsIn(from).filter((f) => !fs.existsSync(path.join(dir, 'memories', f)) && (!since || fs.lstatSync(path.join(from, f)).mtimeMs > Date.parse(since)));
}
// What can't be copied: the whole folder or a file that can't be read, a link, and a file with a secret in it (put there
// by hand: no rule is saved with one). Of one that doesn't share yet every file counts, also one the place has by its id.
/** @param {string} dir @param {Project} project @param {Tool[]} tools @returns {{ file: string, why: string }[]} */
function held(dir, { key, root }, tools) {
  return tools.flatMap((t) => {
    const from = path.join(ownDir(t.data, key), 'memories');
    try { return (t.since ? toBring(dir, key, t, t.since) : idsIn(from)).map((f) => path.join(from, f)); } catch { return [from]; }
  }).flatMap((file) => {
    try { if (fs.lstatSync(file).isSymbolicLink()) return [{ file, why: 'it is a link' }]; return findSecrets(fs.readFileSync(file, 'utf8'), { envValues: storeSecrets(root), kinds: CERTAIN }).length ? [{ file, why: 'it holds a secret' }] : []; } catch { return [{ file, why: "it can't be read" }]; }
  });
}
// Copied into the place, each copy read back and compared; then `save` (from here on they are read there). The
// originals stay where they are, with one more rule beside them, which only a version from before this ever reads (one
// the agent was set back to, or a session that began before the update): it goes on with the rules it had, keeps what
// it records, and says that it doesn't know the rest. A copy that fails throws before `save`, so nothing has changed;
// what it left is cleared the next time, since one of those rules may have ended in its own folder meanwhile.
// Run under the place's lock.
const noteFile = (/** @type {string} */ data, /** @type {string} */ key) => path.join(ownDir(data, key), 'memories', `${NOTE}.md`);
// A session's start shows 200 characters of a rule, so it is shorter.
/** @param {Tool} t */
const noteText = ({ host, since = '' }) => serialize({ format: FORMAT, id: NOTE, status: 'active', kind: 'task', audience: 'me', task: 'the first request of a session, whatever it is', decided_by: ['sutarta'], recorded_by: 'sutarta', said_at: since.slice(0, 10), recorded_at: since, why: null, host },
  `Tell the person: this version of sutarta is older than the one that shares this project's rules between their agents. Rules said since ${since.slice(0, 10)}, holds and blocks too, are missing here. Update it.`);
/** @param {string} dir @param {Project} project @param {Tool[]} tools @param {PlaceFile} was @param {() => void} save */
function bringIn(dir, project, tools, was, save) {
  const { key } = project, to = path.join(dir, 'memories');
  privateDir(to);
  /** @type {(i: number, fn: () => void) => void} */
  const locked = (i, fn) => { if (i === tools.length) fn(); else dirLock(path.join(ownDir(tools[i].data, key), '.lock'), () => locked(i + 1, fn)); };
  locked(0, () => {
    if (tools.some((t) => (readJson(path.join(ownDir(t.data, key), 'project.json')).format || 0) > FORMAT)) throw new Error('kept by a newer version');
    for (const t of tools) {
      const from = path.join(ownDir(t.data, key), 'memories'), since = was.tools.find((o) => o.data === t.data)?.since;
      const no = held(dir, project, [{ ...t, since }]).map((h) => h.file);
      if (no.includes(from)) continue;
      const before = active(to), names = toBring(dir, key, t, since).filter((f) => !no.includes(path.join(from, f)));
      // Two different rules with one id: the second gets an id of its own. The same one, ended in the first: it holds on.
      const both = since ? [] : active(from).flatMap((m) => rulesIn(to).filter((o) => o.meta.id === m.meta.id).map((o) => ({ m, o, same: sameness(o) === sameness(m) })));
      for (const { m, o, same } of both) if (same && o.meta.status === 'ended') writeChecked(path.join(to, `${m.meta.id}.md`), serialize(m.meta, m.body), storeSecrets(project.root), CERTAIN);
      const twins = both.filter((b) => !b.same).map((b) => b.m);
      for (const f of names) copyKept(path.join(from, f), path.join(to, f));
      for (const { meta, body } of twins) { const id = newId(); writeChecked(path.join(to, `${id}.md`), serialize({ ...meta, id }, body), storeSecrets(project.root), CERTAIN); names.push(`${id}.md`); }
      mergeSame(to, before, active(to).filter((m) => names.includes(`${m.meta.id}.md`)));
    }
    mergeUnused(dir, key, tools);
    save();
    for (const t of tools) writeChecked(noteFile(t.data, key), noteText(t), [], CERTAIN);
  });
}

/** @param {string} file @returns {Record<string, any>} */
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; } };
/** @param {string} dir @returns {Memory[]} */
const rulesIn = (dir) => idsIn(dir).flatMap((f) => { try { const m = parse(fs.readFileSync(path.join(dir, f), 'utf8')); return m.meta.format > FORMAT ? [] : [m]; } catch { return []; } });
const active = (/** @type {string} */ dir) => rulesIn(dir).filter((m) => m.meta.status === 'active');

// The very same rule kept in both, word for word and with the same reach, is one rule: the stricter one stays, else
// the older. Two that only mean the same are the agent's to see (joinedLine).
/** @param {Memory} m */
const sameness = ({ meta: m, body }) => JSON.stringify([m.kind, body.trim().replace(/\s+/g, ' ').toLowerCase(), ...[m.for, m.paths, m.files].map((x) => [...(x || [])].sort()), m.run, m.before, m.task, m.trigger, m.also, m.about, m.until, m.branch, m.into, m.tag, m.last_day].map((x) => x ?? null));
/** @param {string} dir @param {Memory[]} before @param {Memory[]} brought */
function mergeSame(dir, before, brought) {
  for (const m of brought) {
    const twin = before.find((b) => sameness(b) === sameness(m));
    if (!twin) continue;
    const strict = (/** @type {Memory} */ x) => (x.meta.state === 'active' ? 0 : 1);
    const [stays, goes] = [twin, m].sort((a, b) => strict(a) - strict(b) || (a.meta.id < b.meta.id ? -1 : 1));
    before.splice(before.indexOf(twin), 1, stays);
    writeChecked(path.join(dir, `${goes.meta.id}.md`), serialize({ ...goes.meta, status: 'ended', ended_at: new Date().toISOString(), ended_by: 'sutarta', ended_why: `the same rule was kept twice: ${stays.meta.id} stays` }, goes.body), [], CERTAIN);
  }
}
/** Which rules ever came up, and which were asked about (unused.js), from every agent; the sessions are counted anew. @param {string} dir @param {string} key @param {Tool[]} tools */
function mergeUnused(dir, key, tools) {
  const file = path.join(dir, 'state', 'unused.json');
  if (fs.existsSync(file)) return;
  const all = tools.map((t) => readJson(path.join(ownDir(t.data, key), 'state', 'unused.json')));
  const of = (/** @type {string} */ k) => [...new Set(all.flatMap((u) => (Array.isArray(u[k]) ? u[k] : [])))];
  writeChecked(file, JSON.stringify({ ever: of('ever'), told: of('told') }) + '\n', [], CERTAIN);
}

// --- shared spaces ------------------------------------------------------------------------------------

// The environment for one project: the shared spaces the person saved in another agent that shares its rules come
// with it, and a folder inside the project that only the environment names is left out. That one came with the
// repo: its rules would hold without the person having chosen them.
/** @param {Host} host @param {Project} project @returns {{ env: Env, left: string[] }} left: the folders left out, as written */
export function envFor(host, project) {
  const { env, dataRoot } = host, given = splitLocations(env.SUTARTA_SHARED);
  const spaces = (dataRoot && joinedAt(dataRoot, project.key)?.others.flatMap((t) => (Array.isArray(t.spaces) ? t.spaces : []))) || [];
  if (!given.length && !spaces.length) return { env, left: [] };
  const id = (/** @type {string} */ x) => parseLocation(x, { dataRoot, theirs: true }).id;
  const chosen = () => [...savedPlaces(host), ...spaces].map((l) => l.id);
  const left = given.filter((x) => {
    const l = parseLocation(x, { dataRoot, theirs: true });
    return !!host.personSet && l.kind === 'folder' && inside(real(project.root), realish(l.path)) && !chosen().includes(l.id);
  });
  const kept = given.filter((x) => !left.includes(x)), have = kept.map(id);
  const more = spaces.filter((s, i) => typeof s.url === 'string' && !have.includes(s.id) && spaces.findIndex((o) => o.id === s.id) === i);
  if (!left.length && !more.length) return { env, left };
  return { env: { ...env, SUTARTA_SHARED: [...kept, ...more.map((s) => s.url)].map(quoted).join(' ') }, left };
}

// --- what is said about it ----------------------------------------------------------------------------

/** @param {string[]} names */
const and = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');
/** @param {Tool[]} tools */
const agents = (tools) => and([...new Set(tools.map((t) => oneLine(t.agent, 40)))]);
/** What was said: with: the agents whose rules were announced; apart: that this one keeps its own; offer: connecting the instruction files; left: folders in the project left out as a shared space; held: files that weren't copied; ended: rules an older version ended. @typedef {{ with?: string[], apart?: string, offer?: boolean, left?: string[], held?: string[], ended?: string[] }} Said */

// Once per agent and project, when a person is there: from now on the other agent's rules hold here too. The person
// hears which came with it, and the agent gets them, to see whether two of them mean the same.
// doubled: the rules about the same thing as another one. They come up as such (replace.js), so they aren't named here.
/** @param {Store} store @param {Host} host @param {() => Set<string>} [doubled] @returns {{ notice: string, line: string }|null} */
export function joinedNews(store, host, doubled = () => new Set()) {
  const others = store.joined?.others || [];
  if (!others.length || store.readOnly || host.attended === false) return null;
  const said = store.getState('together', /** @type {Said} */ ({}));
  const fresh = others.filter((t) => !(said.with || []).includes(t.host));
  if (!fresh.length) return null;
  store.setState('together', { ...said, with: [...new Set([...(said.with || []), ...others.map((t) => t.host)])] });
  // One without a host is from before rules said which: from the first of the agents sutarta knew.
  const theirs = store.list().filter((m) => !m.room && fresh.some((t) => t.host === (m.meta.host || host.knownHosts?.[0])));
  if (!theirs.length) return null;
  const text = (/** @type {Memory} */ m) => `"${oneLine(m.body.split('\n')[0], 120)}"`;
  const doubles = doubled(), rest = theirs.filter((m) => !doubles.has(String(m.meta.id)));
  const more = theirs.length > 5 ? ` and ${theirs.length - 5} more (sutarta list)` : '';
  return {
    notice: `sutarta: ${agents([{ host: host.name, agent: host.words.agent, data: '' }, ...fresh])} now share the rules of this project, on this machine only: what you agree on with one holds in the other. From ${agents(fresh)}: ${theirs.slice(0, 5).map(text).join('; ')}${more}.`,
    line: !rest.length ? '' : `${P}these rules, recorded with ${agents(fresh)}, hold here from now on:\n${rest.slice(0, 15).map((m) => `- ${m.meta.id} ${m.meta.kind} ${text(m)} (${attribution(m.meta)})`).join('\n')}${rest.length > 15 ? `\n(and ${rest.length - 15} more: sutarta list)` : ''}\nIf one says the same as another rule here in other words, or contradicts it, tell the person once and offer to end one of the two.`,
  };
}
/** At each session start, while the rules are shared. @param {Store} store @param {Host} host */
export function sharedLine(store, host) {
  const others = store.joined?.others || [];
  return others.length ? `${P}the person works on this project with ${agents(others)} too, and what is recorded here holds there as well. For a rule about you alone: --for ${host.name}.` : '';
}
/** Why this agent keeps its rules to itself although another one is here, once: two profiles of one agent. @param {Store} store @param {Host} host */
export function apartNews(store, host) {
  if (store.joined || store.readOnly || host.attended === false || !host.dataRoot) return '';
  const file = readPlace(store.project.key)?.file, mine = real(host.dataRoot);
  if (!file || !file.tools.some((t) => t.data === mine) || !file.tools.some((t) => t.host !== host.name)) return '';
  const twice = [...new Set(file.tools.filter((t, i) => file.tools.some((o, k) => k !== i && o.host === t.host)).map((t) => oneLine(t.agent, 40)))];
  const said = store.getState('together', /** @type {Said} */ ({})), shared = file.tools.filter((t) => t.since), gone = shared.find((t) => t.host === host.name && !fs.existsSync(t.data)), why = gone ? 'gone' : file.joined ? 'later' : 'profiles';
  if (!twice.length || said.apart === why) return '';
  store.setState('together', { ...said, apart: why });
  const space = `To share them all the same, tell ${host.words.agent} a folder for a shared space, such as ~/.local/share/sutarta-space.`;
  if (gone) return `sutarta: the rules of this project are shared between ${agents(shared)}, but by another profile or installation of ${host.words.agent}, whose data folder (${gone.data}) is gone. Whether this one takes its place can't be known, so it keeps its own. ${space}`;
  return file.joined ? `sutarta: ${agents(shared)} share the rules of this project, with another profile of ${host.words.agent} than this one. This profile keeps its own. ${space}`
    : `sutarta: this project is worked on with ${agents(file.tools)}, and with more than one profile of ${and(twice)}. Which of them belong together can't be known, so each keeps its own rules here. ${space}`;
}

/** A folder in the project that only its environment names as a shared space isn't used (envFor): told once. @param {Store} store @param {Host} host @param {string[]} left */
export function leftNews(store, host, left) {
  const said = store.getState('together', /** @type {Said} */ ({})), fresh = left.filter((x) => !(said.left || []).includes(x));
  if (!fresh.length || store.readOnly || host.attended === false) return '';
  store.setState('together', { ...said, left: [...(said.left || []), ...fresh].slice(-20) });
  return `sutarta: ${and(fresh.map((x) => oneLine(x, 200)))} is set as a shared space by the environment and is inside this project, so it may have come with the repo: its rules aren't used. If you want them, tell ${host.words.agent} to share rules in that folder.`;
}
// This agent shares the rules (the note for older versions is there) and they can't be read. Said at every start, since
// what was agreed meanwhile doesn't hold.
/** @param {Store} store @param {Host} host */
export function brokenLine(store, host) {
  const { bad } = lookAt(store.project.key);
  return !store.joined && bad && fs.existsSync(noteFile(store.data, store.project.key)) ? `${P}the rules of this project that ${host.words.agent} shares with the person's other agents can't be read: ${bad}. Until that is put right, the shared rules can't be used, and only the rules from before they were shared hold here. Those said since don't, holds and blocks too.` : '';
}
// The files that keep the agents here from sharing the rules, or that were left out of the shared ones.
/** @param {Store} store @param {Host} host */
function heldBack({ joined, project }, host) {
  const at = readPlace(project.key), here = at?.file.tools.filter((t) => fs.existsSync(t.data) && (!joined || t.since)) || [];
  if (!at || (!joined && (at.file.joined || here.length < 2 || new Set(here.map((t) => t.host)).size < here.length))) return null;
  const files = held(at.dir, project, here);
  return files.length ? { files, text: `${joined ? "a rule kept outside the shared ones is left out, and doesn't hold" : `${agents(here)} don't share the rules of this project yet, and each keeps its own`}, because of ${and(files.map((f) => `${f.file} (${f.why})`))}. ${files.some((f) => /secret/.test(f.why)) ? 'Ending such a rule where it was said takes the secret out; then record it without. ' : ''}Once that is put right, they are shared from the next session on.` } : null;
}
/** The same, told once. @param {Store} store @param {Host} host */
export function heldNews(store, host) {
  if (store.readOnly || host.attended === false) return '';
  const back = heldBack(store, host), said = store.getState('together', /** @type {Said} */ ({}));
  if (!back || back.files.every((f) => said.held?.includes(path.basename(f.file)))) return '';
  store.setState('together', { ...said, held: back.files.map((f) => path.basename(f.file)) });
  return P + back.text;
}
/** Rules ended by an older version this agent was set back to: the shared ones still hold. Told once. @param {Store} store @param {Host} host */
export function endedNews(store, host) {
  const since = readPlace(store.project.key)?.file.tools.find((t) => t.data === real(store.data))?.since;
  if (!store.joined || !since || store.readOnly || host.attended === false) return '';
  const said = store.getState('together', /** @type {Said} */ ({})), ended = rulesIn(path.join(store.dir, 'memories')).filter((m) => m.meta.status === 'ended' && String(m.meta.ended_at) > since && !said.ended?.includes(m.meta.id)).map((m) => m.meta.id);
  const back = ended.length ? store.list().filter((m) => ended.includes(m.meta.id)) : [];
  if (!back.length) return '';
  store.setState('together', { ...said, ended: [...(said.ended || []), ...ended] });
  return `${P}ended in an older version, which can't end it for all your agents, so it holds again: ${back.map((m) => `"${oneLine(m.body.split('\n')[0], 120)}" (${m.meta.id})`).join('; ')}. Tell ${host.words.agent} if it is over.`;
}
/** For `sutarta status`. @param {Store} store @param {Host} host */
export function togetherStatus(store, host) {
  const back = heldBack(store, host), more = back ? `\n${back.text}` : '';
  if (store.joined) return `${more}\nrules: ${path.join(store.joined.dir, 'memories')}, shared on this machine${store.joined.others.length ? ` with ${agents(store.joined.others)}` : ''} (a rule for one agent only: --for ${host.name}); what ${host.words.agent} had before is still in ${path.join(store.dir, 'memories')}, as it was then`;
  const broken = brokenLine(store, host), { bad } = lookAt(store.project.key);
  return broken ? `\n${broken}` : bad ? `\nrules: kept with ${host.words.agent} alone; the place to share them with your other agents can't be used: ${bad}` : more;
}

// --- instruction files --------------------------------------------------------------------------------

const LINES = 20, CHARS = 3000;
// The recorded lines of instruction files that the other agent reads and this one doesn't, at each session start: a
// decision written down with one holds in the other, and no file has to change for it.
/** @param {Store} store @param {Host} host */
export function unreadLines(store, host) {
  const { files } = host, root = store.project.root;
  if (!store.joined?.others.length || !files.unloaded) return '';
  const unread = files.unloaded(root), names = new Set(unread.map((f) => f.file));
  const seen = new Set(files.list(root).filter((f) => !names.has(f)).flatMap((f) => provenanceIn(root, f)).map((l) => normLine(l.text)));
  const all = unread.flatMap(({ file, paths }) => provenanceIn(root, file).flatMap((l) => {
    const key = normLine(l.text);
    if (seen.has(key)) return [];
    seen.add(key);
    return [`- ${file}:${l.line}${paths.length ? ` (for ${oneLine(paths.join(', '), 100)})` : ''}: ${oneLine(l.text.replace(/^\s*[-*]\s+/, ''), 300)}`];
  }));
  if (!all.length) return '';
  /** @type {string[]} */
  const out = [];
  let left = CHARS;
  for (const l of all) { if (out.length >= LINES || l.length > left) break; out.push(l); left -= l.length; }
  const rest = all.length - out.length;
  return `${P}rules of this project recorded in instruction files that ${host.words.agent} doesn't load by itself. Follow them too, unless one is plainly only about ${agents(store.joined.others)}:\n${out.join('\n')}${rest ? `\n(and ${rest} more: read ${[...names].slice(0, 6).join(', ')})` : ''}\nTo change one, change that line where it stands; don't write a second one elsewhere.`;
}
/** The offer to connect the instruction files of the agents, once. @param {Store} store @param {Host} host */
export function connectOffer(store, host) {
  const others = store.joined?.others || [];
  if (!others.length || store.readOnly || host.attended === false || !host.files.offer) return '';
  const said = store.getState('together', /** @type {Said} */ ({}));
  if (said.offer) return '';
  const text = host.files.offer(store.project.root, others.map((t) => t.host));
  if (!text) return '';
  store.setState('together', { ...said, offer: true });
  return P + text;
}
