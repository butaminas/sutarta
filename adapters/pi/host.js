// @ts-check
// The pi host (core/host.js describes the shape). Built per event by hook.js, and by the sutarta command from what the
// session start put into the environment of the agent's shell (SUTARTA_*).
//
// `pi -p "yes"`, run by the agent on the same session, arrives like the person's own message, and in RPC mode a program
// answers pi's questions. So nothing in a session counts as the person's yes: `asks` and `texts` are left out, and
// core refuses with the command for their own terminal (docs/design/pi-adapter.md).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSettings, saveSettings } from '../../core/store.js';
import { KNOWN_HOSTS, dataFolder, ownEnv } from '../index.js';
import { agentFolders, guardOthers } from '../others.js';
import { files, folderRules, scoped, writeKind, WRITES_KNOWLEDGE } from './files.js';
import { guardSetting } from './setting.js';
import { heardWords, personPart } from './transcript.js';

/** @import { Env, Host } from '../../core/host.js' */

const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const pluginVersion = () => { try { return String(JSON.parse(fs.readFileSync(path.join(PLUGIN, 'package.json'), 'utf8')).version || ''); } catch { return ''; } };
export const NAME = 'pi';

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
  remember: 'remember skill',
  agent: 'pi',
  title: 'sutarta: project memory for pi (experimental)',
  mainLine: 'an AGENTS.md line',
  agentMemory: 'a memory of your own',
  keptElsewhere: 'AGENTS.md or a memory of your own',
  editOnce: 'one edit (oldText: the old line, newText: the new one)',
  editLine: 'one edit that takes out the old line',
  create: 'with the write tool',
  longFile: () => 'pi sends the whole file along with every request',
  noData: 'the plugin data folder is unknown (run it inside a pi session with sutarta installed)',
  teamOff: 'Ask the person which folder or git URL their repos should share rules in, then run: sutarta shared use <it>. It gives you the command they run themselves.',
  statsOn: 'the person runs sutarta stats on in their own terminal',
  setByHand: (where) => `Tell the person to run "sutarta shared use ${where}" in their own terminal.`,
  setStats: (on) => `run "sutarta stats ${on ? 'on' : 'off'}" in their own terminal`,
};

/** agentDir, given, hasUI, typed and hand come from hook.js only; given: the data folder the extension gives. @param {{ env?: Env, transcriptPath?: string|null, agentDir?: string, given?: string|null, hasUI?: boolean, typed?: boolean, hand?: (vars: Record<string, string>) => void }} [from] @returns {Host} */
export function createHost({ env: from = process.env, transcriptPath = null, agentDir, given = null, hasUI = true, typed = true, hand } = {}) {
  const env = ownEnv(from, NAME), data = dataFolder(env, NAME) || given;
  const home = agentDir || env.PI_CODING_AGENT_DIR || path.join(os.homedir(), '.pi/agent');
  return {
    name: NAME,
    knownHosts: KNOWN_HOSTS,
    dataRoot: data,
    givenData: data === given ? given : null,
    env: coreEnv(env, data, transcriptPath),
    attended: hasUI,
    typed: () => typed,
    personPart: (text) => (typed ? personPart(text) : ''),
    pluginDir: PLUGIN,
    version: pluginVersion(),
    files,
    writeKind: (abs, root) => writeKind(home, abs, root),
    isAgentMemory: () => false, // pi has none
    memoryIndex: 'MEMORY.md',
    knowledgeFiles: (root) => files.list(root).map((f) => path.join(root, f)),
    writesKnowledge: WRITES_KNOWLEDGE,
    ownEnv: /^PI_/i,
    folderRules,
    scoped,
    personSet: () => { const s = data ? readSettings(data) : null; return s && (s.shared_space || ''); },
    saveShared: (value) => saveSettings(data, { shared_space: value }),
    saveStats: (on) => saveSettings(data, { usage_stats: on }),
    guardSetting: (call, cwd) => guardSetting(call, { cwd, home, plugin: PLUGIN }) || guardOthers(call, cwd, env),
    agentFolders: () => agentFolders(env),
    // pi gives every command of the agent PI_SESSION_ID, and one the person types after ! none. SUTARTA_SESSION is in both.
    byPerson: () => !(env.SUTARTA_SESSION || env.PI_SESSION_ID),
    heard: () => heardWords(transcriptPath),
    handOff({ project, team, sessionId }) {
      hand?.({
        SUTARTA_HOST: NAME,
        SUTARTA_DATA: data || '',
        SUTARTA_PROJECT_ROOT: project.root,
        SUTARTA_SESSION: sessionId || '',
        SUTARTA_TRANSCRIPT: transcriptPath || '',
        SUTARTA_SHARED: (team && team.error === undefined ? team.url : env.SUTARTA_SHARED) || '',
      });
    },
    words,
  };
}
