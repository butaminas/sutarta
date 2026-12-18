// @ts-check
// Learning from what happens in a session, with no model:
//   - an instruction that no longer matches the code (a path moved, a script removed): said at start;
//   - a command whose own output says it was removed, while an instruction still recommends it;
//   - a command that failed and then worked once it was run differently (a step first, a variable
//     set), with no code edited in between: worth a lesson, so the next session doesn't fail again.
// Only hashes and codes are kept between hooks; never a command's output.
import fs from 'node:fs';
import path from 'node:path';
import { scan, describe, removalNotice, linesRecommending, isRemovedScript, findScriptMove } from './stale.js';
import { commands, scriptName, packageScripts } from './shell.js';
import { shortHash } from './store.js';

/** @import { Turn } from './types.js' */
/** The host's instruction files. @typedef {(root: string) => string[]} ListFiles */

const P = 'sutarta: ';

/** @param {string} root @param {ListFiles} list @param {number} [max] */
export function staleLines(root, list, max = 5) {
  /** @type {import('./stale.js').Finding[]} */
  let found = [];
  try { found = scan(root, list); } catch { return null; }
  if (!found.length) return null;
  const lines = found.slice(0, max).map(describe);
  const more = found.length > max ? ` (and ${found.length - max} more)` : '';
  return `${P}some project instructions no longer match the code${more}:\n${lines.map((l) => `- ${l}`).join('\n')}\nUse what the code has now: run what replaced a command, never the old name, not even to check, and open the new place of a file, not the old one. Rewrite each of these lines in place before you finish (keep what it means, change what moved; keep its ending if it has one, and add none if it hasn't: a person wrote it) and tell the person.`;
}

/** @param {string} root @param {ListFiles} list @param {string} command @param {string} output */
export function removalLine(root, list, command, output) {
  /** @type {Record<string, unknown>} */
  let scripts = {};
  try { scripts = packageScripts(root); } catch { /* none */ }
  // The command's own notice, or a script that now only prints that it was removed.
  const removedScript = commands(command).some((c) => { const n = scriptName(c.argv); return n && isRemovedScript(scripts[n]); });
  const notice = removedScript || removalNotice(output, command);
  if (!notice) return missingScriptLine(root, list, command, output, scripts);
  const hits = linesRecommending(root, list, command);
  if (!hits.length) return null;
  const where = hits.slice(0, 3).map((h) => `${h.file} line ${h.line}`).join(', ');
  return `${P}the output says this command was removed or replaced, and ${where} still recommends it. Tell the person, use what replaced it, and correct that line in place (no second line; add no \`— name, date\` ending to a line that has none: a person wrote it).`;
}

// A package script that is no longer in package.json: `npm run x` that failed with "Missing script", or
// that can only be a script. Said only when an instruction line still recommends it.
/** @param {string} root @param {ListFiles} list @param {string} command @param {string} output @param {Record<string, unknown>} scripts */
function missingScriptLine(root, list, command, output, scripts) {
  if (!fs.existsSync(path.join(root, 'package.json'))) return null;
  const said = /missing script|ERR_PNPM_NO_SCRIPT|command "[^"\n]*" not found/i.test(output);
  for (const c of commands(command)) {
    const name = scriptName(c.argv);
    if (!name || name in scripts || !(c.argv.includes('run') || c.argv.includes('run-script') || said)) continue;
    const hits = linesRecommending(root, list, c.argv.join(' '));
    if (!hits.length) continue;
    const move = findScriptMove(root, '.', name);
    const to = move && move.to ? c.argv.join(' ').replace(name, move.to) : null;
    const where = hits.slice(0, 3).map((h) => `${h.file} line ${h.line}`).join(', ');
    return `${P}\`${c.argv.join(' ')}\` was removed — package.json has no such script${to ? `; ${move?.probable ? 'probably ' : ''}renamed to \`${to}\`` : ''} — and ${where} still recommends it. Tell the person, ${to ? 'run the new name from now on, ' : ''}and correct that line in place (no second line; add no \`— name, date\` ending to a line that has none: a person wrote it).`;
  }
  return null;
}

