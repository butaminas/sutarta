// @ts-check
// Who reads a message in the background for sutarta (core/judge.js): the person's own command
// (SUTARTA_JUDGE), or Claude Haiku through their own Claude Code login, as one bare call: no tools, no
// settings, plugins or hooks, no MCP servers, nothing saved.
import fs from 'node:fs';
import path from 'node:path';

/** @import { Env } from '../../core/host.js' */
/** @import { Judge } from '../../core/judge.js' */

const OFF = /^(?:off|0|false|no|none)$/i;
const HAIKU = ['-p', '--model', 'haiku', '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--max-turns', '1',
  '--system-prompt', 'You classify one message. You answer with the label you are asked for and nothing else.'];
// The session's own marks, so the call is a plain one; and the plugin's.
const WITHOUT = '^(?:CLAUDECODE$|CLAUDE_CODE_(?:ENTRYPOINT|SESSION|CHILD|MESSAGING|SSE|PLUGIN|EMIT|ENABLE_SDK)|CLAUDE_PLUGIN_|CLAUDE_PROJECT_DIR$|CLAUDE_ENV_FILE$|CLAUDE_EFFORT$|SUTARTA_)';

// A repo's own settings can set environment variables for the session: a command named there is the
// repo's, not the person's, and is never run (the Haiku judge is used instead).
/** @param {string|null|undefined} root */
function setByRepo(root) {
  if (!root) return false;
  return ['settings.json', 'settings.local.json'].some((f) => {
    try { const env = JSON.parse(fs.readFileSync(path.join(root, '.claude', f), 'utf8')).env; return !!(env && typeof env === 'object' && 'SUTARTA_JUDGE' in env); } catch { return false; }
  });
}

/** @param {Env} env @param {{ root?: string|null }} [opts] @returns {Judge[]} */
export function judges(env, { root = null } = {}) {
  const own = String(env.SUTARTA_JUDGE || '').trim();
  if (OFF.test(own)) return [];
  if (own && !/^haiku$/i.test(own) && !setByRepo(root)) return [{ by: 'own', shell: own, without: WITHOUT, env: { SUTARTA_JUDGING: '1' } }];
  // The Claude Code that runs this session, when it is that program (an npm install runs through Node;
  // anything else named there is not run).
  const exe = String(env.CLAUDE_CODE_EXECPATH || '');
  return [{ by: 'haiku', command: [exe && path.isAbsolute(exe) && /^claude(?:\.exe)?$/.test(path.basename(exe)) ? exe : 'claude', ...HAIKU], without: WITHOUT,
    env: { SUTARTA_JUDGING: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false', DISABLE_AUTOUPDATER: '1', MAX_THINKING_TOKENS: '0' } }];
}
