// @ts-check
// The hosts sutarta runs in, by name (adapters/<name>/). The sutarta command picks one from
// SUTARTA_HOST, which the host's session start hands it; Claude Code is the default. A new adapter
// registers here, with its line in HOSTS (docs/adapters.md).
import path from 'node:path';
/** @import { Env } from '../core/host.js' */
/** What an adapter's host.js gives. @typedef {{ createHost: (from: { env?: import('../core/host.js').Env, transcriptPath?: string|null, envFile?: string|null }) => import('../core/host.js').Host }} HostModule */
/**
 * mark: the variable the CLI gives every command of its agent, and none that the person types in a terminal of their
 * own. While any of them is set nobody counts as the person, whichever host SUTARTA_HOST names (core/cli.js).
 * @type {Record<string, { load: () => Promise<HostModule>, mark: string }>}
 */
export const HOSTS = {
  'claude-code': { load: () => import('./claude-code/host.js'), mark: 'CLAUDECODE' },
  codex: { load: () => import('./codex/host.js'), mark: 'CODEX_TOOL_CALL_ID' },
  pi: { load: () => import('./pi/host.js'), mark: 'PI_SESSION_ID' },
};
export const DEFAULT_HOST = 'claude-code';
/** The agents --for can name: a host.js gives these as knownHosts. */
export const KNOWN_HOSTS = Object.keys(HOSTS);
/** Each CLI's mark, by its name. */
export const MARKS = Object.fromEntries(Object.entries(HOSTS).map(([name, { mark }]) => [name, mark]));
/** Was this CLI started from inside another one's agent, whose mark is in its environment? @param {Env} env @param {string} name */
export const isNested = (env, name) => Object.entries(MARKS).some(([other, mark]) => other !== name && !!env[mark]);

/** @param {string} [name] */
export async function loadHost(name = DEFAULT_HOST) {
  const known = Object.hasOwn(HOSTS, name || DEFAULT_HOST) ? HOSTS[name || DEFAULT_HOST] : null;
  if (!known) throw new Error(`unknown host "${name}" (SUTARTA_HOST); known: ${Object.keys(HOSTS).join(', ')}`);
  return known.load();
}

// What a session start hands the agent's shell (host.handOff), which reaches every program started there.
const HANDED = ['SUTARTA_HOST', 'SUTARTA_DATA', 'SUTARTA_PROJECT_ROOT', 'SUTARTA_SESSION', 'SUTARTA_TRANSCRIPT', 'SUTARTA_SHARED', 'SUTARTA_PLUGIN_ID'];
/** Was this environment handed on by another CLI, which this one was started inside? @param {Env} env @param {string} name */
export const fromAnother = (env, name) => !!env.SUTARTA_HOST && env.SUTARTA_HOST !== name;
/** The environment for the host with this name: without another CLI's session, data folder and shared space. @param {Env} env @param {string} name @returns {Env} */
export const ownEnv = (env, name) => (fromAnother(env, name) ? Object.fromEntries(Object.entries(env).filter(([k]) => !HANDED.includes(k))) : env);
/**
 * The data folder SUTARTA_DATA gives this host, or null. Its own session start handed it on (then SUTARTA_HOST names
 * it), or the person set it, for every CLI on the machine: then the default host has it, and any other a folder in it.
 * @param {Env} env @param {string} name
 */
export function dataFolder(env, name) {
  const { SUTARTA_DATA: dir, SUTARTA_HOST: host } = ownEnv(env, name);
  return !dir ? null : host === name || name === DEFAULT_HOST ? dir : path.join(dir, name);
}
