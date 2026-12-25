// Runs a test on a disk that takes other cases and forms of a name for one file: the real one where it does (macOS), else
// a simulated one (one-case-disk.cjs), here and in every process started.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { PRELOADED, REPO, tmpdir } from '../helpers.mjs';

const probe = tmpdir('Probe-');
fs.writeFileSync(path.join(probe, 'caf\u00e9'), '');
/** This disk takes café and CAFÉ for one file; and é written as one character and as two. */
export const CASES = fs.existsSync(path.join(probe, 'CAF\u00e9')), FORMS = fs.existsSync(path.join(probe, 'cafe\u0301'));
export function onOneCaseDisk(fn) {
  if (CASES && FORMS) return fn();
  const lib = path.join(REPO, 'tests/lib/one-case-disk.cjs'), was = {};
  for (const k of ['lstatSync', 'statSync', 'existsSync', 'readFileSync', 'readdirSync']) was[k] = fs[k];
  const { native } = fs.realpathSync, require = createRequire(import.meta.url);
  process.env.NODE_OPTIONS = `${PRELOADED.NODE_OPTIONS} --require "${lib}"`;
  delete require.cache[lib]; require(lib);
  try { return fn(); } finally { Object.assign(fs, was); fs.realpathSync.native = native; process.env.NODE_OPTIONS = PRELOADED.NODE_OPTIONS; }
}
