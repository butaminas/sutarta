// @ts-check
// Who reads a message in the background for sutarta (core/judge.js): the person's own command
// (SUTARTA_JUDGE), or Claude Haiku through their own Claude Code login, as one bare call: no tools, no
// settings, plugins or hooks, no MCP servers, nothing saved.
import path from 'node:path';

/** @import { Env } from '../../core/host.js' */
/** @import { Judge } from '../../core/judge.js' */

const OFF = /^(?:off|0|false|no|none)$/i;
const HAIKU = ['-p', '--model', 'haiku', '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence', '--max-turns', '1',
  '--system-prompt', 'You classify one message. You answer with the label you are asked for and nothing else.'];
// The session's own marks, so the call is a plain one; and the plugin's.
const WITHOUT = '^(?:CLAUDECODE$|CLAUDE_CODE_(?:ENTRYPOINT|SESSION|CHILD|MESSAGING|SSE|PLUGIN|EMIT|ENABLE_SDK)|CLAUDE_PLUGIN_|CLAUDE_PROJECT_DIR$|CLAUDE_ENV_FILE$|CLAUDE_EFFORT$|SUTARTA_)';

/** @param {Env} env @returns {Judge[]} */
export function judges(env) {
  const own = String(env.SUTARTA_JUDGE || '').trim();
  if (OFF.test(own)) return [];
  if (own && !/^haiku$/i.test(own)) return [{ by: 'own', shell: own, env: { SUTARTA_JUDGING: '1' } }];
  // The Claude Code that runs this session, when it is one program (an npm install runs through Node).
  const exe = String(env.CLAUDE_CODE_EXECPATH || '');
  return [{ by: 'haiku', command: [exe && !/^node(?:\.exe)?$|\.c?js$/.test(path.basename(exe)) ? exe : 'claude', ...HAIKU], without: WITHOUT,
    env: { SUTARTA_JUDGING: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', ENABLE_CLAUDEAI_MCP_SERVERS: 'false', DISABLE_AUTOUPDATER: '1', MAX_THINKING_TOKENS: '0' } }];
}