// Commands that only look: one that works after a failure says nothing about the way round it.
const LOOKS = new Set(['ls', 'cat', 'grep', 'rg', 'find', 'head', 'tail', 'which', 'type', 'command', 'test', '[', 'diff', 'echo', 'printf', 'stat', 'file', 'wc', 'sutarta', 'pwd', 'sed', 'awk', 'jq', 'sort', 'uniq', 'cut', 'tr', 'date', 'whoami', 'env', 'printenv', 'less', 'tree', 'du', 'df', 'ps', 'lsof', 'man', 'cd', 'sleep', 'true', 'set', 'clear', 'kill', 'pkill']);
const GIT_LOOKS = /^(?:status|log|diff|show|branch|rev-parse|ls-files|blame|remote|stash|config)$/;
// What a line does, as a hash: its commands without the ones that only look, so the same command piped
// into another filter is the same. null: it only looks.
/** @param {string} line @returns {string|null} */
function deeds(line) {
  const did = commands(String(line).replace(/\d?>&\d/g, ' ')).filter((c) => {
    const base = path.basename(c.argv[0] || '');
    if (!base || LOOKS.has(base)) return redirects(c.argv);
    return !(base === 'git' && GIT_LOOKS.test(c.argv.slice(1).find((x) => !x.startsWith('-')) || ''));
  });
  return did.length ? shortHash(did.map((c) => c.text).join('\n'), 10) : null;
}

const READERS = new Set(['ls', 'cat', 'grep', 'rg', 'find', 'head', 'tail', 'which', 'type', 'command', 'test', '[', 'diff', 'git', 'echo', 'printf', 'stat', 'file', 'wc', 'curl', 'sutarta', 'pwd', 'sed', 'awk', 'jq', 'sort', 'uniq', 'cut', 'tr', 'date', 'whoami', 'env', 'printenv', 'less', 'tree', 'du', 'df', 'ps', 'lsof', 'open', 'man']);
// Shell steps that set up nothing a later run depends on in a way worth a lesson.
const SETUP = new Set(['cd', 'pushd', 'popd', 'export', 'source', '.', 'sleep', 'mkdir', 'true', 'set', 'clear']);
// Programs whose first argument isn't the command: key on one more word.
const TWO = new Set(['npx', 'pnpx', 'bunx', 'go', 'cargo', 'docker', 'docker-compose', 'kubectl', 'dotnet', 'mix', 'bundle', 'poetry', 'uv']);

/** @param {string[]} argv */
function keyOf(argv) {
  const base = path.basename(argv[0] || '');
  const s = scriptName(argv);
  if (s) return `script:${s === 't' ? 'test' : s}`;
  const args = argv.slice(1).filter((x) => !x.startsWith('-') || x === '-m');
  const n = TWO.has(base) || (/^python\d*(\.\d+)?$/.test(base) && args[0] === '-m') ? 2 : 1;
  return [base, ...args.slice(0, n)].join(' ');
}

// The commands of a line, as keys that survive small rewordings: a package script by name, else the
// program and its first argument ("node --test", "go test", "php artisan", "python -m pytest").
// Readers and setup steps (cd, export) are left out.
/** @param {string} line */
export function commandKeys(line) {
  const keys = new Set();
  for (const c of commands(line)) {
    const base = path.basename(c.argv[0] || '');
    if (!base || READERS.has(base) || SETUP.has(base)) continue;
    if (c.argv.length === 2 && /^(?:-v|-V|--version|version|-h|--help)$/.test(c.argv[1])) continue; // node -v
    keys.add(keyOf(c.argv));
  }
  return [...keys].map((k) => shortHash(k, 10));
}

/** @param {string|undefined} error */
export function exitCode(error) {
  const m = String(error || '').match(/Exit code (\d+)/);
  return m ? Number(m[1]) : null;
}

// In the line, before the command that failed earlier: a real step (not cd, not a reader), or a
// variable set on that command. That is "run differently".
// echo '{}' > build/manifest.json: a reader whose output goes to a file is a step that writes it.
/** @param {string[]} argv */
function redirects(argv) {
  for (let i = 1; i < argv.length; i++) {
    const m = /^1?>>?(.*)$/.exec(argv[i]);
    if (!m) continue;
    const target = m[1] || argv[i + 1] || '';
    if (target && !target.startsWith('&') && target !== '/dev/null') return true;
  }
  return false;
}

/** @param {string} line @param {string[]} keys */
function addedStep(line, keys) {
  for (const c of commands(line)) {
    const base = path.basename(c.argv[0] || '');
    if (base && READERS.has(base) && redirects(c.argv)) return true;
    if (!base || READERS.has(base) || SETUP.has(base)) continue;
    if (keys.includes(shortHash(keyOf(c.argv), 10))) return Object.keys(c.env || {}).length > 0;
    return true;
  }
  return false;
}

/** @param {string} line */
const lineHash = (line) => shortHash(String(line).replace(/\s+/g, ' ').trim(), 10);

