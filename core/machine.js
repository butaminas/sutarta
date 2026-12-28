// @ts-check
// The place on this machine for the rules of a project the person works on with more than one agent. Read here;
// written by together.js and the store.
//
//   <base>/projects/<key>/project.json    which agents were seen in the project (each with its data folder), and
//                                         since when they share its rules
//   <base>/projects/<key>/memories/       the rules, once they do, in the same files as in a data folder
//   <base>/projects/<key>/state/          when each rule last came up, in any of them
//
// base follows from the system's own record of who is logged in, never from a variable or a setting: those a cloned
// repo can bring. Only folders that are the person's and that nobody else can write to are read.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** A shared space the person saved in one agent, for the others. yes: what is kept there may leave the machine. @typedef {{ url: string, id: string, yes: boolean }} Space */
/** An agent seen in a project. agent: what the person calls it; data: its data folder; since: it shares the rules from then on. @typedef {{ host: string, agent: string, data: string, spaces?: Space[], since?: string }} Tool */
/** @typedef {{ format: number, root: string, tools: Tool[], joined?: string }} PlaceFile */
/** The rules of a project as the agents share them, seen from one of them. others: the other agents that are still installed. @typedef {{ dir: string, format: number, others: Tool[] }} Joined */

/** @param {string} p */
export const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
/** @param {string} dir @param {string} p */
export const inside = (dir, p) => p === dir || p.startsWith(dir + path.sep);

/** The person's home folder, whatever $HOME says. @returns {string|null} */
export function home() { try { return fs.realpathSync(os.userInfo().homedir); } catch { return null; } }
/** @returns {string|null} */
export function base() {
  const h = home();
  if (!h || typeof process.getuid !== 'function') return null;
  return path.join(h, process.platform === 'darwin' ? 'Library/Application Support/sutarta' : '.local/share/sutarta');
}
/** The folders down to a project's, outermost first. @param {string} key @returns {string[]|null} */
export function foldersOf(key) {
  const b = base();
  return b && /^[0-9a-f]{16}$/.test(key) ? [b, path.join(b, 'projects'), path.join(b, 'projects', key)] : null;
}
/** A real folder of the person's own that nobody else can write to. @param {string} dir */
export function isTheirs(dir) {
  try { const s = fs.lstatSync(dir); return s.isDirectory() && s.uid === process.getuid?.() && !(s.mode & 0o022); } catch { return false; }
}

// The id of the rule left beside an agent's own rules from before they were shared, for versions that don't know the
// place (together.js). One that does never shows it.
export const NOTE = '20261224-00000000';

/** @param {unknown} t @returns {t is Tool} */
const isTool = (t) => { const x = /** @type {Partial<Tool>|null} */ (t); return !!x && typeof x === 'object' && /^[a-z0-9-]{1,32}$/.test(String(x.host)) && typeof x.agent === 'string' && typeof x.data === 'string' && path.isAbsolute(x.data); };
// What the place says of a project (at), or why that can't be known (bad). Neither: nothing is there yet. The two are
// kept apart because what can't be read is never written over, and never taken for a project that shares nothing.
/** @param {string} key @returns {{ at?: { dir: string, file: PlaceFile }, bad?: string }} */
export function lookAt(key) {
  const dirs = foldersOf(key);
  if (!dirs) return {};
  let at = '';
  try {
    for (at of dirs) {
      fs.lstatSync(at);
      if (!isTheirs(at)) return { bad: `${at} has to be a folder of yours, no link, that nobody else can write to` };
    }
    if (!fs.readdirSync(at).some((f) => f === 'project.json' || f === 'memories')) return {};
    at = path.join(at, 'project.json');
    const file = JSON.parse(fs.readFileSync(at, 'utf8'));
    if (file && Array.isArray(file.tools)) return { at: { dir: dirs[2], file: { ...file, format: Number(file.format) || 1, tools: file.tools.filter(isTool) } } };
  } catch (e) { if (/** @type {NodeJS.ErrnoException} */ (e).code === 'ENOENT' && dirs.includes(at)) return {}; }
  return { bad: `${at} is damaged, missing or closed to you` };
}
/** @param {string} key */
export const readPlace = (key) => lookAt(key).at || null;
/** @type {{ of: string|null, list: string[] }|null} */
let folders = null; // one hook asks several times, and each project has a file of its own to read
/** The data folders of the person's agents, as every project here lists them: no agent changes another's. @returns {string[]} */
export function dataFolders() {
  const of = base();
  if (folders?.of !== of) folders = { of, list: listed(of) };
  return folders.list;
}
/** @param {string|null} of @returns {string[]} */
function listed(of) {
  try { return [...new Set(fs.readdirSync(path.join(of || '', 'projects')).flatMap((k) => readPlace(k)?.file.tools.map((t) => t.data) || []))]; } catch { return []; }
}
/** The shared rules of this project, when the agent with this data folder is one of those that share them. @param {string} data @param {string} key @returns {Joined|null} */
export function joinedAt(data, key) {
  const at = readPlace(key);
  if (!at || !at.file.joined) return null;
  const mine = real(data), members = at.file.tools.filter((t) => t.since);
  return members.some((t) => t.data === mine) ? { dir: at.dir, format: at.file.format, others: members.filter((t) => t.data !== mine && fs.existsSync(t.data)) } : null;
}
