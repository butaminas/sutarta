// @ts-check
// The Claude Code host (core/host.js describes the shape). Built per hook event from its input and
// environment, and by the sutarta command from what the session start handed it (SUTARTA_*).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { calls } from '../../core/approval.js';
import { writeEnvFile } from '../../core/store.js';
import { commandDir } from './fixed-command.js';
import { KNOWN_HOSTS, dataFolder, fromAnother, isNested, ownEnv } from '../index.js';
import { files, sizeNotice } from './files.js';
import { knowledgeFiles, isSwept, isAutoMemory, writeKind, WRITES_KNOWLEDGE } from './knowledge.js';
import { personSet, saveShared, saveStats, savedOptions, guardSetting, pluginId, MIN_VERSION } from './setting.js';
import { heardWords, personTexts, isTyped, personPart, typedTurn, justTyped, readFiles } from './transcript.js';
import { agentFolders, guardOthers } from '../others.js';
import { onlyRuns, switchesOff } from './off.js';
import { judges } from './judge.js';
import { loadedBy, scopedFor, scopedText, scopedRules } from './scoped.js';

/** @import { Env, Host } from '../../core/host.js' */

const HERE = path.dirname(fileURLToPath(import.meta.url));
// The plugin's version, from its manifest ('' when unreadable).
const pluginVersion = () => { try { return String(JSON.parse(fs.readFileSync(path.resolve(HERE, '../../.claude-plugin/plugin.json'), 'utf8')).version || ''); } catch { return ''; } };
export const NAME = 'claude-code';

// Where sutarta keeps its store: SUTARTA_DATA if set (unless another CLI handed it on), else Claude Code's data folder for the plugin
// (~/.claude/plugins/data/sutarta-sutarta/, deleted when the plugin is uninstalled unless --keep-data).
/** @param {Env} env */
export const dataRoot = (env) => dataFolder(env, NAME) || env.CLAUDE_PLUGIN_DATA || null;

// Plugin options (set in /plugin → sutarta → Configure options, or /config) as the SUTARTA_* names
// core reads. "Share rules with your other repos?" (shared_space) is SUTARTA_SHARED. When
// Claude Code exports no value, the person's settings are read (an option saved during this session);
// a SUTARTA_SHARED from the environment comes last. "Remind Claude…" (stop_nudge, on unless set false)
// turns SUTARTA_STOP_NUDGE off, "Check my messages…" (judge, the same) turns SUTARTA_JUDGE off; those
// variables still work on their own.
const OFF = /^(?:off|0|false|no)$/i;
const filled = (/** @type {string|null|undefined} */ v) => (v && String(v).trim() ? v : null);
/** @param {Env} env @param {string|null} [transcriptPath] @returns {Env} */
export function coreEnv(env, transcriptPath = null) {
  const out = { ...env };
  const shared = filled(env.CLAUDE_PLUGIN_OPTION_SHARED_SPACE) || filled(personSet(env, transcriptPath)) || filled(env.SUTARTA_SHARED);
  if (shared) out.SUTARTA_SHARED = shared; else delete out.SUTARTA_SHARED;
  if (OFF.test(String(env.CLAUDE_PLUGIN_OPTION_STOP_NUDGE || '').trim())) out.SUTARTA_STOP_NUDGE = 'off';
  // "Keep usage stats" (usage_stats, off unless set): what the person saved comes first, so turning it
  // on or off during a session counts at once; then the exported option; then SUTARTA_STATS.
  const kept = (savedOptions(env, transcriptPath) || {}).usage_stats;
  const exported = String(env.CLAUDE_PLUGIN_OPTION_USAGE_STATS ?? '').trim();
  const on = typeof kept === 'boolean' ? kept : exported ? !OFF.test(exported) : /^(?:on|1|true|yes)$/i.test(String(env.SUTARTA_STATS || '').trim());
  if (on) out.SUTARTA_STATS = 'on'; else delete out.SUTARTA_STATS;
  // Off in either place is off. It was a text up to 0.16.2: Claude Code hands on what was saved then ("haiku", "off").
  if (OFF.test(String(env.CLAUDE_PLUGIN_OPTION_JUDGE || '').trim())) out.SUTARTA_JUDGE = 'off';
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
  editOnce: 'one Edit (old_string = the old line)',
  editLine: 'one Edit whose old_string is the old line',
  create: 'with Write',
  longFile: (n) => `Claude Code's docs suggest under ${n}; longer files are followed less closely`,
  noData: 'the plugin data folder is unknown (run inside a Claude Code session with the plugin enabled)',
  statsOn: () => 'tell Claude "turn on sutarta usage stats", or /config → sutarta → Keep usage stats.',
  setStats: () => 'open /config → sutarta → Keep usage stats.',
  typedHere: 'after ! in this session',
  teamOff: 'Ask the person which folder or git URL their repos should share rules in; once they name it in their own message: sutarta shared use <it>.',
  setByHand: (where) => `This Claude Code can't save the setting from here (that needs ${MIN_VERSION} or newer). Tell the person this one step: run /plugin configure sutarta@sutarta, put ${where} in "Share rules with your other repos?", save, and start a new session.`,
};