// Session bookkeeping, inside updateSession. `turn` must be the current prompt's turn.
/** @param {Turn} turn @param {string} command @param {string|undefined} error @param {boolean} interrupted */
export function noteFailure(turn, command, error, interrupted) {
  const code = exitCode(error);
  // For the question at the end of the turn (save or skip), any failure counts that another command can
  // get round, also a program that isn't there (127); a stop or a kill doesn't.
  if (!interrupted && code !== null && code !== 130 && code !== 137 && code !== 143) turn.failed = deeds(command) || turn.failed;
  // No exit code (a timeout, a stop), interrupted, not found, not runnable, killed: not a lesson.
  if (interrupted || code === null || code === 127 || code === 126 || code === 130 || code === 137 || code === 143) return;
  const keys = commandKeys(command);
  if (!keys.length) return;
  turn.fails = [...(turn.fails || []), { k: keys, h: lineHash(command), edited: false, steps: false }].slice(-5);
}

/** @param {Turn} turn */
export function noteEdit(turn) {
  turn.failed = null; // fixed in the code: the repo holds that itself
  for (const f of turn.fails || []) f.edited = true;
}

// A command that worked. Same command as a failure, and something was done differently: a step run
// in between, a step or variable added in the line. The same line again is a flaky run; a narrower
// run of the same command is not a lesson either.
/** @param {Turn} turn @param {string} command */
export function noteSuccess(turn, command) {
  const did = turn.failed ? deeds(command) : null;
  if (did && did !== turn.failed) turn.retry = true;
  if (did) turn.failed = null;
  if (!turn.fails || !turn.fails.length) return;
  const keys = commandKeys(command);
  if (!keys.length) {
    if (commands(command).some((c) => redirects(c.argv))) for (const f of turn.fails) f.steps = true;
    return;
  }
  for (const f of turn.fails) {
    if (f.edited) continue;
    if (f.k.some((k) => keys.includes(k))) {
      if (f.steps || (lineHash(command) !== f.h && addedStep(command, f.k))) { turn.lesson = true; return; }
    } else f.steps = true;
  }
}

// A failure the exit code doesn't show: the command was piped into a filter (… | tail), so the shell
// reports the filter's success, but the output carries a test runner's or a crash's failure summary.
const PIPED = /\|\s*(?:tail|head|grep|egrep|rg|less|more|cat|tee|sed|awk|cut|sort|uniq|wc)\b|(?:;|\|\|)\s*(?:echo|printf|true|:)(?:\s|$)/;
// cmd; echo "exit: $?": the code is in the output.
const CODE_SAID = /\$\?/, CODE_OUT = /^\W*(?:[\w ]*(?:exit|code|status|rc)\b[\w ]*\W{1,3})?[1-9]\d{0,2}\W*$/im;
const FAILED = [
  /^\s*(?:#|ℹ)\s*fail\s+[1-9]/m,                         // node --test
  /\bTests?:\s+(?:\d+ \w+, )*[1-9]\d* failed\b/,          // jest, vitest
  /^(?:=+ )?.*\b[1-9]\d* (?:failed|failing)\b/m,           // pytest, mocha
  /^npm (?:ERR!|error) /m,
  /^\w*(?:Error|Exception)\b.*\n\s+at \S/m,                 // an uncaught error with its stack
  /^(?:FAIL|---\s*FAIL:?)\s/m, /^FAIL$/m,                     // go test, jest's FAIL <file>
  /^(?:FAILURES!|ERRORS!)$/m, /^\s*(?:FAIL|⨯|✗)\s+Tests\\/m,     // phpunit, pest
  /^Traceback \(most recent call last\):/m,                // python
  /^test result: FAILED\b/m, /^error(?:\[E\d+\])?: /m,        // cargo
  /\b[1-9]\d* examples?, [1-9]\d* failures?\b/,            // rspec
  /^make(?:\[\d+\])?: \*\*\* /m,                             // make
];
/** @param {string} command @param {string} output */
export function maskedFailure(command, output) {
  const out = String(output || '');
  return PIPED.test(String(command)) && (FAILED.some((re) => re.test(out)) || (CODE_SAID.test(command) && CODE_OUT.test(out)));
}

// words: host.words (how the agent records something). sure: the same command worked once run
// differently; otherwise only a different command worked, and the agent has to look at it harder.
/** @param {import('./host.js').HostWords} words @param {boolean} [sure] */
export const lessonLine = (words, sure = true) => sure
  ? 'A command failed, then worked once run differently: a lesson for the next session?'
  : 'A command failed and a different one worked: a lesson for the next session?';

// sutarta's own commands (and a line that runs one) never count as a failure or a fix: their
// refusals and retries are setup, not how the project works.
export const OWN = /(?:^|[\s;&|(`'"\/=])sutarta\s+[a-z]/;
// A turn that set up or joined a shared space: its failures and retries (creating the repo, git
// access, the setting) are setup too, so the turn asks nothing about lessons.
export const SPACE_SETUP = /(?:^|[\s;&|(`'"\/=])sutarta\s+(?:shared|team)\s+(?:use|connect|accept|cover)\b/;
