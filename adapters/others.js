// @ts-check
// Where the agent CLIs sutarta knows keep what counts as the person's yes in them: their data folder for the plugin,
// and Claude Code's settings file. An agent in one of them doesn't change that of another, also when that one was
// never started here: a yes made up there would count from its first session on.
import os from 'node:os';
import path from 'node:path';
import { dataFolders, home } from '../core/machine.js';
import { folders as claudeCode } from './claude-code/folders.js';
import { guardOther } from './claude-code/setting.js';
import { folders as codex } from './codex/folders.js';
import { folders as pi } from './pi/folders.js';

/** @import { Env, ToolCall } from '../core/host.js' */
/**
 * What an adapter's folders.js says. home: the CLI's own folder, in the person's home folder; variable: the one that names
 * another; dataIn: sutarta's data folders in such a folder, there or not yet; homeOf: the folder a data folder is in, or null.
 * @typedef {{ home: string, variable: string, dataIn: (home: string) => string[], homeOf: (data: string) => string|null }} Folders
 */
/** Every adapter's, by its name in index.js. @type {Record<string, Folders>} */
export const FOLDERS = { 'claude-code': claudeCode, codex, pi };

// A CLI's own folders: the usual one, the one this environment names, and those that data folders noted in the
// person's projects are in (another profile's).
/** @param {Folders} cli @param {Env} env @returns {string[]} */
function homes(cli, env) {
  const usual = [home(), os.homedir()].flatMap((h) => (h ? [path.join(h, cli.home)] : []));
  return [...new Set([...usual, env[cli.variable], ...dataFolders().map(cli.homeOf)])].filter((d) => typeof d === 'string' && path.isAbsolute(d)).map(String);
}
/** Sutarta's data folders in all of them, there or not yet. @param {Env} env @returns {string[]} */
export const agentFolders = (env) => [...new Set(Object.values(FOLDERS).flatMap((cli) => homes(cli, env).flatMap(cli.dataIn)))];
/** Why a call may not run: it would change sutarta's settings in a Claude Code settings file. @param {ToolCall} call @param {string} cwd @param {Env} env @returns {string|null} */
export function guardOthers(call, cwd, env) {
  if (call.kind === 'shell' ? !/claude|settings|\.json/i.test(call.command || '') : call.kind !== 'write') return null;
  for (const h of homes(claudeCode, env)) { const why = guardOther(call, { cwd, file: path.join(h, 'settings.json') }); if (why) return why; }
  return null;
}
