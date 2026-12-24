// @ts-check
// Where the agent CLIs sutarta knows keep what counts as the person's yes in them: their data folder for the plugin,
// and Claude Code's settings file. An agent in one of them doesn't change that of another, also when that one was
// never started here: a yes made up there would count from its first session on.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataFolders, home } from '../core/machine.js';
import { guardOther } from './claude-code/setting.js';

/** @import { Env, ToolCall } from '../core/host.js' */

// The CLIs' own folders: the usual ones, those this environment names, and those that data folders noted in the
// person's projects are in (another profile's).
/** @param {Env} env @returns {string[]} */
function homes(env) {
  const usual = [home(), os.homedir()].flatMap((h) => (h ? [path.join(h, '.claude'), path.join(h, '.codex')] : []));
  const noted = dataFolders().map((d) => /^(.+)[\\/]plugins[\\/]data[\\/][^\\/]+$/.exec(d)?.[1]);
  return [...new Set([...usual, env.CLAUDE_CONFIG_DIR, env.CODEX_HOME, ...noted])].filter((d) => typeof d === 'string' && path.isAbsolute(d)).map(String);
}
/** Sutarta's data folders in them, there or not yet. @param {Env} env @returns {string[]} */
export const agentFolders = (env) => homes(env).flatMap((h) => {
  const dir = path.join(h, 'plugins/data');
  /** @type {string[]} */
  let there = [];
  try { there = fs.readdirSync(dir).filter((f) => f.startsWith('sutarta-')); } catch { /* none yet */ }
  return [...new Set(['sutarta-sutarta', ...there])].map((f) => path.join(dir, f));
});
/** Why a call may not run: it would change sutarta's settings in a Claude Code settings file. @param {ToolCall} call @param {string} cwd @param {Env} env @returns {string|null} */
export function guardOthers(call, cwd, env) {
  if (call.kind === 'shell' ? !/claude|settings|\.json/i.test(call.command || '') : call.kind !== 'write') return null;
  for (const h of homes(env)) { const why = guardOther(call, { cwd, file: path.join(h, 'settings.json') }); if (why) return why; }
  return null;
}
