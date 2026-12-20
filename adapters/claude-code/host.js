// @ts-check
// The Claude Code host (core/host.js describes the shape). Built per hook event from its input and
// environment, and by the sutarta command from what the session start handed it (SUTARTA_*).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeEnvFile } from '../../core/store.js';
import { files, sizeNotice } from './files.js';
import { knowledgeFiles, isSwept, isAutoMemory, writeKind, WRITES_KNOWLEDGE } from './knowledge.js';
import { personSet, saveShared, saveStats, savedOptions, guardSetting, pluginId, MIN_VERSION } from './setting.js';
import { heardWords, personTexts, isTyped, typedTurn, currentInput, pendingCommand } from './transcript.js';
import { judges } from './judge.js';
import { sharedDelivery } from '../../core/delivery.js';
import { scopedFor, scopedText, scopedRules } from './scoped.js';

/** @import { Env, Host } from '../../core/host.js' */

const HERE = path.dirname(fileURLToPath(import.meta.url));
// The plugin's version, from its manifest ('' when unreadable).
const pluginVersion = () => { try { return String(JSON.parse(fs.readFileSync(path.resolve(HERE, '../../.claude-plugin/plugin.json'), 'utf8')).version || ''); } catch { return ''; } };
export const NAME = 'claude-code';

// Where sutarta keeps its store: SUTARTA_DATA if set, else Claude Code's data folder for the plugin
// (~/.claude/plugins/data/sutarta-sutarta/, deleted when the plugin is uninstalled unless --keep-data).
/** @param {Env} env */
export const dataRoot = (env) => env.SUTARTA_DATA || env.CLAUDE_PLUGIN_DATA || null;

// Plugin options (set in /plugin → sutarta → Configure options, or /config) as the SUTARTA_* names
// core reads. "Share rules with your other repos?" (shared_space) is SUTARTA_SHARED. When
// Claude Code exports no value, the person's settings are read (an option saved during this session);
// a SUTARTA_SHARED from the environment comes last. "Remind Claude…" (stop_nudge, on unless set false)
// turns SUTARTA_STOP_NUDGE off, "Who checks…" (judge) is SUTARTA_JUDGE; those
// variables still work on their own. "One shared rule for several repos" (shared_delivery, off unless
// set true) is SUTARTA_SHARED_DELIVERY; a saved false wins over both variables.
const OFF = /^(?:off|0|false|no)$/i;
const ON = /^(?:on|true|1|yes)$/i;
const filled = (/** @type {string|null|undefined} */ v) => (v && String(v).trim() ? v : null);
/** @param {Env} env @param {string|null} [transcriptPath] @returns {Env} */
export function coreEnv(env, transcriptPath = null) {
  const out = { ...env };
  const shared = filled(env.CLAUDE_PLUGIN_OPTION_SHARED_SPACE) || filled(personSet(env, transcriptPath)) || filled(env.SUTARTA_SHARED);
  if (shared) out.SUTARTA_SHARED = shared; else delete out.SUTARTA_SHARED;
  if (OFF.test(String(env.CLAUDE_PLUGIN_OPTION_STOP_NUDGE || '').trim())) out.SUTARTA_STOP_NUDGE = 'off';
  // The caller can set both option exports and SUTARTA_STATS. Only the
  // saved user preference enables collection. Missing or unreadable means off.
  if (savedOptions(env, transcriptPath)?.usage_stats === true) out.SUTARTA_STATS = 'on';
  else delete out.SUTARTA_STATS;
  const delivery = savedOptions(env, transcriptPath)?.shared_delivery;
  if (delivery === true || (delivery === undefined && (ON.test(String(env.CLAUDE_PLUGIN_OPTION_SHARED_DELIVERY || '').trim()) || sharedDelivery(env)))) out.SUTARTA_SHARED_DELIVERY = 'on';
  else delete out.SUTARTA_SHARED_DELIVERY;
  // Off in either place is off; a command of the person's own (SUTARTA_JUDGE) comes before the option.
  const judge = String(env.CLAUDE_PLUGIN_OPTION_JUDGE || '').trim();
  if (OFF.test(judge)) out.SUTARTA_JUDGE = 'off'; else if (judge && !filled(env.SUTARTA_JUDGE)) out.SUTARTA_JUDGE = judge;
  const unused = filled(env.CLAUDE_PLUGIN_OPTION_UNUSED_AFTER);
  if (unused && !filled(env.SUTARTA_UNUSED_AFTER)) out.SUTARTA_UNUSED_AFTER = unused;
  return out;
}

// Is a person at this session? Not in `claude -p`, the SDK or a CI action: no greeting there.
/** @param {Env} env */
export function attended(env) {
  if (env.CLAUDE_CODE_SESSION_ATTENDED !== undefined && env.CLAUDE_CODE_SESSION_ATTENDED !== '') return env.CLAUDE_CODE_SESSION_ATTENDED !== '0';
  return !/^(?:sdk|mcp|claude-code-github-action)/.test(env.CLAUDE_CODE_ENTRYPOINT || '');
}

