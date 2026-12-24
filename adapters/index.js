// @ts-check
// The hosts sutarta runs in, by name (adapters/<name>/). The sutarta command picks one from
// SUTARTA_HOST, which the host's session start hands it; Claude Code is the default. A new adapter
// registers here, with its line in HOSTS (docs/adapters.md).
import path from 'node:path';
/** @import { Env } from '../core/host.js' */
/** What an adapter's host.js gives. @typedef {{ createHost: (from: { env?: import('../core/host.js').Env, transcriptPath?: string|null, envFile?: string|null }) => import('../core/host.js').Host }} HostModule */
/** @type {Record<string, () => Promise<HostModule>>} */
export const HOSTS = {
  'claude-code': () => import('./claude-code/host.js'),
};
export const DEFAULT_HOST = 'claude-code';
// Agents without an adapter yet that a rule can already be kept for.
const PLANNED = ['codex'];
/** The agents --for can name: a host.js gives these as knownHosts. */
export const KNOWN_HOSTS = [...new Set([...Object.keys(HOSTS), ...PLANNED])];

/** @param {string} [name] */
export async function loadHost(name = DEFAULT_HOST) {
  const load = HOSTS[name || DEFAULT_HOST];
  if (!load) throw new Error(`unknown host "${name}" (SUTARTA_HOST); known: ${Object.keys(HOSTS).join(', ')}`);
  return load();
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
