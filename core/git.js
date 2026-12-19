// @ts-check
// Git calls with a hard time limit and no prompts. A hook must never wait on git.
import { execFileSync } from 'node:child_process';

const ENV = {
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_SSH_COMMAND: 'ssh -oBatchMode=yes -oConnectTimeout=3',
};

// SUTARTA_TIMEOUT_SCALE multiplies every limit (the tests set it: a machine under load can take longer
// than 3 s to start git, and a test must not read that as "not a repo").
// Returns trimmed stdout, or null on any failure (not a repo, timeout, missing git).
/** @param {string} cwd @param {string[]} args @param {{ timeout?: number }} [opts] @returns {string|null} */
export function git(cwd, args, { timeout = 3000 } = {}) {
  // This is for reading. What makes or sends history is checked for secrets first: transports/git.js.
  let i = 0;
  while (args[i] === '-c' || args[i] === '-C') i += 2;
  if (args[i] === 'commit' || args[i] === 'push') throw new Error(`git ${args[i]} goes through transports/git.js`);
  try {
    return execFileSync('git', args, {
      cwd, timeout: timeout * (Number(process.env.SUTARTA_TIMEOUT_SCALE) || 1), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, ...ENV },
    }).replace(/\s+$/, '');
  } catch {
    return null;
  }
}
