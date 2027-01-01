// @ts-check
// Does a rule about to be saved cover anything in this project? A hold on 'footer*' where the file is ui/footer.html, or
// a block on 'reset script' where the command is `npm run reset`, would be saved, said to be in force, and stop nothing.
// Code knows which files and commands there are; which of them was meant, the agent judges (asked once, as
// for doubles in replace.js). What can't be known from here (a file outside the project, a program this machine doesn't
// have) is never called wrong, and what git ignores counts as there: a rule on .env or dist/ is a good one.
import fs from 'node:fs';
import path from 'node:path';
import { list } from './args.js';
import { asksOnce, drafted } from './replace.js';
import { expandBraces, globPrefix, globToRegExp, matches, matchesAny, reaches } from './glob.js';
import { git } from './git.js';
import { reasonUnsaid } from './heard.js';
import { withDrafts } from './remarks.js';
import { gitlinks } from './repos.js';
import { UNKNOWN, asScript, canonical, fileAt, stem, taskWords } from './rules.js';
import { findSecrets, redact } from './secrets.js';
import { commands, isShell, scriptName } from './shell.js';
import { isRemovedScript } from './stale.js';
import { manifest, oneLine } from './team.js';

/** @import { Store } from './store.js' */
/** What a rule covers nothing with: patterns of --paths, commands of --run. doubt: one may well be meant as it is. @typedef {{ paths: string[], runs: string[], doubt: boolean }} Misses */
/** Something that is here, and the words it goes by: its own name's, and those around it. @typedef {{ shown: string, own: string[], around: string[] }} Thing */

const SKIP = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', '.venv', 'venv', 'target', '.cache']);
// Whether any file of a repo matches these globs (a walk that stops at the first match, skipping
// .git and dependency and build folders, at most 20,000 entries: past that it says yes).
/** @param {string} root @param {string[]} globs */
export function anyFileMatches(root, globs) {
  let seen = 0;
  /** @param {string} dir @param {string} rel @returns {boolean} */
  const walk = (dir, rel) => {
    /** @type {fs.Dirent[]} */
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
    for (const e of entries) {
      if (++seen > 20000) return true;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP.has(e.name) && (matchesAny(globs, r, root) || walk(path.join(dir, e.name), r))) return true; }
      else if (matchesAny(globs, r, root)) return true;
    }
    return false;
  };
  return walk(root, '');
}

/** A program name that resolves: a path to a file, or a name found on PATH. @param {string} prog */
export function onPath(prog) {
  if (!prog || !/^[\w./+-]+$/.test(prog)) return false;
  if (prog.includes('/')) return fs.existsSync(prog);
  return String(process.env.PATH || '').split(path.delimiter).some((d) => { try { return fs.statSync(path.join(d, prog)).isFile(); } catch { return false; } });
}

// --- what is here --------------------------------------------------------------------------------------------

