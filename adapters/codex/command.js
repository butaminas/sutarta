// @ts-check
// The sutarta command inside Codex. The agent's shell has nothing of the session's, and Codex's sandbox lets it
// write only in the project, so `sutarta remember` could not save there. A hook runs outside the sandbox and may
// change a call. So a recording command that stands alone is run here, by its arguments (no shell), and the call
// becomes one that prints its answer. In a longer line sutarta is only made findable, and stays in the sandbox.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { calls, plain } from '../../core/approval.js';
import { teamConfig } from '../../core/team.js';

/** @import { Ctx } from '../../core/session.js' */

const q = (/** @type {string} */ s) => `'${s.replace(/'/g, "'\\''")}'`;
// The changed call starts with a line that does nothing and holds the call as the agent wrote it.
const FIRST = /^: sutarta ('(?:[^']|'\\'')*')\n/;
/** The call as the agent wrote it. @param {string} command */
export function asWritten(command) {
  const m = FIRST.exec(command), was = m ? m[1].slice(1, -1).replaceAll("'\\''", "'") : '';
  return m && calls(was, '/').length ? was : command;
}
const instead = (/** @type {string} */ was, /** @type {string} */ now) => `: sutarta ${q(was)}\n${now}`;

/** A call of this copy's own script by its path, the way the person's commands are written: the same as `sutarta …`. @param {string} command @param {string} plugin */
export function byName(command, plugin) {
  const file = path.join(plugin, 'scripts/sutarta'), s = command.trimStart();
  const start = [file, q(file), `"${file}"`].flatMap((f) => [`${f} `, `sh ${f} `]).find((f) => s.startsWith(f));
  return plugin && start ? `sutarta ${s.slice(start.length)}` : command;
}

/** What the command needs to know of this session. @param {Ctx} ctx @returns {Record<string, string>} */
function handed({ host, project, sessionId }) {
  const team = teamConfig(host.env, { dataRoot: host.dataRoot });
  return {
    SUTARTA_HOST: host.name,
    SUTARTA_DATA: host.dataRoot || '',
    SUTARTA_PROJECT_ROOT: project.root,
    SUTARTA_SESSION: sessionId || '',
    SUTARTA_TRANSCRIPT: host.env.SUTARTA_TRANSCRIPT || '',
    SUTARTA_SHARED: (team && team.error === undefined ? team.url : host.env.SUTARTA_SHARED) || '',
  };
}

/** The call to run in place of this one, or null when there is no sutarta command in it. here: run it now. @param {Ctx} ctx @param {string} command @param {boolean} here @returns {string|null} */
export function inPlaceOf(ctx, command, here) {
  const found = calls(command, ctx.cwd);
  if (!found.length) return null;
  const vars = handed(ctx), plugin = ctx.host.pluginDir || '';
  if (!here || found.length > 1) {
    // For the error when it can't save: is it worth running again on its own, or is it one the hook leaves here anyway?
    const SUTARTA_SANDBOX = plain(byName(command, plugin)) ? 'theirs' : 'again';
    return instead(command, `export ${Object.entries({ ...vars, SUTARTA_SANDBOX }).map(([k, v]) => `${k}=${q(v)}`).join(' ')} PATH=${q(path.join(plugin, 'scripts'))}:"$PATH"\n${command}`);
  }
  const r = spawnSync(process.execPath, [path.join(plugin, 'core/entry.cjs'), 'cli', ...found[0]], { cwd: ctx.cwd, env: { ...process.env, ...vars, SUTARTA_SANDBOX: '' }, encoding: 'utf8', timeout: 25000, maxBuffer: 1024 * 1024 });
  const say = (/** @type {string} */ text, /** @type {string} */ to) => (text ? `printf '%s' ${q(text)}${to}\n` : '');
  return instead(command, `${say(r.stdout || '', '')}${say(r.error ? `sutarta didn't finish: ${r.error.message}\n` : r.stderr || '', ' >&2')}exit ${r.status ?? 1}`);
}