/** @type {Host['words']} */
export const words = {
  remember: 'sutarta:remember skill',
  agent: 'Claude',
  title: 'sutarta: project memory for Claude Code',
  mainLine: 'a CLAUDE.md line',
  agentMemory: 'auto memory',
  keptElsewhere: 'CLAUDE.md, a rule file or auto memory',
  reload: {
    line: 'sutarta was loaded or updated after this session started, so the sutarta command may be missing or out of date here. If something is to be recorded and the command is not found, ask the person to restart Claude Code and say that nothing was saved: do not write it elsewhere instead, or hand it to another agent.',
    notice: 'sutarta: loaded or updated during this session. Restart Claude Code before recording a rule.',
  },
  editOnce: 'one Edit (old_string = the old line)',
  editLine: 'one Edit whose old_string is the old line',
  create: 'with Write',
  scopedTo: (glob) => `with paths: "${glob}"`,
  longFile: (n) => `Claude Code's docs suggest under ${n}; longer files are followed less closely`,
  noData: 'the plugin data folder is unknown (run inside a Claude Code session with the plugin enabled)',
  statsOn: 'tell Claude "turn on sutarta usage stats", or /config → sutarta → Keep usage stats',
  teamOff: 'Ask the person which folder or git URL their repos should share rules in; once they name it in their own message: sutarta shared use <it>.',
  setByHand: (where) => `This Claude Code can't save the setting from here (that needs ${MIN_VERSION} or newer). Tell the person this one step: run /plugin configure sutarta@sutarta, put ${where} in "Share rules with your other repos?", save, and start a new session.`,
};

// transcriptPath comes from hook input, including for commands run later in the session.
/** @param {{ env?: Env, transcriptPath?: string|null, envFile?: string|null }} [from] @returns {Host} */
export function createHost({ env = process.env, transcriptPath = null, envFile = null } = {}) {
  const data = dataRoot(env);
  const markers = ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_PID', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_SESSION_ATTENDED'];
  return {
    name: NAME,
    inHost: markers.some((key) => env[key] !== undefined),
    hostSessionId: env.CLAUDE_CODE_SESSION_ID,
    sessionVariables: [...markers, 'CLAUDE_TRANSCRIPT_PATH', 'CLAUDE_CODE_TRANSCRIPT_PATH'],
    knownHosts: ['claude-code', 'codex'], // the agents sutarta has adapters for (or will): --for names one
    dataRoot: data,
    env: coreEnv(env, transcriptPath),
    attended: attended(env),
    folderRules: scopedRules,
    agentCommit: /^\s*Co-Authored-By:.*(?:\bClaude\b|@anthropic\.com)|Generated with \[?Claude Code/im,
    pluginDir: path.resolve(HERE, '../..'),
    version: pluginVersion(),
    files,
    writeKind: (abs, root, afterText) => writeKind(abs, root, afterText, transcriptPath),
    isAgentMemory: (abs) => isAutoMemory(abs, transcriptPath),
    memoryIndex: 'MEMORY.md',
    knowledgeFiles: (root, opts) => knowledgeFiles(root, transcriptPath, env, opts),
    isSwept: (abs, root) => isSwept(abs, root, transcriptPath, env),
    writesKnowledge: WRITES_KNOWLEDGE,
    personSet: () => personSet(env, transcriptPath),
    saveShared: (value) => saveShared(value, env, transcriptPath),
    saveStats: (on) => saveStats(on, env, transcriptPath),
    guardSetting: (call, cwd) => guardSetting(call, { cwd, env, transcriptPath }),
    texts: () => personTexts(transcriptPath),
    typed: isTyped,
    currentInput: (sid) => currentInput(transcriptPath, sid),
    pendingCommand: (sid) => pendingCommand(transcriptPath, sid, env),
    typedTurn: (turnId) => typedTurn(transcriptPath, turnId),
    judges: () => judges(coreEnv(env, transcriptPath), { root: env.CLAUDE_PROJECT_DIR || process.cwd() }),
    heard: () => heardWords(transcriptPath),
    // The Bash tool's environment has no CLAUDE_PLUGIN_DATA or plugin options, so the session start
    // writes what sutarta needs to CLAUDE_ENV_FILE, and puts scripts/ on PATH. (A plugin bin/ folder
    // would do that, but claude.ai refuses plugins with one.)
    handOff({ project, team, sessionId }) {
      const scripts = path.join(env.CLAUDE_PLUGIN_ROOT || path.resolve(HERE, '../..'), 'scripts');
      writeEnvFile(envFile, {
        SUTARTA_DATA: data,
        SUTARTA_PROJECT_ROOT: project.root,
        SUTARTA_SESSION: sessionId || null,
        ...(team && team.error === undefined ? { SUTARTA_SHARED: team.url } : {}),
        ...(sharedDelivery(coreEnv(env, transcriptPath)) ? { SUTARTA_SHARED_DELIVERY: 'on' } : {}),
        SUTARTA_HOST: NAME,
        SUTARTA_PLUGIN_ID: pluginId(env),
      }, { pathPrepend: scripts });
    },
    scoped: { due: scopedFor, text: scopedText },
    sizeNotice,
    words,
  };
}