// Git's files and the new ones, from the root; null: git can't say. A repo in this one is one entry.
/** @param {string} root @returns {string[]|null} */
const gitFiles = (root) => git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { timeout: 10000 })?.split('\0').filter(Boolean).map((f) => f.replace(/\/$/, '')) ?? null;
// What git ignores and is there, a whole folder as one entry.
/** @param {string} root */
const ignoredHere = (root) => git(root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory'], { timeout: 10000 })?.split('\0').filter(Boolean).map((f) => f.replace(/\/$/, '')) ?? [];
/** @param {string} root */
const submodules = (root) => gitlinks(root).slice(0, 200);
/** Would git ignore it by its name, were it there? A .gitignore that starts with everything (/*) and lists what is kept says nothing about a name. @param {string} root @param {string} rel */
function wouldIgnore(root, rel) {
  const at = rel.replace(/\/+$/, ''); // and what would be in it: `dist/` there is only for a folder, and git can't tell that this is one
  const by = at ? git(root, ['check-ignore', '-v', '--', at, `${at}/x`]) : null;
  return !!by && by.split('\n').some((l) => { const pattern = /^.*?:\d+:(.*)\t/.exec(l)?.[1]; return !!pattern && !pattern.startsWith('!') && !/^[/*]*$/.test(pattern); });
}

/** The files of a folder without git, but for dependency and build folders: at most 20,000 entries. @param {string} root */
function walked(root) {
  /** @type {string[]} */
  const files = [], dirs = [''];
  for (let seen = 0, dir; seen < 20000 && (dir = dirs.shift()) !== undefined;) {
    /** @type {fs.Dirent[]} */
    let entries = [];
    try { entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { /* closed: nothing of it */ }
    seen += entries.length;
    for (const e of entries) if (!e.isDirectory()) files.push(path.posix.join(dir, e.name)); else if (!SKIP.has(e.name)) dirs.push(path.posix.join(dir, e.name));
  }
  return files;
}
/** The project's files, read once for a command. @param {string} root */
function project(root) {
  /** @type {string[]|null|undefined} */
  let files;
  const all = () => (files === undefined ? (files = gitFiles(root)) : files);
  const text = (/** @type {string} */ f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } };
  /** @returns {Record<string, unknown>} */
  const scriptsIn = (/** @type {string} */ f) => { try { return JSON.parse(text(f)).scripts || {}; } catch { return {}; } };
  /** @type {string[]|undefined} */
  let inner;
  const packages = () => [...new Set(['package.json', ...(all() || []).filter((f) => path.basename(f) === 'package.json').slice(0, 200), ...submodules(root).map((d) => `${d}/package.json`)])].reverse();
  /** @returns {Record<string, unknown>} */
  const asked = (/** @type {string} */ f) => { try { const p = JSON.parse(text(f)); return { ...p.dependencies, ...p.devDependencies }; } catch { return {}; } };
  const first = (/** @type {string[]} */ names) => names.find((f) => fs.existsSync(path.join(root, f))) || '';
  // The names a file of recipes gives, or null when it may get more from elsewhere.
  const recipes = (/** @type {string} */ file, /** @type {RegExp} */ more, /** @type {RegExp} */ line) => { const t = text(file); return more.test(t) ? null : [...t.matchAll(line)].flatMap((m) => m[1].trim().split(/\s+/)).map((n) => n.replace(/\\(?=[:#])/g, '')).filter((n) => !n.startsWith('.')); };
  return {
    root, all,
    // For what comes nearest, also in a folder without git.
    seen: () => all() || walked(root),
    // A workspace's packages have scripts of their own, and so have submodules; a rule goes by the script's name.
    packages: () => Object.assign({}, ...packages().map(scriptsIn)),
    // The files of its submodules: a rule here covers those too.
    inner: () => (inner ??= submodules(root).flatMap((d) => (gitFiles(path.join(root, d)) || []).map((f) => `${d}/${f}`))),
    // Does the project use this program: what one of its scripts starts, or a package it asks for?
    uses: (/** @type {string} */ prog) => packages().some((f) => Object.values(scriptsIn(f)).some((b) => typeof b === 'string' && commands(b).some((c) => c.argv[0] === prog)) || Object.hasOwn(asked(f), prog)),
    // Has it anything yet, but for what a repo starts with (a README, dotfiles)?
    begun: () => (all() || walked(root)).some((f) => !f.startsWith('.') && !/\.md$|^(?:licen[cs]e|readme|notice)\b/i.test(f)),
    composer: () => scriptsIn('composer.json'),
    make: () => { const f = first(['GNUmakefile', 'makefile', 'Makefile']); return f ? recipes(f, /^\s*-?s?include\s|^[^\t#=]*%[^=]*:|^[^\t#=:\n]*\$[({][^=\n]*:(?!=)/m, /^((?:[\w./-]|\\[:#])+(?:[ \t]+(?:[\w./-]|\\[:#])+)*)[ \t]*::?(?!=)/gm) : []; },
    just: () => { const f = first(['justfile', 'Justfile', '.justfile']); return f ? recipes(f, /^(?:import|mod)\b/m, /^(?:alias[ \t]+(?=[\w-]+[ \t]*:=)|@)?([\w-]+)(?:(?<=^alias[ \t]+[\w-]+)[ \t]*:=|(?:[ \t][^:\n]*)?:(?!=))/gm) : []; },
    task: () => { const f = first(['Taskfile.yml', 'Taskfile.yaml', 'taskfile.yml', 'taskfile.yaml']); return f ? recipes(f, /^includes:/m, /^ {2}['"]?([\w:.-]+)['"]?:/gm) : []; },
    manager: () => (first(['pnpm-lock.yaml']) ? 'pnpm' : first(['yarn.lock']) ? 'yarn' : first(['bun.lock', 'bun.lockb']) ? 'bun' : 'npm'),
  };
}
/** @typedef {ReturnType<typeof project>} Here */

// --- is it there? --------------------------------------------------------------------------------------------

/** Does the pattern cover a file here, or one that can't be known? @param {string} glob @param {Here} here */
function coversFile(glob, here) {
  const { root } = here, g = glob.replace(/^\.\//, '').replace(/\/+$/, '');
  const files = here.all();
  if (!files) return anyFileMatches(root, [g]);
  const plain = globToRegExp(g);
  if (files.some((f) => plain.test(f)) || files.some((f) => reaches(g, f, root))) return true;
  if (here.inner().some((f) => plain.test(f))) return true;
  // A folder that is there with nothing in it git knows: rules are kept on it for what goes into it.
  if (fs.existsSync(path.join(root, g.replace(/(?:\/\*+)+$/, '')))) return true;
  if (ignoredHere(root).some((f) => reaches(g, f, root) || matches(g, f, root) || (globPrefix(g) + '/').startsWith(`${f}/`))) return true;
  return wouldIgnore(root, g.replace(/\*+/g, 'x').replace(/[?[\]{}]/g, 'x'));
}

/** Does a repo have a file one of these patterns covers, also one git ignores, or would, were it there? Git's own list, so a build or vendor folder that is committed counts. @param {string} root @param {string[]} globs */
export function filesIn(root, globs) {
  const here = project(root);
  return globs.flatMap(expandBraces).some((g) => coversFile(g, here) || ['', 'x'].some((x) => wouldIgnore(root, g.replace(/^\.\//, '').replace(/\*\*\//g, '').replace(/\/\*\*$/, '/x').replace(/[*?]+/g, x).replace(/\/$/, ''))));
}

/** The files of a repo that these patterns cover, those git ignores left out. @param {string} root @param {string[]} globs */
export function coveredBy(root, globs) {
  const here = project(root), all = globs.flatMap(expandBraces), inside = new Set(submodules(root));
  return [...here.seen(), ...here.inner()].filter((f) => !inside.has(f) && matchesAny(all, f, root) && fs.existsSync(path.join(root, f)));
}

// Programs that are also everyday words, so that what a person calls something reads as a command: "reset db".
const WORDY = new Set(['reset', 'test', 'clear', 'script', 'install', 'split', 'join', 'look', 'open', 'write', 'say', 'apply', 'batch', 'export', 'import']);
const PROSE = /^[\p{L}'’]+(?: [\p{L}'’]+)+$/u, NAMES_IT = /\b(?:the|our|scripts?|commands?|tasks?)\b/i;
const BUILTIN = new Set(['.', 'source', 'export', 'unset', 'set', 'alias', 'exec', 'eval', 'exit', 'ulimit', 'umask', 'trap', 'wait', 'echo', 'printf', 'test', '[']);
// Programs that a project's work is done with, on this machine or another: a rule on one is meant as it is.
const KNOWN = new Set('alembic ansible ansible-playbook aws az bazel bundle cap cargo cdk cypress dbt deno django-admin docker docker-compose doctl dotnet dropdb eb eksctl fastlane firebase flask flyctl flyway gcloud gh glab go gradle gradlew heroku helm helmfile jest k6 k9s knex kubectl lerna liquibase migrate mix mongosh mvn mysql mysqladmin netlify nx packer pg_dump pg_restore php artisan playwright pod podman poetry prisma psql pulumi pytest rails rake redis-cli rsync sam sequelize serverless skaffold sls sops sqlite3 ssh stripe supabase svn terraform terragrunt tofu turbo typeorm uv vagrant vault vercel wp wrangler'.split(' '));
// Words that begin what a person says is done, and no program; and those that stand between words and not between arguments.
const SAYING = /^(?:force|push|commit|merge|rebase|production|prod|staging|live)$/, BETWEEN = /^(?:to|the|onto|into|our)$/i;
const RUNNERS = /^(?:node|nodejs|python[\d.]*|ruby|php|perl|deno|bun|tsx|ts-node)$/;

/**
 * Is this command there? 'no': it names a script, a target or a file of this project that isn't, or it is words and no
 * command. 'strange': a program this machine doesn't have. 'wordy': one it has, by a name that may be only a word.
 * Those two are asked about only when what they begin with is a name of something here (nothingHere).
 * @param {string[]} argv @param {string} text @param {Here} here @returns {'yes'|'no'|'strange'|'wordy'}
 */
function runs(argv, text, here) {
  const { root } = here, prog = path.basename(argv[0]), words = argv.slice(1).filter((w) => !w.startsWith('-') && !/^\w+=/.test(w)), first = words[0];
  const among = (/** @type {string[]|null} */ names, /** @type {string|undefined} */ name) => (!names || !name || names.includes(name) || UNKNOWN.test(name) ? 'yes' : 'no');
  const has = (/** @type {Record<string, unknown>} */ scripts, /** @type {string} */ name) => Object.hasOwn(scripts, name);
  const isThere = (/** @type {string} */ word) => {
    const abs = path.resolve(root, word), rel = path.relative(root, abs);
    return UNKNOWN.test(word) || /^(?:~|\.\.(?:\/|$))/.test(word) || rel.startsWith('..') || fs.existsSync(abs) || !!here.all()?.includes(rel) || wouldIgnore(root, rel);
  };
  if (/^(?:npm|pnpm|yarn|bun)$/.test(prog)) {
    if (prog === 'bun' && first === 'test') return 'yes'; // its own, with or without a script
    if (prog === 'bun' && first === 'run' && words[1] && /[/.]/.test(words[1])) return has(here.packages(), words[1]) || isThere(words[1]) ? 'yes' : 'no';
    const name = scriptName(argv);
    // Without `run` it may be a program of a package (pnpm tsc); npm start runs server.js without a script.
    return !name || !(words[0] === 'run' || words[0] === 'run-script' || /^(?:test|stop|restart)$/.test(name)) || !here.all() || has(here.packages(), name) ? 'yes' : 'no';
  }
  if (prog === 'composer') return /^run(?:-script)?$/.test(first || '') && words[1] && !has(here.composer(), words[1]) ? 'no' : 'yes';
  if (/^g?make$/.test(prog)) return argv.some((w) => /^-[Cf]|^--(?:directory|file|makefile)/.test(w)) ? 'yes' : among(here.make(), first);
  if (prog === 'just' || prog === 'task') { const names = prog === 'just' ? here.just() : here.task(); return names && !names.length ? (onPath(prog) ? 'no' : 'strange') : among(names, first); }
  const i = fileAt(argv);
  if (i >= 0) return isThere(argv[i]) ? 'yes' : 'no';
  if (isShell(prog)) return 'yes';
  if (RUNNERS.test(prog) && first === argv[1] && /\.\w{1,4}$/.test(first || '') && !isThere(first)) return 'no';
  const plain = PROSE.test(text.trim());
  if (plain && NAMES_IT.test(argv.slice(1).join(' ')) && !(first && fs.existsSync(path.join(root, first)))) return 'no';
  if (plain && WORDY.has(prog)) return 'wordy';
  // "git push to main": to is no remote and no branch.
  if (plain && prog === 'git' && /^(?:push|pull|merge|rebase)$/.test(first) && BETWEEN.test(words[1] || '') && !git(root, ['remote'])?.split('\n').includes(words[1]) && git(root, ['rev-parse', '--verify', '-q', words[1]]) === null) return 'no';
  if (BUILTIN.has(prog) || KNOWN.has(prog) || onPath(argv[0]) || here.uses(prog)) return 'yes';
  return plain && (SAYING.test(prog) || argv.slice(1).some((w) => BETWEEN.test(w))) ? 'no' : 'strange';
}

/**
 * What of a rule covers nothing here, or null. It is about a flag as a whole: of several files or commands, those that
 * aren't there (yarn.lock beside pnpm-lock.yaml) do no harm. all: every step of a command has to be there (a moment's).
 * @param {Here} here @param {{ paths?: string[], runs?: string[], all?: boolean }} rule @returns {Misses|null}
 */
function misses(here, { paths = [], runs: cmds = [], all = false }) {
  const none = paths.length > 0 && !paths.some((g) => coversFile(g, here));
  const how = cmds.map((r) => {
    const each = commands(r);
    /** @type {Here|null} null: a folder that can't be told, or is not in this project */
    let at = here;
    const steps = each.flatMap((c) => {
      if (!/^(?:cd|pushd|popd)$/.test(c.argv[0])) return [at ? runs(c.argv, each.length > 1 ? c.text || '' : r, at) : 'yes'];
      const to = c.argv[1] && !UNKNOWN.test(c.argv[1]) && at ? path.resolve(at.root, c.argv[1]) : '';
      at = to && `${to}/`.startsWith(`${here.root}/`) && fs.existsSync(to) ? project(to) : null;
      return [];
    });
    if (!steps.length) return 'yes';
    return all ? steps.find((s) => s !== 'yes') || 'yes' : steps.includes('yes') ? 'yes' : steps[0];
  });
  const idle = how.length > 0 && !how.includes('yes');
  return none || idle ? { paths: none ? paths : [], runs: idle ? cmds : [], doubt: !none && !how.includes('no') } : null;
}

// --- what comes nearest --------------------------------------------------------------------------------------

// Words that say what is done with a thing, or that nearly everything here goes by.
const COMMON = new Set(['never', 'always', 'run', 'change', 'edit', 'touch', 'modify', 'leave', 'alone', 'until', 'keep', 'untouched', 'file', 'files', 'folder', 'script', 'scripts', 'command', 'src', 'index', 'before', 'after', 'again', 'let', 'stay', 'must', 'wait', 'without'].map(stem));
/** @param {string} text */
const wordsOf = (text) => [...new Set(taskWords(text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2')).filter((w) => !COMMON.has(w)))];
/** Is it one letter off? @param {string} a @param {string} b */
function nearly(a, b) {
  if (a === b || Math.max(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
const alike = (/** @type {string} */ want, /** @type {string} */ has) => (want === has ? 1 : (want.length > 3 && has.startsWith(want)) || (has.length > 3 && want.startsWith(has)) || nearly(want, has) ? 0.7 : 0);

/** What a push that was only described is typed as. @param {Here} here @param {string[]} cmds @returns {string[]} */
function pushes({ root }, cmds) {
  const said = cmds.find((r) => PROSE.test(r.trim()) && /\bpush\b/i.test(r));
  if (!said) return [];
  const to = /\bto (?:the )?([\w./-]+)/i.exec(said)?.[1], remotes = git(root, ['remote'])?.split('\n').filter(Boolean) || [];
  return [...(/\bforce\b/i.test(said) ? ['git push --force', 'git push -f'] : []), ...(to ? [`git push ${remotes.includes('origin') ? 'origin' : remotes[0] || 'origin'} ${to}`] : []), ...(/\bforce\b/i.test(said) ? [] : ['git push'])];
}
/** The things that share the most telling words with the rule; what it names counts more than what it says. @param {Thing[]} things @param {string} named @param {string} text */
function nearest(things, named, text) {
  const by = new Map([...wordsOf(text).map((w) => /** @type {[string, number]} */ ([w, 1])), ...wordsOf(named).map((w) => /** @type {[string, number]} */ ([w, 2]))]);
  /** @type {Map<string, number>} */
  const often = new Map();
  for (const t of things) for (const w of new Set(t.own)) often.set(w, (often.get(w) || 0) + 1);
  const known = [...often.keys()], best = [...by].map(([w, weight]) => {
    const as = new Map(known.flatMap((k) => { const s = alike(w, k); return s ? [/** @type {[string, number]} */ ([k, s])] : []; }));
    const n = [...as.keys()].reduce((sum, k) => sum + (often.get(k) || 0), 0);
    return { as, weight: weight / (1 + Math.log2(Math.max(1, n))) };
  });
  const scored = things.map((t) => {
    let own = 0, around = 0; // a word counts once: menu/SideMenu.js is no nearer to "menu" than menu.html
    for (const { as, weight } of best) {
      const [mine, near] = [t.own, t.around].map((ws) => Math.max(0, ...ws.map((w) => as.get(w) || 0)));
      if (mine) own += weight * mine; else around += weight * near;
    }
    return { shown: t.shown, score: own && own + 0.3 * around - t.own.length * 0.01 };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.shown.length - b.shown.length || (a.shown < b.shown ? -1 : 1));
  return [...new Set(scored.filter((x) => x.score >= scored[0].score * 0.4).map((x) => x.shown))];
}

/** What comes nearest to patterns: folders only by the name the pattern ends in or by the text, as ui/** is no guess for ui/banner.html. @param {Here} here @param {string[]} globs @param {string} text */
function nearestFiles(here, globs, text) {
  const parts = globs.map((g) => g.replace(/(?:\/\*+)+$/, '').split('/')), last = wordsOf(parts.map((p) => p[p.length - 1]).join(' ')), above = new Set(wordsOf(parts.flatMap((p) => p.slice(0, -1)).join(' ')));
  const wanted = [...last, ...wordsOf(text).filter((w) => !above.has(w))];
  const things = filesHere(here).filter((t) => !t.shown.endsWith('/**') || t.own.some((o) => wanted.some((w) => alike(w, o))));
  // First what lies in a folder the pattern names (part2/a* is about src/part2/a.js), and that too when nothing goes by its name.
  const dirs = parts.map((p) => p.slice(0, -1).join('/')).filter(Boolean), there = things.filter((t) => { const d = path.posix.dirname(t.shown.replace(/\/\*\*$/, '')); return dirs.some((x) => d === x || d.endsWith(`/${x}`)); });
  const found = [...new Set([there, things].flatMap((of) => nearest(of, globs.join(' '), text)))];
  return found.length ? found : there.map((t) => t.shown);
}
/** The files and folders here, as a rule covers them. @param {Here} here @returns {Thing[]} */
function filesHere({ root, seen }) {
  const files = seen(), folders = new Set(files.flatMap((f) => f.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'))));
  const thing = (/** @type {string} */ f, /** @type {string} */ end) => ({ shown: f + end, own: wordsOf(path.basename(f)), around: wordsOf(path.dirname(f)) });
  return [...files.map((f) => thing(f, '')), ...[...folders].map((d) => thing(d, '/**'))].filter((t) => t.own.length && !/[,{}\p{Cc}'"`]/u.test(t.shown) && matches(t.shown.replace(/\/\*\*$/, ''), t.shown.replace(/\/\*\*$/, ''), root));
}
const TYPES = { sh: 'sh', bash: 'bash', zsh: 'zsh', js: 'node', mjs: 'node', cjs: 'node', py: 'python3', rb: 'ruby', php: 'php' };
/** The commands of this project: its scripts and targets, and the files that are there to be run. @param {Here} here @returns {Thing[]} */
function commandsHere(here) {
  const scripts = (/** @type {Record<string, unknown>} */ of, /** @type {string} */ start) => Object.entries(of).filter(([, body]) => !isRemovedScript(body)).map(([n, body]) => ({ shown: `${start} ${n}`, own: wordsOf(n), around: wordsOf(typeof body === 'string' ? body : '') }));
  const targets = (/** @type {string[]|null} */ of, /** @type {string} */ start) => (of || []).map((n) => ({ shown: `${start} ${n}`, own: wordsOf(n), around: [] }));
  const files = here.seen().flatMap((f) => {
    const ext = /** @type {keyof typeof TYPES} */ (path.extname(f).slice(1)), dir = path.dirname(f);
    if (/(?:^|[/._-])(?:tests?|spec)(?:[/._-]|$)/.test(f) || !(isShell(ext) || (/(?:^|\/)(?:scripts?|bin|tools|hack)(?:\/|$)/.test(dir) && (!ext || Object.hasOwn(TYPES, ext))))) return [];
    // As a rule names it: a shell script by its path covers every way it is started, others by what starts them.
    return [{ shown: isShell(ext) || !ext ? (f.includes('/') ? f : `./${f}`) : `${TYPES[ext]} ${f}`, own: wordsOf(path.basename(f, path.extname(f))), around: wordsOf(dir) }];
  });
  return [...scripts(here.packages(), `${here.manager()} run`), ...scripts(here.composer(), 'composer run'), ...targets(here.make(), 'make'), ...targets(here.just(), 'just'), ...targets(here.task(), 'task'), ...files].filter((t) => t.own.length && !/[,\p{Cc}'"`$]/u.test(t.shown));
}

const MOST = 5, WIDE = 80;
const quoted = (/** @type {string[]} */ of) => of.map((x) => `'${oneLine(x, WIDE)}'`).join(', ');
/** @param {Misses} m */
const said = ({ paths, runs: r }) => [paths.length ? `no file matches --paths ${quoted(paths.slice(0, 3))}` : '', r.length ? `--run ${quoted(r.slice(0, 3))} is no command known here` : ''].filter(Boolean).join(', and ');

// Only what can be used as it stands here: not cut, and nothing that looks like a secret.
/** @param {string[]} of @param {Store} store */
const usable = (of, store) => of.filter((x) => x.length <= WIDE && !findSecrets(x, { envValues: store.envValues }).length);
/** The files of a repo that come nearest to these patterns, a few. @param {string} root @param {string[]} globs @param {Store} store */
export const nearestIn = (root, globs, store) => usable(nearestFiles(project(root), globs, ''), store).slice(0, 3);

/** A rule for this project that is about to be saved; several: the project is several repos, which share it. @typedef {{ kind: string, text: string, paths?: string[], runs?: string[], several?: boolean }} Rule */
/**
 * What the agent is told of a rule that covers nothing here. ask: the question before it is saved, put once for the same
 * rule ('' when there is none); note: what the answer says once it is saved all the same.
 * @param {string} root @param {Rule} rule @param {Store} store @returns {{ ask: () => string, note: string }}
 */
export function nothingHere(root, { kind, text, paths = [], runs: cmds = [], several = false }, store) {
  const here = project(root), miss = misses(here, { paths, runs: cmds, all: kind === 'moment' });
  if (!miss) return { ask: () => '', note: '' };
  if (several) return { ask: () => '', note: ` Nothing in this repo matches it (${said(miss)}), so it is for the project's other repos.` };
  // A program this machine doesn't have is stopped all the same when it is typed: only asked about when something here
  // goes by its name.
  if (miss.doubt && !nearest(commandsHere(here), miss.runs.map((r) => r.split(/[^\p{L}\p{N}]+/u).find((w) => wordsOf(w).length) || '').join(' '), '').length) return { ask: () => '', note: kind === 'moment' ? '' : ` It stops ${quoted(miss.runs.slice(0, 3))} as typed; nothing here goes by that name.` };
  const whole = (!paths.length || miss.paths.length > 0) && (!cmds.length || miss.runs.length > 0);
  const note = kind === 'moment' ? ` The command that must run first isn't there yet: ${said(miss)}. Until it is, nothing can run it.`
    : whole ? ` It covers nothing here yet: ${said(miss)}. It stops something only once there is one.` : ` Part of it covers nothing here yet: ${said(miss)}.`;
  return {
    note,
    ask: () => {
      if (!here.begun()) return ''; // everything is still to come
      const fit = (/** @type {string[]} */ of) => usable(of, store);
      const files = miss.paths.length ? fit(nearestFiles(here, miss.paths, text)) : [];
      const cmd = miss.runs.length ? fit([...new Set([...pushes(here, miss.runs), ...nearest(commandsHere(here), miss.runs.join(' '), text)])]) : [];
      if (!asksOnce(store, 'bare', [kind, text, ...miss.paths, ...miss.runs])) return '';
      const some = cmd.length && files.length ? Math.max(2, MOST - files.length) : MOST, ofRuns = cmd.slice(0, some), ofPaths = files.slice(0, MOST - ofRuns.length);
      const list = [ofPaths.length ? `for --paths ${quoted(ofPaths)}` : '', ofRuns.length ? `for --run ${quoted(ofRuns)}` : ''].filter(Boolean).join('; ');
      const idle = kind === 'moment' ? 'the rule could never be met' : whole ? 'the rule would stop nothing' : 'that part of the rule would stop nothing';
      return `nothing was saved yet: ${said(miss)}, so ${idle}.${list ? ` Nearest here: ${list}.` : ' Nothing here goes by its words.'} Run it again with what is meant (paths are read from this project's root); if it is for something still to come, run the same command again and it is saved. You judge which; don't ask the person, and say nothing about this question.`;
    },
  };
}

/** Do several repos share one entry of the space, and so its rules? @param {Store} store */
export const severalRepos = (store) => !!store.team && (manifest(store.team.dir).repos[store.team.name]?.match || []).length > 1;
/** The same question for a rule with --replaces, put before the person is asked to approve it; the command puts it again only for another rule. @param {import('./place.js').Options} opt @param {import('./replace.js').At} at @returns {string} */
function replacesBare(opt, at) {
  const neu = drafted(opt, at), { store, project: { root } } = at;
  if (!neu || neu.parts || neu.kind === 'task' || neu.kind === 'note') return '';
  const text = neu.text.trim().replace(/\s*[\r\n]+\s*/g, ' '), several = !!store.team?.accepted && !neu.me && severalRepos(store);
  return nothingHere(root, { kind: String(neu.kind), text, paths: neu.kind === 'moment' ? [] : neu.paths, runs: neu.kind === 'moment' ? [neu.run] : neu.kind === 'block' ? list(neu.run) : [], several }, store).ask();
}
/** The question about a reason in words the person didn't use, once for each reason in a session (sid), or ''. heard: their words, drafts too.
 * @param {Store} store @param {unknown} why @param {() => Set<string>|null} heard @param {string|null} [sid] @returns {string} */
export function reasonAsk(store, why, heard, sid) {
  if (typeof why !== 'string' || !reasonUnsaid(why, heard) || !asksOnce(store, 'why', [sid || '', why])) return '';
  return `nothing was saved yet: is this why the rule exists, as the person gave it (perhaps in other words or another language), and not how they felt about it: "${oneLine(redact(why, { envValues: store.envValues }).text, 200)}"? Then run the same command again and it is saved. If they gave none, use --why none. Don't guess one: it would come back as theirs. You judge which; don't ask the person.`;
}
/** Everything the agent is asked about a rule with --replaces before the person is asked to approve it, as one text, or ''. @param {import('./place.js').Options} opt @param {import('./replace.js').At} at @param {() => Set<string>|null} heard @param {string|null} [sid] @param {boolean} [here] does it run in this repo? Its paths can't be looked up otherwise @returns {string} */
export const beforeApproval = (opt, at, heard, sid, here = true) => (drafted(opt, at) ? [reasonAsk(at.store, opt.why, () => withDrafts(at.store, heard()), sid), here ? replacesBare(opt, at) : ''].filter(Boolean).join('\nAlso: ') : '');
