// @ts-check
// A made-up agent CLI with only what an adapter must provide (docs/adapters.md): every required member
// of core/host.js, and no optional one. The type check fails when it lacks one, drivers.test.mjs when it
// has one too many. It reads AGENTS.md, one per folder. It can refuse a call, and can't ask the person
// unless a test says so (run.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { dataFolder, ownEnv } from '../../../adapters/index.js';

/** @import { Env, FileKind, Host, HostFiles } from '../../../core/host.js' */

const NAME = 'fake', MAIN = 'AGENTS.md';
const real = (/** @type {string} */ f) => { try { return fs.realpathSync(f); } catch { return f; } };

/** @type {(rel: string) => FileKind} */
const kind = (rel) => (/(^|\/)\.env(\.[^/]+)?$/.test(rel) ? 'env' : rel === MAIN ? 'always' : path.basename(rel) === MAIN ? 'scoped' : 'other');

/** @param {string} root @returns {string[]} */
function list(root) {
  const skip = /(^|\/)(node_modules|\.git)(\/|$)/;
  return fs.readdirSync(root, { recursive: true }).map(String).filter((f) => path.basename(f) === MAIN && !skip.test(f)).sort();
}

/** @type {HostFiles} */
const files = {
  list,
  kind,
  main: () => MAIN,
  folderFile(root, glob) {
    const file = path.posix.join(glob.replace(/\/?\*.*$/, ''), MAIN);
    return { file, isNew: !fs.existsSync(path.join(root, file)) };
  },
  folderBody: (glob, line) => `${line}\n`,
  ownDirs: [],
  longLines: 300,
};

/** @type {Host['words']} */
const words = {
  remember: 'remember command',
  agent: 'the agent',
  title: 'sutarta: project memory for the fake agent',
  mainLine: `an ${MAIN} line`,
  agentMemory: "the agent's memory",
  keptElsewhere: MAIN,
  editOnce: 'one edit',
  editLine: 'one edit of the old line',
  create: 'as a new file',
  longFile: (n) => `keep it under ${n} lines`,
  noData: 'the data folder is unknown',
  teamOff: 'Ask the person which folder or git URL to share rules in.',
  statsOn: () => 'set SUTARTA_STATS=on.',
  setByHand: (where) => `Tell the person to set SUTARTA_SHARED to ${where}.`,
  setStats: (on) => `set SUTARTA_STATS=${on ? 'on' : 'off'}.`,
};

/** @param {{ env: Env }} from @returns {Host} */
export function createHost({ env: given }) {
  const env = ownEnv(given, NAME), data = dataFolder(env, NAME) || env.FAKE_DATA || null;
  return {
    name: NAME,
    dataRoot: data,
    env,
    files,
    writeKind(abs, root) {
      const rel = path.relative(real(root), abs);
      return rel.startsWith('..') || path.isAbsolute(rel) ? 'outside' : kind(rel);
    },
    agentId: given.PASEO_AGENT_ID,
    isAgentMemory: () => false,
    memoryIndex: '',
    knowledgeFiles: (root) => list(root).map((f) => path.join(root, f)),
    writesKnowledge: /(?:>>?|\btee\b|\bsed\s+-i\S*|\bcp\b|\bmv\b)[^|;&]*AGENTS\.md/,
    heard: () => null, // it can't look up what the person said
    // What the sutarta command gets in the agent's shell: this CLI hands it over in a file.
    handOff({ project, sessionId }) {
      fs.writeFileSync(String(env.FAKE_HANDOFF), JSON.stringify({ SUTARTA_HOST: NAME, SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: project.root, SUTARTA_SESSION: sessionId, SUTARTA_SHARED: env.SUTARTA_SHARED || '' }));
    },
    words,
  };
}
