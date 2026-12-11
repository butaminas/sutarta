// The Claude Code host (core/host.js describes the shape). Built per hook event from its input and
// environment, and by the sutarta command from what the session start handed it (SUTARTA_*).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeEnvFile } from '../../core/store.js';
import { files, sizeNotice } from './files.js';
import { knowledgeFiles, isSwept, isAutoMemory, writeKind, WRITES_KNOWLEDGE } from './knowledge.js';
import { heardWords } from './transcript.js';
import { scopedFor, scopedText } from './scoped.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const NAME = 'claude-code';

// Where sutarta keeps its store: SUTARTA_DATA if set, else Claude Code's data folder for the plugin
// (~/.claude/plugins/data/sutarta-sutarta/, deleted when the plugin is uninstalled unless --keep-data).
export const dataRoot = (env) => env.SUTARTA_DATA || env.CLAUDE_PLUGIN_DATA || null;

// Plugin options (set in /plugin → sutarta → Configure options) as the SUTARTA_* names core reads:
// the option "Shared memory" (shared_memory) is SUTARTA_SHARED.
const OPTIONS = { SHARED_MEMORY: 'SHARED' };
export function coreEnv(env) {
  const out = { ...env };
  for (const [option, name] of Object.entries(OPTIONS)) {
    const v = env[`CLAUDE_PLUGIN_OPTION_${option}`] || env[`SUTARTA_${name}`];
    if (v && String(v).trim()) out[`SUTARTA_${name}`] = v; else delete out[`SUTARTA_${name}`];
  }
  return out;
}

export const words = {
  remember: 'sutarta:remember skill',
  agent: 'Claude',
  title: 'sutarta: project memory for Claude Code',
  mainLine: 'a CLAUDE.md line',
  agentMemory: 'auto memory',
  keptElsewhere: 'CLAUDE.md, a rule file or auto memory',
  editOnce: 'one Edit (old_string = the old line)',
  editLine: 'one Edit whose old_string is the old line',
  create: 'with Write',
  scopedTo: (glob) => `with paths: "${glob}"`,
  longFile: (n) => `Claude Code's docs suggest under ${n}; longer files are followed less closely`,
  noData: 'the plugin data folder is unknown (run inside a Claude Code session with the plugin enabled)',
  teamOff: 'Set one in /plugin → sutarta → Configure options (Shared memory: a folder such as ~/sutarta-memory, or a git URL), then start a new session.',
};

// env: the process environment; transcriptPath: the session transcript (hook input, or
// SUTARTA_TRANSCRIPT for the command); envFile: where the session start hands things to the Bash tool.
export function createHost({ env = process.env, transcriptPath = null, envFile = null } = {}) {
  const data = dataRoot(env);
  return {
    name: NAME,
    knownHosts: ['claude-code', 'codex'], // the agents sutarta has adapters for (or will): --for names one
    dataRoot: data,
    env: coreEnv(env),
    files,
    writeKind: (abs, root, afterText) => writeKind(abs, root, afterText, transcriptPath),
    isAgentMemory: (abs) => isAutoMemory(abs, transcriptPath),
    memoryIndex: 'MEMORY.md',
    knowledgeFiles: (root, opts) => knowledgeFiles(root, transcriptPath, env, opts),
    isSwept: (abs, root) => isSwept(abs, root, transcriptPath, env),
    writesKnowledge: WRITES_KNOWLEDGE,
    heard: () => heardWords(transcriptPath),
    lastHeard: () => heardWords(transcriptPath, { latest: true }),
    // The Bash tool's environment has no CLAUDE_PLUGIN_DATA or plugin options, so the session start
    // writes what sutarta needs to CLAUDE_ENV_FILE, and puts scripts/ on PATH. (A plugin bin/ folder
    // would do that, but claude.ai refuses plugins with one.)
    handOff({ project, team, sessionId }) {
      const scripts = path.join(env.CLAUDE_PLUGIN_ROOT || path.resolve(HERE, '../..'), 'scripts');
      writeEnvFile(envFile, {
        SUTARTA_DATA: data,
        SUTARTA_PROJECT_ROOT: project.root,
        SUTARTA_SESSION: sessionId || null,
        SUTARTA_TRANSCRIPT: transcriptPath || null, // read by sutarta to check a reason was said; never written
        ...(team && !team.error ? { SUTARTA_SHARED: team.url } : {}),
        SUTARTA_HOST: NAME,
      }, { pathPrepend: scripts });
    },
    scoped: { due: scopedFor, text: scopedText },
    sizeNotice,
    words,
  };
}