// env: the process environment; transcriptPath: the session transcript (hook input, or
// SUTARTA_TRANSCRIPT for the command); envFile: where the session start hands things to the Bash tool.
/** @param {{ env?: Env, transcriptPath?: string|null, envFile?: string|null }} [from] @returns {Host} */
export function createHost({ env: given = process.env, transcriptPath = null, envFile = null } = {}) {
  const env = ownEnv(given, NAME), data = dataRoot(env);
  const at = (/** @type {string} */ cwd) => ({ cwd, env, transcriptPath, plugin: path.resolve(HERE, '../..') });
  return {
    name: NAME,
    knownHosts: KNOWN_HOSTS,
    dataRoot: data,
    givenData: (env.CLAUDE_PLUGIN_DATA && data === env.CLAUDE_PLUGIN_DATA && data) || null, // run.sh sets SUTARTA_DATA to the same
    env: coreEnv(env, transcriptPath),
    attended: attended(env),
    asks: true,
    nested: isNested(given, NAME),
    agentId: given.PASEO_AGENT_ID,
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
    ownEnv: /^CLAUDE/i,
    personSet: () => personSet(env, transcriptPath),
    saveShared: (value) => saveShared(value, env, transcriptPath),
    saveStats: (on) => saveStats(on, env, transcriptPath),
    guardSetting: (call, cwd) => (onlyRuns(call, at(cwd)) ? null : guardSetting(call, { cwd, env, transcriptPath }) || guardOthers(call, cwd, env)),
    switchesOff: (call, cwd) => switchesOff(call, at(cwd)),
    agentFolders: () => agentFolders(env),
    texts: () => personTexts(transcriptPath),
    typed: isTyped,
    personPart,
    typedTurn: (turnId) => typedTurn(transcriptPath, turnId),
    // The Bash tool and a command typed after ! get the same environment; only the prompt history tells them apart.
    typedByPerson: (argv) => justTyped(transcriptPath, (text) => /^\s*!/.test(text) && calls(text.replace('!', ''), process.cwd()).some((a) => isDeepStrictEqual(a, argv))),
    judges: () => judges(coreEnv(env, transcriptPath), { root: env.CLAUDE_PROJECT_DIR || process.cwd() }),
    heard: () => heardWords(transcriptPath),
    lastHeard: () => heardWords(transcriptPath, { latest: true }),
    // The Bash tool's environment has no CLAUDE_PLUGIN_DATA or plugin options, so the session start
    // writes what sutarta needs to CLAUDE_ENV_FILE, and puts the command on PATH. (A plugin bin/ folder
    // would do that, but claude.ai refuses plugins with one.)
    handOff({ project, team, sessionId }) {
      const command = commandDir(path.resolve(env.CLAUDE_PLUGIN_ROOT || path.join(HERE, '../..')), data);
      writeEnvFile(envFile, {
        SUTARTA_DATA: data,
        SUTARTA_PROJECT_ROOT: project.root,
        SUTARTA_SESSION: sessionId || null,
        SUTARTA_TRANSCRIPT: transcriptPath || null, // read by sutarta to check a reason was said; never written
        ...(team && team.error === undefined ? { SUTARTA_SHARED: team.url } : fromAnother(given, NAME) ? { SUTARTA_SHARED: '' } : {}), // not the space of the CLI around this one
        SUTARTA_HOST: NAME,
        SUTARTA_PLUGIN_ID: pluginId(env),
      }, { pathPrepend: command });
    },
    scoped: { due: scopedFor, text: scopedText, loaded: (due, root) => loadedBy(due, readFiles(transcriptPath), root) },
    sizeNotice,
    words,
  };
}
