// @ts-check
// The folder transport: a shared space kept in a folder on this machine. The store reads and writes
// the folder itself, so there is nothing to fetch, commit or push, and nothing leaves the machine.
// Nothing here writes on its own; the folder and its README are made when a project is added.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeChecked, messageOf } from '../store.js';

export const README = `This folder is a Sutarta shared space, used by the Sutarta plugin.

repos.json says which repos it covers; memories/ holds one Markdown file per memory (holds,
task and moment rules, blocks and notes), with who said it, when and why.

Uninstalling the plugin does not remove this folder. To remove it, delete repos.json,
memories/ and this README, or ask the agent to remove the shared space.
`;

// Folders a sync tool copies to other machines (and other people): memory there leaves this machine
// with no yes, and two machines writing at once leave conflicted copies (which the store ignores).
const SYNC_ROOTS = ['Library/Mobile Documents', 'Library/CloudStorage', 'Dropbox', 'OneDrive', 'Google Drive', 'iCloud Drive', 'Box', 'pCloud Drive'];
/** @param {string} dir @param {string} [home] */
export function syncRoot(dir, home = os.homedir()) {
  return SYNC_ROOTS.find((r) => { const p = path.join(home, r); return dir === p || dir.startsWith(p + path.sep); }) || null;
}

// loc: location as configured, path resolved.
/** @param {import('../types.js').FolderLocation} loc @returns {import('./index.js').Transport} */
export function folderTransport(loc) {
  const dir = loc.path;
  const ready = () => { try { return fs.statSync(dir).isDirectory(); } catch { return false; } };
  return {
    kind: 'folder', id: loc.id, url: loc.location, location: loc.location, dir, leavesMachine: false, lockPath: path.join(dir, '.lock'),
    ready,
    begin: () => ({}),
    prepare: () => ({}),
    // Before a project is added: the folder, with a README saying what it is (one already there is kept).
    ensure() {
      try {
        if (!fs.existsSync(path.join(dir, 'README'))) writeChecked(path.join(dir, 'README'), README);
      } catch (e) { return { error: messageOf(e), step: 'reach' }; }
      return { dir };
    },
    record: () => ({ ok: true, nothing: true }),
    send: () => ({ ok: true, nothing: true }),
    sendLater() {},
    status() {
      const lines = [ready() ? `  folder: ${dir}` : `  folder: ${dir} (not made yet; it is made when a project is added)`];
      const sync = syncRoot(dir);
      if (sync) lines.push(`  warning: this folder is under ~/${sync}, which a sync tool copies to other machines: what is recorded here leaves this machine, and two machines writing at once can leave conflicted copies (those are ignored). For more than one machine, a private git repo is the better place.`);
      return lines;
    },
  };
}
