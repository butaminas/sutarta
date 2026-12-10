// The folder transport: a shared memory kept in a folder on this machine. The store reads and writes
// the folder itself, so there is nothing to fetch, commit or push, and nothing leaves the machine.
// Nothing here writes on its own; the folder and its README are made when a project is added.
import fs from 'node:fs';
import path from 'node:path';
import { writeChecked } from '../store.js';

export const README = `This folder is a Sutarta shared memory, used by the Sutarta plugin.

The repo list says which repos it covers; memories/ holds one Markdown file per memory (holds,
task and moment rules, blocks and notes), with who said it, when and why.

Uninstalling the plugin does not remove this folder. To remove it, delete the repo list,
memories/ and this README, or ask the agent to remove the shared memory.
`;

// loc: { kind: 'folder', location (as configured), path (resolved), id }.
export function folderTransport(loc) {
  const dir = loc.path;
  const ready = () => { try { return fs.statSync(dir).isDirectory(); } catch { return false; } };
  return {
    kind: 'folder', id: loc.id, url: loc.location, location: loc.location, dir, leavesMachine: false, lockPath: path.join(dir, '.lock'),
    ready,
    prepare: () => ({}),
    // Before a project is added: the folder, with a README saying what it is (one already there is kept).
    ensure() {
      try {
        if (!fs.existsSync(path.join(dir, 'README'))) writeChecked(path.join(dir, 'README'), README);
      } catch (e) { return { error: e.message, step: 'reach' }; }
      return { dir };
    },
    record: () => ({ ok: true, nothing: true }),
    send: () => ({ ok: true, nothing: true }),
    sendLater() {},
    status: () => [ready() ? `  folder: ${dir}` : `  folder: ${dir} (not made yet; it is made when a project is added)`],
  };
}
