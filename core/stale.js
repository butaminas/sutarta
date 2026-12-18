// @ts-check
// Finds instruction lines that no longer match the code: a path that was moved or deleted, or a
// package script that was removed or now only prints a "removed" notice. Runs at session start.
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.js';
import { readSafe } from './lines.js';
import { commands, scriptName } from './shell.js';

/** @import { ListFiles } from './learn.js' */
/** @import { FileLine } from './lines.js' */
/** What a line refers to. @typedef {{ type: 'path'|'file', ref: string } | { type: 'script', ref: string, explicit: boolean, text: string }} Reference */
/** Where a deleted path went (to: null when nowhere). @typedef {{ to: string|null, commit: string, probable?: boolean }} Move */
/** A line that no longer matches the code. @typedef {FileLine & { kind: 'script-missing'|'script-removed'|'moved'|'deleted', ref: string, to?: string|null, commit?: string, probable?: boolean, ids?: { from: string, to: string|null }[] }} Finding */

const PATHISH = /(?:^|[\s(`'"])((?:\.{1,2}\/)?[\w@.+-]+(?:\/[\w@.+-]+)+\/?)(?=$|[\s)`'",;:!?]|\.(?:\s|$))/g;
const FILEISH = /(?:^|[\s(`'"])([\w@+-]+\.(?:js|mjs|cjs|ts|tsx|jsx|vue|py|php|go|rb|rs|java|kt|json|ya?ml|toml|md|sql|sh|css|scss|html))(?=$|[\s)`'",;:!?]|\.(?:\s|$))/g;
const ALREADY_SAYS = /\b(no longer|removed|gone|deleted|replaced|instead of|used to)\b/i;
const REMOVED_WORDS = /\b(removed|deprecated|no longer (exists|available|supported|used)|has moved|was moved|use .{1,60} instead)\b/i;

/** @param {string} p */
function looksLikePlaceholder(p) { return /[*<>{}$]|NNN|xxx|\.\.\.|^https?:|:\/\//i.test(p); }

// References on one line: paths, and package scripts named as commands.
/** @param {string} line */
export function references(line) {
  /** @type {Reference[]} */
  const refs = [];
  for (const m of line.matchAll(PATHISH)) {
    m[1] = m[1].replace(/[.,:;!?]+$/, '');
    const p = m[1].replace(/\/$/, '');
    if (!looksLikePlaceholder(p) && !p.startsWith('/') && !/^\d+(\/\d+)+$/.test(p)) refs.push({ type: 'path', ref: m[1] });
  }
  for (const m of line.matchAll(FILEISH)) if (!looksLikePlaceholder(m[1])) refs.push({ type: 'file', ref: m[1] });
  for (const code of line.matchAll(/`([^`]+)`/g)) {
    for (const c of commands(code[1])) {
      const r = scriptRef(c.argv);
      if (r) refs.push({ type: 'script', ref: r.name, explicit: r.explicit, text: c.argv.join(' ') });
    }
  }
  const seen = new Set();
  return refs.filter((r) => { const k = r.type + ':' + r.ref; if (seen.has(k)) return false; seen.add(k); return true; });
}

// The package script a documented command names, and whether it can only be a script (`npm run x`,
// `pnpm run x`, `npm test`). `pnpm tsc` may run a binary; `pnpm -r build`, `pnpm --filter ui build`
// and `yarn workspace ui dev` run in other packages: not checked against this one.
const OTHER_PACKAGE = new Set(['-r', '--recursive', '--filter', '-F', '-w', '--workspace', '--workspaces', '-ws', '--prefix', '-C', '--dir', '--cwd', 'workspace', 'workspaces']);
/** @param {string[]} argv */
function scriptRef(argv) {
  const name = scriptName(argv);
  if (!name) return null;
  if (argv.some((a) => OTHER_PACKAGE.has(a) || /^--(?:filter|workspace|prefix|dir|cwd)=/.test(a))) return null;
  const explicit = argv.includes('run') || argv.includes('run-script') || name === 'test';
  if (name === 'start' && !explicit) return null; // npm start runs server.js without a script
  return { name, explicit };
}

// The scripts of the package an instruction file belongs to: the nearest package.json at or above it,
// and the folder it is in (relative to the repo).
/** @param {string} root @param {string} file @param {Map<string, Record<string, unknown>|null>} cache @returns {{ scripts: Record<string, unknown>, dir: string }|null} */
function scriptsFor(root, file, cache) {
  let dir = path.dirname(file);
  for (;;) {
    const pj = path.join(root, dir, 'package.json');
    if (!cache.has(pj)) cache.set(pj, fs.existsSync(pj) ? (() => { try { return JSON.parse(fs.readFileSync(pj, 'utf8')).scripts || {}; } catch { return {}; } })() : null);
    const scripts = cache.get(pj);
    if (scripts) return { scripts, dir };
    if (dir === '.' || dir === '' || dir === '/') return null;
    dir = path.dirname(dir);
  }
}

// The scripts a package.json had at a revision (null: no such file or not JSON). rev '' is the working tree.
/** @param {string} root @param {string} rel @param {string} rev @returns {Record<string, unknown>|null} */
function scriptsAt(root, rel, rev) {
  try {
    const text = rev ? git(root, ['show', `${rev}:${rel}`], { timeout: 2000 }) : fs.readFileSync(path.join(root, rel), 'utf8');
    return text ? JSON.parse(text).scripts || {} : null;
  } catch { return null; }
}

// Where a package script that is gone went: under another name, with the same body (certain), or the
// only script added where it was the only one removed (probable). From the working tree against HEAD,
// else from the commit that took it out. null: it was never there (or git can't say).
/** @param {string} root @param {string} dir the package's folder @param {string} name @returns {{ to: string|null, commit: string, probable: boolean }|null} */
export function findScriptMove(root, dir, name) {
  const rel = dir && dir !== '.' ? `${dir}/package.json` : 'package.json';
  const now = scriptsAt(root, rel, '');
  if (!now || name in now) return null;
  let before = scriptsAt(root, rel, 'HEAD');
  let commit = 'not committed yet';
  if (!before || !(name in before)) {
    const sha = git(root, ['log', '-1', '--format=%H', `-S${JSON.stringify(name)}`, '--', rel], { timeout: 2000 });
    before = sha ? scriptsAt(root, rel, `${sha}^`) : null;
    if (!sha || !before || !(name in before)) return null;
    commit = sha.slice(0, 7);
  }
  const added = Object.keys(now).filter((k) => !(k in before));
  const same = added.filter((k) => now[k] === before[name]);
  if (same.length === 1) return { to: same[0], commit, probable: false };
  const gone = Object.keys(before).filter((k) => !(k in now));
  if (added.length === 1 && gone.length === 1) return { to: added[0], commit, probable: true };
  return { to: null, commit, probable: false };
}

// A script that only prints something (no real work) and says it was removed or replaced.
/** @param {unknown} body */
export function isRemovedScript(body) {
  if (typeof body !== 'string' || !REMOVED_WORDS.test(body)) return false;
  const cmds = commands(body);
  return cmds.length > 0 && cmds.every(({ argv }) => {
    const b = path.basename(argv[0] || '');
    return ['echo', 'printf', 'exit', 'true', 'false', ':', '>&2'].includes(b) ||
      (b === 'node' && ['-e', '-p', '--eval', '--print'].includes(argv[1]));
  });
}

/** @param {string} root @param {string} base @param {string} rel */
function exists(root, base, rel) {
  const clean = rel.replace(/\/$/, '');
  return [path.join(root, clean), path.join(root, base, clean)].some((p) => fs.existsSync(p));
}

// Where a deleted path went: the commit that removed it, and the rename git saw there.
/** @param {string} root @param {string} rel @returns {Move|null} */
export function findMove(root, rel) {
  const clean = rel.replace(/^\.\//, '').replace(/\/$/, '');
  const sha = git(root, ['log', '-1', '--format=%H', '--no-renames', '--diff-filter=D', '--', clean], { timeout: 2000 });
  if (!sha) return null;
  const show = git(root, ['show', '-M30%', '--name-status', '--format=', sha], { timeout: 2000 }) || '';
  const added = [];
  for (const line of show.split('\n')) {
    const [st, from, to] = line.split('\t');
    if (/^R\d*/.test(st || '') && from === clean) return { to, commit: sha.slice(0, 7) };
    if (/^R\d*/.test(st || '') && from && from.startsWith(clean + '/')) return { to: to.slice(0, to.length - (from.length - clean.length)), commit: sha.slice(0, 7) };
    if (st === 'A' && from) added.push(from);
  }
  // Rewritten while moved (git sees a delete and an add): one added file of the same kind, under the same top folder (or with the same name), is the move.
  const top = (/** @type {string} */ x) => x.split('/')[0];
  const same = added.filter((a) => path.extname(a) === path.extname(clean) && (path.basename(a) === path.basename(clean) || top(a) === top(clean)));
  if (same.length === 1 && fs.existsSync(path.join(root, same[0]))) return { to: same[0], commit: sha.slice(0, 7), probable: true };
  return { to: null, commit: sha.slice(0, 7) };
}

/** @param {string} text */
const exportedNames = (text) => new Set([...String(text).matchAll(/\b(?:function\*?|class|const|let|var|def|func|fn)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]));

// For identifiers named on the line (`formatWhen()`), what they are called in the moved file.
/** @param {string} root @param {string} line @param {Move} move @param {string} oldRel */
function renamedIdentifiers(root, line, move, oldRel) {
  const ids = [...line.matchAll(/`([A-Za-z_$][\w$]*)(?:\(\))?`/g)].map((m) => m[1]);
  if (!ids.length || !move.to) return [];
  const now = readSafe(path.join(root, move.to));
  const before = git(root, ['show', `${move.commit}^:${oldRel}`], { timeout: 2000 }) || '';
  const oldNames = exportedNames(before), newNames = exportedNames(now);
  const added = [...newNames].filter((n) => !oldNames.has(n));
  /** @type {{ from: string, to: string|null }[]} */
  const out = [];
  for (const id of ids) {
    if (now.includes(id)) continue;
    if (oldNames.has(id) && added.length === 1) out.push({ from: id, to: added[0] });
    else if (oldNames.has(id)) out.push({ from: id, to: null });
  }
  return out;
}

// Scan every instruction file. Returns [{file, line, text, kind, ref, to, note}].
// list: the host's instruction files (host.files.list).
/** @param {string} root @param {ListFiles} list @param {{ maxRefs?: number, budgetMs?: number }} [opts] */
export function scan(root, list, { maxRefs = 200, budgetMs = 3000 } = {}) {
  /** @type {Finding[]} */
  const findings = [];
  const stopAt = Date.now() + budgetMs; // git history lookups stop here: a slow scan must not eat the session start
  const pkgCache = new Map();
  let checked = 0;
  for (const file of list(root)) {
    const base = path.dirname(file);
    const pkgInfo = scriptsFor(root, file, pkgCache);
    const scripts = pkgInfo && pkgInfo.scripts;
    const lines = readSafe(path.join(root, file)).split('\n');
    let inFence = false;
    lines.forEach((text, i) => {
      if (/^\s*```/.test(text)) { inFence = !inFence; return; }
      if (/^---\s*$/.test(text) || REMOVED_WORDS.test(text) || ALREADY_SAYS.test(text)) return; // frontmatter fences; lines that already say it
      for (const r of references(text)) {
        if (++checked > maxRefs) return;
        if (r.type === 'script') {
          if (!scripts) continue;
          if (!(r.ref in scripts)) {
            if (!r.explicit) continue;
            const move = pkgInfo && Date.now() <= stopAt ? findScriptMove(root, pkgInfo.dir, r.ref) : null;
            findings.push({ file, line: i + 1, text, kind: 'script-missing', ref: r.text, ...(move && move.to ? { to: r.text.replace(r.ref, move.to), commit: move.commit, probable: move.probable } : {}) });
          }
          else if (isRemovedScript(scripts[r.ref])) findings.push({ file, line: i + 1, text, kind: 'script-removed', ref: r.text });
          continue;
        }
        if (r.type === 'file' && !text.includes('/' + r.ref) && exists(root, base, r.ref)) continue;
        if (r.type === 'file') continue; // a bare file name without a folder: too ambiguous to call stale
        if (exists(root, base, r.ref)) continue;
        if (Date.now() > stopAt) continue;
        const move = findMove(root, r.ref);
        if (!move) continue; // never existed in git history: probably not a path at all
        const ids = move.to ? renamedIdentifiers(root, text, move, r.ref.replace(/^\.\//, '').replace(/\/$/, '')) : [];
        findings.push({ file, line: i + 1, text, kind: move.to ? 'moved' : 'deleted', ref: r.ref, to: move.to, commit: move.commit, probable: !!move.probable, ids });
      }
    });
  }
  return findings;
}

// One factual line per finding. Every line says "removed", "moved" or "deleted", so it never reads
// as a recommendation of the old thing.
/** @param {Finding} f */
export function describe(f) {
  const where = `${f.file} line ${f.line}`;
  if (f.kind === 'script-removed') return `${where}: \`${f.ref}\` was removed — the script now only prints a notice saying so.`;
  if (f.kind === 'script-missing') return `${where}: \`${f.ref}\` was removed — package.json has no such script${f.to ? `; ${f.probable ? 'probably ' : ''}renamed to \`${f.to}\` (${/^[0-9a-f]{7}$/.test(f.commit || '') ? `commit ${f.commit}` : f.commit})` : ''}.`;
  if (f.kind === 'deleted') return `${where}: \`${f.ref}\` was deleted in commit ${f.commit}.`;
  let s = `${where}: \`${f.ref}\` was ${f.probable ? 'probably ' : ''}moved to \`${f.to}\` (commit ${f.commit})`;
  const ren = (f.ids || []).map((x) => x.to ? `\`${x.from}\` is now \`${x.to}\`` : `\`${x.from}\` no longer exists there`);
  if (ren.length) s += '; ' + ren.join(', ');
  return s + '.';
}

// --- at run time: a command's own output says it is gone ----------------------------------------

const NOTICE = /\b(has been removed|was removed|is removed|no longer (exists|available|supported|works)|is deprecated|has been deprecated|has been renamed|was renamed|has moved|use [`'"]?[^\n`'"]{1,60}[`'"]? instead)\b/i;

// The notice line in a command's output, if the output says the command was removed or replaced.
// A line of the output saying the command that ran was removed or replaced. Runtime and package
// manager warnings (`(node:123) DeprecationWarning`, `npm warn deprecated`) are about something else,
// and the notice must name the command: its script, or its program and first argument.
const NOISE = /^\s*(?:npm (?:warn|WARN|notice)|\(node:\d+\)|\[?DEP\d+|DeprecationWarning|warning |WARN |\s*[✔✖✓✗#]|ok \d|not ok \d)/;
/** @param {string} output @param {string} [commandLine] */
export function removalNotice(output, commandLine = '') {
  const names = new Set();
  for (const c of commands(commandLine)) {
    const n = scriptName(c.argv);
    if (n) names.add(n);
    const base = path.basename(c.argv[0] || '');
    if (!n && base) { names.add(base); if (c.argv[1] && !c.argv[1].startsWith('-')) names.add(c.argv[1]); }
  }
  const named = (/** @type {string} */ line) => [...names].some((n) => new RegExp(`(^|[\\s\`'":])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s\`'":,.])`).test(line));
  for (const line of String(output || '').split('\n').slice(0, 40)) {
    if (line.length >= 300 || NOISE.test(line) || !NOTICE.test(line)) continue;
    if (!commandLine || named(line)) return line.trim();
  }
  return null;
}

// Instruction lines that tell the agent to run this command (by script name or the same words).
/** @param {string} root @param {ListFiles} list @param {string} commandLine */
export function linesRecommending(root, list, commandLine) {
  const want = new Set();
  for (const c of commands(commandLine)) {
    const name = scriptName(c.argv);
    want.add(name ? 'script:' + name : 'cmd:' + c.argv.slice(0, 3).join(' '));
  }
  /** @type {FileLine[]} */
  const hits = [];
  for (const file of list(root)) {
    readSafe(path.join(root, file)).split('\n').forEach((text, i) => {
      if (REMOVED_WORDS.test(text)) return;
      for (const code of text.matchAll(/`([^`]+)`/g)) {
        for (const c of commands(code[1])) {
          const name = scriptName(c.argv);
          const key = name ? 'script:' + name : 'cmd:' + c.argv.slice(0, 3).join(' ');
          if (want.has(key)) { hits.push({ file, line: i + 1, text }); return; }
        }
      }
    });
  }
  return hits;
}
