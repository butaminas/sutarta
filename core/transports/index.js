// @ts-check
// Transports: where a shared space is kept. Each gives the store a local folder (dir) holding the
// repo list and memories/, which the store reads and writes directly, and does whatever keeping it
// elsewhere needs around that. A later transport (an S3 bucket, say) fits the same shape: dir is a
// local copy, prepare downloads, record and send upload.
/** @import { EnvValue, FolderLocation, GitLocation, Location } from '../types.js' */

/**
 * @typedef {object} Transport
 * @property {'git'|'folder'} kind
 * @property {string} id               a short hash of the location
 * @property {string} url              the location as configured (a git URL, or a folder as written)
 * @property {string} location         the same
 * @property {string} dir              where the repo list and memories/ are read and written
 * @property {boolean} leavesMachine   whether what is written leaves this machine (then the person's yes is needed)
 * @property {string} lockPath         the lock folder for writes under dir
 * @property {number} [lockStaleMs]    how old that lock is before it counts as left by a dead process (default 10 s)
 * @property {() => boolean} ready     dir has a readable copy
 * @property {(opts?: { source?: string|null }) => BeginResult} begin    session start
 * @property {(opts?: { left?: number, source?: string|null }) => SyncResult} prepare  begin, waiting up to `left` ms for it
 * @property {(opts?: { envValues?: EnvValue[] }) => EnsureResult} ensure   before a project is added
 * @property {(message: string, opts?: { envValues?: EnvValue[], wait?: boolean, paths?: string[]|null }) => SendResult} record  after the store wrote under dir
 * @property {(opts?: { envValues?: EnvValue[], timeout?: number }) => SendResult} send   send what was recorded now
 * @property {() => void} sendLater    send it in the background
 * @property {() => string[]} status   lines for the status command
 */
/** How a sync went ({}: nothing to say). @typedef {{ error?: string, cloneError?: string|null, pending?: boolean }} SyncResult */
/**
 * A sync that goes on after the session stops waiting. first: there is no copy yet.
 * @typedef {{ first: boolean, done: () => boolean, result: () => SyncResult }} SyncJob
 */
/** @typedef {SyncResult & { job?: SyncJob }} BeginResult */
/** @typedef {{ dir: string, error?: undefined } | { error: string, step: 'reach'|'fetch', dir?: undefined }} EnsureResult */
/** refused: files left out because they look like they hold a secret. @typedef {{ ok?: boolean, nothing?: boolean, refused?: number, error?: string }} SendResult */

import { lookFirst } from '../secretset.js';
import { gitTransport } from './git.js';
import { folderTransport } from './folder.js';

/** @param {Location} loc @param {string} data @returns {Transport} */
export function transportFor(loc, data) {
  lookFirst(data);
  if (loc.kind === 'folder') return folderTransport(loc);
  return gitTransport(loc, data);
}
