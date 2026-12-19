// @ts-check
// The sutarta command's front: picks the host (SUTARTA_HOST, see index.js), builds it from the
// environment its session start handed over, and runs core/cli.js.
import { main as run } from '../core/cli.js';
import { readIdentity, Store } from '../core/store.js';
import { identify } from '../core/project.js';
import { loadHost } from './index.js';

/** @param {string[]} argv @param {import('../core/host.js').Env} [env] */
export async function main(argv, env = process.env) {
  const m = await loadHost(env.SUTARTA_HOST);
  // Both the transcript and any direct-input history beside it come from SessionStart.
  const data = env.SUTARTA_DATA || env.CLAUDE_PLUGIN_DATA;
  const root = env.SUTARTA_PROJECT_ROOT || process.cwd();
  let transcriptPath = null;
  if (data && env.SUTARTA_SESSION) {
    const project = readIdentity(data, root) || identify(root);
    transcriptPath = new Store({ data, project }).getSession(env.SUTARTA_SESSION).transcriptPath || null;
  }
  const host = m.createHost({ env, transcriptPath });
  return run(argv, { host });
}
