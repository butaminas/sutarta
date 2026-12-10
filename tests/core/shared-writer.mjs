// One agent writing to a shared folder, for shared-concurrency.test.mjs. Run as a separate process:
//   node shared-writer.mjs <data root> <project root> <folder> <memories> <block id> <breaches>
// It connects its repo, writes <memories> holds, then raises the block's breach count <breaches> times.
import { identify } from '../../core/project.js';
import { openStore } from '../../core/store.js';
import { teamConfig, connect } from '../../core/team.js';

const [data, root, folder, n, block, b] = process.argv.slice(2);
const env = { SUTARTA_SHARED: folder };
const project = identify(root);
const c = connect(data, teamConfig(env, { dataRoot: data }), project, {});
if (c.error) { console.error(c.error); process.exit(1); }
const ids = [];
for (let i = 0; i < Number(n); i++) {
  // A fresh store each time, as each hook is a fresh process.
  const store = openStore(project, { data, env, push: 'none' });
  ids.push(store.write({ kind: 'hold', decided_by: ['me'], said_at: '2026-12-10', paths: [`f${i}/**`], until: 'the person says so' }, `hold ${i} from ${process.pid}`).meta.id);
}
for (let i = 0; i < Number(b); i++) {
  const store = openStore(project, { data, env, push: 'none' });
  store.update(block, (m) => ({ breaches: (m.breaches || 1) + 1 }));
}
process.stdout.write(JSON.stringify({ name: c.name, ids }));
