// Transports: where a shared memory is kept. Each gives the store a local folder (dir) holding the
// repo list and memories/, which the store reads and writes directly, and does whatever keeping it
// elsewhere needs around that. A later transport (an S3 bucket, say) fits the same shape: dir is a
// local copy, prepare downloads, record and send upload.
//
// @typedef {object} Transport
// @property {'git'|'folder'} kind
// @property {string} id               a short hash of the location
// @property {string} url              the location as configured (a git URL, or a folder as written)
// @property {string} dir              where the repo list and memories/ are read and written
// @property {boolean} leavesMachine  whether what is written leaves this machine (then the person's yes is needed)
// @property {string} lockPath         the lock folder for writes under dir
// @property {number} [lockStaleMs]    how old that lock is before it counts as left by a dead process (default 10 s)
// @property {() => boolean} ready     dir has a readable copy
// @property {(opts) => object} begin    session start: { source } → {} | { error } | { cloneError } | { pending } | { job }
//                                       job: { first (no copy yet), done(), result() → {} | { error } | { cloneError } }; it goes on after the session stops waiting
// @property {(opts) => object} prepare  begin, waiting up to { left } ms for it
// @property {(opts) => object} ensure   before a project is added: { envValues } → { dir } | { error, step }
// @property {(message, opts) => object} record  after the store wrote under dir: { envValues, wait } → { ok, nothing, refused } | { error }
// @property {(opts) => object} send   send what was recorded now: { envValues, timeout } → { ok, nothing } | { error }
// @property {() => void} sendLater    send it in the background
// @property {() => string[]} status   lines for the status command
import { gitTransport } from './git.js';
import { folderTransport } from './folder.js';

// loc: { kind: 'git', url, id } or { kind: 'folder', location, path, id }.
export function transportFor(loc, data) {
  if (loc.kind === 'folder') return folderTransport(loc, data);
  return gitTransport(loc, data);
}
