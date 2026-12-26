// The temp folders of the tests. Each process removes the ones it made when it ends, also after a failure, a timeout or
// Ctrl-C (not after a kill -9). Only the paths it made and remembers: it never looks for others by their name.
// TEST_KEEP=1 keeps them, and says where they are.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** @type {Set<string>} */
const made = new Set();

/** A new temp folder, gone when this process ends. @param {string} prefix */
export function tempDir(prefix) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  made.add(dir);
  return dir;
}

// A test may have closed a folder (chmod), which then can't be emptied. No link is followed.
/** @param {string} dir */
function reopen(dir) {
  if (!fs.lstatSync(dir).isDirectory()) return;
  fs.chmodSync(dir, 0o700);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) reopen(path.join(dir, e.name));
}
/** @param {string} dir */
export function removeDir(dir) {
  const rm = () => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); // a hook's background job may still write there
  try { rm(); } catch { reopen(dir); rm(); }
}

process.on('exit', () => {
  if (process.env.TEST_KEEP) { if (made.size) process.stderr.write(`kept: ${[...made].join(' ')}\n`); return; }
  for (const dir of made) try { removeDir(dir); } catch (e) { process.stderr.write(`not removed: ${dir} (${/** @type {Error} */ (e).message})\n`); }
});
// Without a listener, a signal ends the process with no 'exit'. With one, a process stuck in a loop never gets to it: kill -9.
for (const [signal, code] of /** @type {const} */ ([['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]])) process.once(signal, () => process.exit(code));
