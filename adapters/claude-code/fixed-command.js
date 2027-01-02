// @ts-check
// The `sutarta` command of a session. An update puts the new version in a folder next to the old one and later deletes
// the old one, but what a session has on its PATH stays. So it gets this small command from the data folder, which
// looks for the newest version each time it runs.
import fs from 'node:fs';
import path from 'node:path';
import { writeScript } from '../../core/store.js';
import { STARTER } from '../../core/approval.js';

const q = (/** @type {string} */ x) => `'${x.replace(/'/g, `'\\''`)}'`;
// .orphaned_at: Claude Code's mark on a version it no longer uses. One with it is taken only when there is no other.
const script = (/** @type {string} */ versions) => `#!/bin/sh
${STARTER}. Written by sutarta at a session's start.
all=${q(versions)}
newest() {
  ls "$all" 2>/dev/null | grep -E '^[0-9]+\\.[0-9]+\\.[0-9]+$' | sort -t. -k1,1nr -k2,2nr -k3,3nr | while IFS= read -r v; do
    [ -f "$all/$v/scripts/sutarta" ] || continue
    [ "$1" = used ] && [ -e "$all/$v/.orphaned_at" ] && continue
    printf '%s\\n' "$v"; break
  done
}
v=$(newest used); [ -n "$v" ] || v=$(newest any)
[ -n "$v" ] || { echo "sutarta isn't installed in $all any more, so nothing was done. Restart Claude Code, or install the plugin again." >&2; exit 1; }
exec sh "$all/$v/scripts/sutarta" "$@"
`;

/** The folder to put on the PATH. A copy that isn't in a folder per version (run from a checkout), or a data folder that can't be written: its own scripts. @param {string} root @param {string|null} data */
export function commandDir(root, data) {
  const own = path.join(root, 'scripts');
  if (!data || !/^\d+\.\d+\.\d+$/.test(path.basename(root))) return own;
  const file = path.join(data, 'bin', 'sutarta'), text = script(path.dirname(root));
  try {
    let now = '';
    try { now = fs.readFileSync(file, 'utf8'); } catch { /* not there yet */ }
    if (now !== text) writeScript(file, text);
    fs.accessSync(file, fs.constants.X_OK);
    return path.dirname(file);
  } catch { return own; }
}
