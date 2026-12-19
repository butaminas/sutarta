// @ts-check
// Everything sutarta sends out goes through here: what a hook hands the host, what the command prints,
// what a judge is asked, what the host is told to save. Values sutarta knows from .env files are taken
// out (secretset.js); while that set is incomplete, whatever looks like a credential is too. The only
// module that writes to stdout or stderr, and, with the git modules, the only one that starts programs.
import { spawn, spawnSync } from 'node:child_process';
import { redact, findSecrets, ordinaryValue } from './secrets.js';
import { secrets } from './secretset.js';

/** @import { SpawnSyncOptionsWithStringEncoding, SpawnSyncReturns } from 'node:child_process' */
/** @import { SecretKind } from './types.js' */

function rules() {
  const set = secrets();
  // An ordinary word that is also a stock password (postgres) is left in what is read.
  return { envValues: set.env.filter((e) => !ordinaryValue(e)), kinds: set.complete ? /** @type {SecretKind[]} */ (['env', 'shape']) : null };
}

/** The one filter of outgoing text. @param {string} text */
export const outward = (text) => redact(text, rules()).text;
/** @param {string} text */
const known = (text) => findSecrets(text, { envValues: rules().envValues, envOnly: true }).length > 0;

const line = (/** @type {string} */ s) => (s.endsWith('\n') ? s : s + '\n');
/** @param {string} text */
export const say = (text) => { process.stdout.write(line(outward(text))); };
/** @param {string} text */
export const warn = (text) => { process.stderr.write(line(outward(text))); };

// A hook's answer: every string in it is filtered. echo: keys holding the call's own input, handed back
// for the host to run as it is (the agent wrote it, and a command with a piece cut out is another one).
/** @param {unknown} value @param {{ echo?: string[] }} [opts] */
export function sayJson(value, { echo = [] } = {}) {
  /** @type {(v: unknown) => unknown} */
  const walk = (v) => {
    if (typeof v === 'string') return outward(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, echo.includes(k) ? x : walk(x)]));
    return v;
  };
  process.stdout.write(JSON.stringify(walk(value)));
}

// Ask a model (a judge). Not asked at all while the set of values is incomplete.
/** @param {string} command @param {string[]} args @param {string} input @param {Omit<SpawnSyncOptionsWithStringEncoding, 'input'>} options @returns {SpawnSyncReturns<string>|null} */
export function askModel(command, args, input, options) {
  if (!secrets().complete) return null;
  return spawnSync(command, args, { ...options, input: outward(input) });
}

// Run a host's own command with values for it to keep. Refused when they hold a known value.
/** @param {string} command @param {string[]} args @param {string} input @param {Omit<SpawnSyncOptionsWithStringEncoding, 'input'>} options @returns {SpawnSyncReturns<string>|{ refused: true }} */
export function runHost(command, args, input, options) {
  if (known(input)) return { refused: true };
  return spawnSync(command, args, { ...options, input });
}

// Start sutarta again, on its own, and don't wait. Its stdin stays inside sutarta.
/** @param {string[]} args @param {{ input?: string|null, cwd?: string }} [opts] */
export function runSelf(args, { input = null, cwd } = {}) {
  // Node's test runner marks its own processes with NODE_TEST_*, and a child that inherits that waits
  // on the runner instead of exiting.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('NODE_TEST_')));
  const child = spawn(process.execPath, args, { detached: true, cwd, env, stdio: [input === null ? 'ignore' : 'pipe', 'ignore', 'ignore'] });
  child.on('error', () => { /* retried next time */ });
  if (child.stdin) { child.stdin.on('error', () => { /* retried next time */ }); child.stdin.end(input); }
  child.unref();
}
