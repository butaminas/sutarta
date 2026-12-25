// @ts-check
// The Codex host (core/host.js describes the shape). Built per hook event, and by the sutarta command from what
// command.js or the person's own command line gives it (SUTARTA_*).
//
// Codex has no way for a hook to put a question to the person (an `ask` lets the call run), and it doesn't say who
// sent a message: `codex exec resume <session> "yes"`, run by the agent, looks like the person's own. So nothing
// typed in a session counts as their yes: `asks` and `texts` are left out, and core refuses with the command for
// their own terminal (docs/design/codex-adapter.md).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSettings, saveSettings } from '../../core/store.js';
import { KNOWN_HOSTS, dataFolder, ownEnv } from '../index.js';
import { agentFolders, guardOthers } from '../others.js';
import { guardOff } from './off.js';
import { files, folderRules, isMemory, scoped, writeKind, WRITES_KNOWLEDGE } from './files.js';
import { headless, heardWords } from './transcript.js';

/** @import { Env, Host } from '../../core/host.js' */

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pluginVersion = () => { try { return String(JSON.parse(fs.readFileSync(path.join(PLUGIN, '.codex-plugin/plugin.json'), 'utf8')).version || ''); } catch { return ''; } };
export const NAME = 'codex';

/** Core's settings: what the person saved with the sutarta command comes before their environment. @param {Env} env @param {string|null} data @param {string|null} transcriptPath @returns {Env} */
function coreEnv(env, data, transcriptPath) {
  const saved = (data && readSettings(data)) || {}, out = { ...env };
  if (saved.shared_space) out.SUTARTA_SHARED = saved.shared_space;
  if (typeof saved.usage_stats === 'boolean') out.SUTARTA_STATS = saved.usage_stats ? 'on' : 'off';
  if (transcriptPath) out.SUTARTA_TRANSCRIPT = transcriptPath;
  return out;
}

/** @type {Host['words']} */
const words = {
  remember: 'sutarta:remember skill',
  agent: 'Codex',
  title: 'sutarta: project memory for Codex (experimental)',
  mainLine: 'an AGENTS.md line',
  agentMemory: "Codex's memories",
  keptElsewhere: "AGENTS.md or Codex's memories",
  editOnce: 'one apply_patch (- the old line, + the new one)',
  editLine: 'one apply_patch that takes out the old line',
  create: 'with apply_patch',
  longFile: () => "Codex reads only the first 32 KB of a project's AGENTS.md files",
  noData: 'the plugin data folder is unknown (run it inside a Codex session with the plugin on)',
  teamOff: 'Ask the person which folder or git URL their repos should share rules in, then run: sutarta shared use <it>. It gives you the command they run themselves.',
  statsOn: 'the person runs sutarta stats on in their own terminal',
  setByHand: (where) => `Tell the person to run "sutarta shared use ${where}" in their own terminal.`,
  setStats: (on) => `run "sutarta stats ${on ? 'on' : 'off'}" in their own terminal`,
};

// Set by command.js in front of a call that stays in the sandbox, and emptied for the one the hook runs itself outside
// it. CODEX_TOOL_CALL_ID can't say which it is: the hook has it too when Codex was started from an agent's shell.
/** @param {string|undefined} mark @returns {Host['words']['inSandbox']} */
const inSandbox = (mark) => (mark === 'again' || mark === 'theirs' ? {
  where: "Codex's sandbox",
  again: mark === 'again' ? "Run the same sutarta command again as a call of its own, on one line, with each text in single quotes ('\\'' for one inside): sutarta then runs it outside the sandbox." : '',
} : undefined);

/** @param {{ env?: Env, transcriptPath?: string|null }} [from] @returns {Host} */
export function createHost({ env: given = process.env, transcriptPath = null } = {}) {
  const env = ownEnv(given, NAME), data = dataFolder(env, NAME) || env.PLUGIN_DATA || null;
  const home = env.CODEX_HOME || path.join(os.homedir(), '.codex');
  return {
    name: NAME,
    knownHosts: KNOWN_HOSTS,
    dataRoot: data,
    givenData: (env.PLUGIN_DATA && data === env.PLUGIN_DATA && data) || null,
    env: coreEnv(env, data, transcriptPath),
    attended: !headless(transcriptPath),
    agentCommit: /^\s*Co-Authored-By:.*(?:\bCodex\b|@openai\.com)/im,
    pluginDir: PLUGIN,
    version: pluginVersion(),
    files,
    writeKind: (abs, root) => writeKind(home, abs, root),
    isAgentMemory: (abs) => isMemory(home, abs),
    memoryIndex: 'MEMORY.md',
    knowledgeFiles: (root) => files.list(root).map((f) => path.join(root, f)),
    writesKnowledge: WRITES_KNOWLEDGE,
    ownEnv: /^(?:CODEX|PLUGIN)_/i,
    folderRules,
    scoped,
    personSet: () => { const s = data ? readSettings(data) : null; return s && (s.shared_space || ''); },
    saveShared: (value) => saveSettings(data, { shared_space: value }),
    saveStats: (on) => saveSettings(data, { usage_stats: on }),
    // Codex gives every command of the agent this variable, and a command the person types none: a call that touches
    // it could pass for theirs.
    guardSetting: (call, cwd) => (/\bCODEX_TOOL_CALL_ID\b/.test(call.command || '') ? "sutarta: CODEX_TOOL_CALL_ID says that a command is yours and not the person's, so no call may name it. Nothing ran." : guardOff(call, { cwd, home, plugin: PLUGIN }) || guardOthers(call, cwd, env)),
    agentFolders: () => agentFolders(env),
    byPerson: () => !(env.SUTARTA_SESSION || env.CODEX_TOOL_CALL_ID),
    heard: () => heardWords(transcriptPath),
    handOff() { /* Codex has no way to give the agent's shell anything at the start: command.js does it per call */ },
    words: { ...words, inSandbox: inSandbox(env.SUTARTA_SANDBOX) },
  };
}
