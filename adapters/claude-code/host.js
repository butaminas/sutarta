// The Claude Code host (core/host.js describes the shape). Built per hook event from its input and
// environment, and by the sutarta command from what the session start handed it (SUTARTA_*).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeEnvFile } from '../../core/store.js';
import { files, sizeNotice } from './files.js';
import { knowledgeFiles, isSwept, isAutoMemory, writeKind, configDir, WRITES_KNOWLEDGE } from './knowledge.js';
import { heardWords } from './transcript.js';
import { scopedFor, scopedText } from './scoped.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const NAME = 'claude-code';

// Where sutarta keeps its store: SUTARTA_DATA if set, else Claude Code's data folder for the plugin
// (~/.claude/plugins/data/sutarta-sutarta/, deleted when the plugin is uninstalled unless --keep-data).
export const dataRoot = (env) => env.SUTARTA_DATA || env.CLAUDE_PLUGIN_DATA || null;

// Plugin options (set in /plugin → sutarta → Configure options, or /config) as the SUTARTA_* names
// core reads. "Shared space" (shared_space) is SUTARTA_SHARED; shared_memory is its 0.2.1 name, still
// exported for installs that saved it. "Nudge at end of turn" (stop_nudge, on unless set false) turns
// SUTARTA_STOP_NUDGE off; that variable set to off still works on its own.
const OFF = /^(?:off|0|false|no)$/i;
export function coreEnv(env) {
  const out = { ...env };
  const shared = [env.CLAUDE_PLUGIN_OPTION_SHARED_SPACE, env.CLAUDE_PLUGIN_OPTION_SHARED_MEMORY, env.SUTARTA_SHARED].find((v) => v && String(v).trim());
  if (shared) out.SUTARTA_SHARED = shared; else delete out.SUTARTA_SHARED;
  if (OFF.test(String(env.CLAUDE_PLUGIN_OPTION_STOP_NUDGE || '').trim())) out.SUTARTA_STOP_NUDGE = 'off';
  return out;
}

// The Shared space value the person saved themselves: the plugin's entry in their user settings
// (pluginConfigs is read from user and managed settings only, never from a project's; managed
// settings are an admin's, so they don't count). A repo's own settings can set SUTARTA_SHARED or an
// unset option through `env`, so only this says the person chose a location. '' when none.
const SETTINGS_MAX = 1 << 20;
export function personSet(env, transcriptPath) {
  try {
    const file = path.join(configDir(transcriptPath, env), 'settings.json');
    if (fs.statSync(file).size > SETTINGS_MAX) return '';
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8')).pluginConfigs || {};
    return Object.entries(cfg).filter(([id, v]) => /^sutarta@/.test(id) && v && v.options)
      .map(([, v]) => [v.options.shared_space, v.options.shared_memory].filter((x) => typeof x === 'string').join(' '))
      .join(' ').trim();
  } catch { return ''; }
}

// The plugin's id as Claude Code knows it (<plugin>@<marketplace>), from where it is installed
// (…/plugins/cache/<marketplace>/<plugin>/<version>), for `claude plugin configure`.
export function pluginId(env) {
  const parts = String(env.CLAUDE_PLUGIN_ROOT || '').split(path.sep);
  const i = parts.lastIndexOf('cache');
  return i > 0 && parts[i - 1] === 'plugins' && parts[i + 1] && parts[i + 2] ? `${parts[i + 2]}@${parts[i + 1]}` : 'sutarta@sutarta';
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
  teamOff: 'Ask the person once which folder or git URL to use, then set it yourself (the sutarta:remember skill, "Shared space"). It applies from the next session.',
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
    personSet: () => personSet(env, transcriptPath),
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
        SUTARTA_PLUGIN_ID: pluginId(env),
      }, { pathPrepend: scripts });
    },
    scoped: { due: scopedFor, text: scopedText },
    sizeNotice,
    words,
  };
}
