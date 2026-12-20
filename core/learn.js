// @ts-check
// Learning from what happens in a session, with no model:
//   - an instruction that no longer matches the code (a path moved, a script removed): said at start;
//   - a command whose own output says it was removed, while an instruction still recommends it;
//   - a command that failed and then worked once it was run differently (a step first, a variable
//     set), with no code edited in between: worth a lesson, so the next session doesn't fail again.
// Only hashes and codes are kept between hooks; never a command's output.
import path from 'node:path';
import { scan, describe, removalNotice, linesRecommending, isRemovedScript } from './stale.js';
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
  return `${P}some project instructions no longer match the code${more}:\n${lines.map((l) => `- ${l}`).join('\n')}\nUse what the code has now. When a task touches one of these, correct that line in place (keep what it means, change what moved; keep its ending if it has one, and add none if it hasn't: a person wrote it) and tell the person.`;
}

/** @param {string} root @param {ListFiles} list @param {string} command @param {string} output */
export function removalLine(root, list, command, output) {
  /** @type {Record<string, unknown>} */
  let scripts = {};
  try { scripts = packageScripts(root); } catch { /* none */ }
  // The command's own notice, or a script that now only prints that it was removed.
  const removedScript = commands(command).some((c) => { const n = scriptName(c.argv); return n && isRemovedScript(scripts[n]); });
  const notice = removedScript || removalNotice(output, command);
  if (!notice) return null;
  const hits = linesRecommending(root, list, command);
  if (!hits.length) return null;
  const where = hits.slice(0, 3).map((h) => `${h.file} line ${h.line}`).join(', ');
  return `${P}the output says this command was removed or replaced, and ${where} still recommends it. Tell the person, use what replaced it, and correct that line in place (no second line; add no \`— name, date\` ending to a line that has none: a person wrote it).`;
}

// Commands that only look: one that works after a failure says nothing about the way round it.
const LOOKS = new Set(['ls', 'cat', 'grep', 'rg', 'find', 'head', 'tail', 'which', 'type', 'command', 'test', '[', 'diff', 'echo', 'printf', 'stat', 'file', 'wc', 'sutarta', 'pwd', 'sed', 'awk', 'jq', 'sort', 'uniq', 'cut', 'tr', 'date', 'whoami', 'env', 'printenv', 'less', 'tree', 'du', 'df', 'ps', 'lsof', 'man', 'cd', 'sleep', 'true', 'set', 'clear', 'kill', 'pkill', 'readlink', 'realpath', 'basename', 'dirname', '[[', 'xargs']);
// A loop or case header: the commands are what follows.
const HEADERS = new Set(['for', 'select', 'case', 'function']);
const GIT_LOOKS = /^(?:status|log|diff|show|branch|rev-parse|ls-files|blame|remote|stash|config)$/;
// The commands of a line that do something: not the ones that only look.
/** @param {string} line */
const doing = (line) => commands(String(line).replace(/\d?>&\d/g, ' ')).filter((c) => {
  const base = path.basename(c.argv[0] || '');
  if (HEADERS.has(base)) return false;
  if (!base || LOOKS.has(base)) return redirects(c.argv);
  return !(base === 'git' && GIT_LOOKS.test(c.argv.slice(1).find((x) => !x.startsWith('-')) || ''));
});
// What a line does, as a hash, so the same command piped into another filter is the same. null: it only looks.
/** @param {string} line @returns {string|null} */
function deeds(line) {
  const did = doing(line);
  return did.length ? shortHash(did.map((c) => c.text).join('\n'), 10) : null;
}

// Programs that run something named in their arguments: that name says what the attempt was for.
const RUNNERS = new Set(['npm', 'pnpm', 'yarn', 'bun', 'npx', 'pnpx', 'bunx', 'make', 'just', 'task', 'git', 'go', 'cargo', 'docker', 'kubectl', 'dotnet', 'mix', 'bundle', 'poetry', 'uv', 'composer', 'mvn', 'gradle', 'gradlew']);
const INTERPRETERS = new Set(['node', 'python', 'php', 'ruby', 'bash', 'sh', 'zsh', 'deno', 'perl', 'sail']);
const TESTERS = /^(?:t|tests?|jest|vitest|pytest|phpunit|pest|rspec|unittest)$/;
// The command a prefix runs: `uv run pytest` is for what `pytest` is for.
const PREFIXED = { uv: 'run', poetry: 'run', bundle: 'exec', pnpm: 'exec', yarn: 'exec' };
/** @param {string[]} argv @returns {string[]} */
function unprefixed(argv) {
  const base = path.basename(argv[0] || '').toLowerCase().replace(/(?<=[a-z])\d+(?:\.\d+)*$/, '');
  const at = ['npx', 'pnpx', 'bunx'].includes(base) ? 1
    : (base === 'python' && argv[1] === '-m') || (!!argv[1] && PREFIXED[/** @type {keyof typeof PREFIXED} */ (base)] === argv[1]) ? 2 : 0;
  if (!at) return argv;
  let i = at;
  while (argv[i]?.startsWith('-')) i++;
  return argv[i] ? unprefixed(argv.slice(i)) : argv;
}
// What a command is for: its script, target or subcommand (npm test and make test), the script file or
// module an interpreter runs, else the program itself without its version (python and python3).
/** @param {string[]} line @returns {string[]} */
function intent(line) {
  const argv = unprefixed(line);
  const base = path.basename(argv[0] || '').toLowerCase().replace(/(?<=[a-z])\d+(?:\.\d+)*$/, '');
  const args = argv.slice(1).filter((x) => !x.startsWith('-'));
  const stem = (/** @type {string} */ x) => path.basename(x).replace(/\.(?:sh|mjs|cjs|js|ts|py|rb|php|pl)$/, '');
  const script = scriptName(argv);
  const mod = argv.indexOf('-m');
  let words;
  if (script) words = [script.split(':')[0]];
  else if (INTERPRETERS.has(base)) words = mod > 0 && argv[mod + 1] ? [argv[mod + 1]] : args[0] === 'artisan' ? args.slice(1, 2) : args.slice(0, 1).map(stem);
  else if (base === 'docker-compose') words = ['compose', ...args.slice(0, 1)];
  else if (RUNNERS.has(base)) words = args.slice(0, base === 'docker' ? 2 : 1).map((x) => x.split(':')[0]);
  else words = [stem(base)];
  return (words.length ? words : [base]).map((w) => (TESTERS.test(w) ? 'test' : w.toLowerCase()));
}
/** @param {string} line */
const intents = (line) => [...new Set(doing(line).filter((c) => !SETUP.has(path.basename(c.argv[0] || ''))).flatMap((c) => intent(c.argv)).map((w) => shortHash(w, 8)))];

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
  const did = !interrupted && code !== null && code !== 130 && code !== 137 && code !== 143 ? deeds(command) : null;
  if (did) { turn.failed = did; turn.failedFor = intents(command); }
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
  // Another command that works counts when it was for the same thing (npm test, then make test; python,
  // then python3). The same line again is a flaky run; something else entirely says nothing.
  const did = turn.failed ? deeds(command) : null;
  if (did && did === turn.failed) turn.failed = null;
  else if (did && intents(command).some((w) => (turn.failedFor || []).includes(w))) { turn.retry = true; turn.failed = null; }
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
