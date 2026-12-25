// @ts-check
// The sutarta command's front: picks the host (SUTARTA_HOST, see index.js), builds it from the
// environment its session start handed over, and runs core/cli.js.
import { main as run } from '../core/cli.js';
import { MARKS, loadHost } from './index.js';

/** @param {string[]} argv @param {import('../core/host.js').Env} [env] */
export async function main(argv, env = process.env) {
  const m = await loadHost(env.SUTARTA_HOST);
  const host = m.createHost({ env, transcriptPath: env.SUTARTA_TRANSCRIPT || null });
  return run(argv, { host, marks: MARKS });
}
