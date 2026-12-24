// @ts-check
// `sutarta check`: does what is staged break a rule (a held file, a blocked one)? And the git hook that
// runs it before a commit (in git's own hooks folder, never committed). Both work without the agent: the
// rules come from this machine's store and the shared spaces it reads. A teammate gets the check by
// installing sutarta; a rule of a shared space reaches them through that space.
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.js';
import { over, hitsPath } from './rules.js';
import { writeScript, removeFile } from './store.js';

/** @import { Memory } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */

// Every staged path, a renamed file under both its names.
/** @param {string} root @returns {string[]|null} */
export function staged(root) {
  const out = git(root, ['diff', '--cached', '--name-only', '--no-renames', '-z'], { timeout: 15000 });
  return out === null ? null : out.split('\0').filter(Boolean);
}

// The rules in force in a repo: this machine's, and those of the shared spaces it reads.
/** @param {{ root: string, store: Store|null, host: Host, kind?: string[] }} at @returns {Memory[]} */
export function inForce({ root, store, kind = ['hold', 'block'] }) {
  return (store ? store.list({ kind }) : [])
    .filter((m) => { try { return !over(m, { root, home: store?.team?.name }); } catch { return true; } });
}

/** @typedef {{ file: string, rule: Memory }} Broken */
// own: holds that wait for the branch checked out now. Work on that branch is what they wait for.
/** @param {{ root: string, store: Store|null, host: Host }} at @returns {{ files: string[], broken: Broken[], own: Memory[] }|null} */
export function checkStaged({ root, store, host }) {
  const files = staged(root);
  if (!files) return null;
  if (!files.length) return { files, broken: [], own: [] };
  const on = git(root, ['symbolic-ref', '--short', '-q', 'HEAD']);
  /** @type {Broken[]} */
  const broken = [];
  /** @type {Set<Memory>} */
  const own = new Set();
  const rules = inForce({ root, store, host });
  for (const file of files) {
    for (const rule of rules) {
      if (!hitsPath(file, rule.meta.paths, root)) continue;
      if (rule.meta.kind === 'hold' && rule.meta.branch && rule.meta.branch === on) own.add(rule);
      else broken.push({ file, rule });
    }
  }
  return { files, broken, own: [...own] };
}

// --- the git hook -----------------------------------------------------------------------------------

const MARK = '# sutarta check';
/** A word for the shell. @param {string} x */
const q = (x) => `'${String(x).replace(/'/g, `'\\''`)}'`;

// The folder git runs this repo's hooks from, and whether it is git's own (not one the project keeps).
/** @param {string} root */
function hooksAt(root) {
  const at = git(root, ['rev-parse', '--git-path', 'hooks']);
  if (!at) return null;
  const set = git(root, ['config', '--get', 'core.hooksPath']);
  return { file: path.join(path.resolve(root, at), 'pre-commit'), set: set || null };
}

// It looks for the plugin where it was installed from, then for another version next to it (an update
// puts each version in a folder of its own). Without the plugin or Node it lets the commit through and
// says so: a missing tool must not stop anyone's work. Only a broken rule (exit code 5) does.
/** @param {string} plugin @param {string|null} data @param {string} host whose rules these are */
const script = (plugin, data, host) => `#!/bin/sh
${MARK}: stops a commit that changes a file a rule of this repo protects.
# Taken out with: sutarta hook remove. Skipped once with: git commit --no-verify.
dir=\${SUTARTA_DIR:-${q(plugin)}}
${/^\d+\.\d+/.test(path.basename(plugin)) ? `if [ ! -f "$dir/scripts/sutarta" ]; then
  dir=
  for x in ${q(path.dirname(plugin))}/*/; do
    [ -f "$x/scripts/sutarta" ] && { [ -z "$dir" ] || [ "$x" -nt "$dir" ]; } && dir=\${x%/}
  done
fi
` : ''}if [ ! -f "$dir/scripts/sutarta" ]; then
  echo "sutarta check skipped: its folder is gone (set SUTARTA_DIR, or install the hook again)." >&2
  exit 0
fi
${data ? `[ -n "\${SUTARTA_DATA:-}" ] || { SUTARTA_DATA=${q(data)} SUTARTA_HOST=${q(host)}; export SUTARTA_DATA SUTARTA_HOST; }\n` : ''}sh "$dir/scripts/sutarta" check
[ $? -eq 5 ] && exit 1
exit 0
`;

/** @param {string} root @returns {{ file: string, state: 'none'|'ours'|'other', set: string|null }|null} */
export function hookState(root) {
  const at = hooksAt(root);
  if (!at) return null;
  let text = null;
  try { text = fs.readFileSync(at.file, 'utf8'); } catch { /* none */ }
  return { ...at, state: text === null ? 'none' : text.includes(MARK) && text.startsWith('#!/bin/sh\n' + MARK) ? 'ours' : 'other' };
}
/** @param {string} root @param {{ plugin: string, data: string|null, host: string }} from */
export function installHook(root, { plugin, data, host }) {
  const s = hookState(root);
  if (s && s.state !== 'other') writeScript(s.file, script(plugin, data, host));
  return s;
}
/** @param {string} root */
export function removeHook(root) {
  const s = hookState(root);
  if (s && s.state === 'ours') removeFile(s.file);
  return s;
}
/** The one line for a hook that is already there. @param {{ plugin: string, data: string|null, host: string }} from */
export const hookLine = ({ plugin, data, host }) => `${data ? `SUTARTA_DATA=${q(data)} SUTARTA_HOST=${q(host)} ` : ''}sh ${q(path.join(plugin, 'scripts/sutarta'))} check || exit 1`;
