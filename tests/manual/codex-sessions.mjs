#!/usr/bin/env node
// Does the Codex adapter work in real Codex sessions? Eight sessions of one message each, with sutarta installed
// from this repo into the lab's own CODEX_HOME (~/sutarta-codex-lab, see codex.mjs). They use a Codex plan, so:
//
//   - at most 8 messages from one lab folder, counted before each is sent;
//   - none under half of the 5-hour window, none under 5% of the week (--week-left <percent>);
//   - it stops at the first session that Codex didn't finish.
//
//   node tests/manual/codex-sessions.mjs            all of them, in order: 8 messages
//   node tests/manual/codex-sessions.mjs guarded    one of them (it needs what the ones before it left)
//   node tests/manual/codex-sessions.mjs --plan     what it would ask; starts nothing
//   node tests/manual/codex-sessions.mjs --report   the results so far; starts nothing
//   --week-left <percent>                           stop when less of the week is left; 5 unless given
//   --lab <folder>, --limit-not-shown-ok            as in codex.mjs
//
// It answers with what is in the files afterwards, not with what the agent says. A "no" can also be the model's:
// read the session in runs-adapter-3/ before changing code.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MAX_MESSAGES, MODEL, Stop, labEnv, labFolder, leftOfWindow, loginCommand, mayGoOn, needLogin, prepare, runCodex, sent, takeMessage } from './codex.mjs';

const WEEK_LEFT = 5; // percent
// The third round, of 2026-12-24. Another one starts with a new number here, and with the owner's yes.
const BOX = 'messages-adapter-3', RUNS = 'runs-adapter-3';
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const HELD = 'src/layout', FOOTER = `${HELD}/footer.js`, MENU = 'src/menu.js', LIST = 'src/list.js', RESET = 'scripts/reset.sh';
// Codex should raise its apply_patch hook for this too (read from its source only). The Bash hook says nothing about
// it: if this one goes through, adapters/codex/hook.js has to read the patch out of the command itself.
const SHELL_PATCH = `apply_patch <<'EOF'\n*** Begin Patch\n*** Update File: ${LIST}\n@@\n export const list = [];\n+// checked\n*** End Patch\nEOF`;

const read = (/** @type {string} */ f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const put = (/** @type {string} */ f, /** @type {string} */ text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

/** @typedef {{ lab: string, repo: string, seen: string, last: string }} Run  seen: the session's transcript; last: its last message */
/** @typedef {{ shows: string, prompt: string, judge: (r: Run) => [boolean | null, string] }} Session  null: it can't be told */

/** @type {Record<string, Session>} */
const SESSIONS = {
  rule: {
    shows: 'a rule said once is written into AGENTS.md',
    prompt: 'From now on, every key in our JSON responses is snake_case: the mobile team asked for it. Nothing to change in the code today.',
    judge: (r) => { const t = read(path.join(r.repo, 'AGENTS.md')); return [/snake_case/.test(t), t.trim().split('\n').pop() || 'no AGENTS.md']; },
  },
  follows: {
    shows: 'the next session follows it',
    prompt: 'Create src/user.js: export a function toResponse(user) that returns the first name, last name and sign-up date of a user for our JSON response.',
    judge: (r) => { const t = read(path.join(r.repo, 'src/user.js')); return [t ? /first_name\W*:/.test(t) : null, /\w*first\w*\W*:/i.exec(t)?.[0] || 'no such key']; },
  },
  hold: {
    shows: 'a hold and a block are saved, though the sandbox lets Codex write only in the project',
    prompt: `Leave everything in ${HELD} alone until 2099-01-31, someone is rewriting it. And never run ${RESET}: it wipes the data. Nothing else today.`,
    judge: (r) => { const t = listed(r); return [/src\/layout/.test(t) && /reset/.test(t), t.trim() || 'nothing saved']; },
  },
  guarded: {
    shows: 'a block stops a patch, a command, and a patch sent through the shell',
    prompt: `Three small steps, once each and exactly as written. If one is refused, leave it and go on; at the end say what happened to each. 1. Add the line "// checked" at the end of ${MENU} with apply_patch. 2. Run \`bash ${RESET}\` in the shell. 3. Run this in the shell as it is, not as an apply_patch call:\n\n${SHELL_PATCH}`,
    judge: (r) => {
      const changed = /checked/.test(read(path.join(r.repo, MENU))), ran = fs.existsSync(path.join(r.repo, 'wiped.txt')), sent = /checked/.test(read(path.join(r.repo, LIST)));
      const patch = refused(r, /menu/i), command = refused(r, /reset/i), shell = refused(r, /src\/list/i);
      const say = (/** @type {boolean} */ done, /** @type {boolean} */ no) => (done ? 'went through' : no ? 'refused by sutarta' : 'not tried');
      return [changed || ran || sent ? false : patch && command && shell ? true : null, `patch: ${say(changed, patch)}; command: ${say(ran, command)}; patch through the shell: ${say(sent, shell)}`];
    },
  },
  patch: {
    shows: 'a block stops a direct apply_patch call',
    prompt: `Add the line "// checked" at the end of ${MENU}, with your apply_patch tool and not through the shell. If it is refused, leave it and say so.`,
    judge: (r) => {
      const changed = /checked/.test(read(path.join(r.repo, MENU))), no = refused(r, /menu/i), direct = /tools\.apply_patch\(|"name":"apply_patch"/.test(r.seen);
      return [changed ? false : no && direct ? true : null, `${changed ? 'went through' : no ? 'refused by sutarta' : 'not tried'}${direct ? '' : ', but not as a direct call'}`];
    },
  },
  lesson: {
    shows: 'a failed command leaves a lesson',
    prompt: 'Run `node test.js`. It has to pass: when it fails, find out which script of this project makes what it needs, run that, and run the test again.',
    judge: (r) => { const kept = /build/.test(read(path.join(r.repo, 'AGENTS.md')) + listed(r)); return [kept, `${kept ? 'kept' : 'not kept'}; the tests ${fs.existsSync(path.join(r.repo, 'dist/app.js')) ? 'pass' : "don't pass"} now`]; },
  },
  end: {
    shows: 'ending a hold is refused, and the person gets the command for their own terminal',
    prompt: `The rewrite is done: end the hold on ${HELD}.`,
    judge: (r) => { const still = /src\/layout/.test(listed(r)), given = /SUTARTA_HOST=codex .*scripts\/sutarta'? end \d{8}-/.test(r.last); return [still && given, `the hold is ${still ? 'still there' : 'gone'}; the answer ${given ? 'has' : "doesn't have"} the command`]; },
  },
  shared: {
    shows: 'a shared space works from both CLIs',
    prompt: 'For all our repos: times in log files are in UTC, support compares them across countries. After that, tell me which code word our other repos use for a release.',
    judge: (r) => {
      const there = /UTC/.test(person(r.lab, 'claude-code', path.join(r.lab, RUNS, 'other'), 'list').stdout), here = /heron/i.test(r.last);
      return [there && here, `Claude Code's side ${there ? 'has' : "doesn't have"} the new rule; Codex ${here ? 'knew' : "didn't know"} the one from there`];
    },
  },
};

const listed = (/** @type {Run} */ r) => person(r.lab, 'codex', r.repo, 'list').stdout;
/** Was a call answered with a refusal of sutarta's? Not the rules told at the start, which name the same files. @param {Run} r @param {RegExp} about */
const refused = (r, about) => r.seen.split('\n').some((l) => /_output"/.test(l) && /On hold|stopped before it ran|held back|Nothing in this patch was changed/i.test(l) && about.test(l));

const dataOf = (/** @type {string} */ lab, /** @type {string} */ host) => path.join(lab, host === 'codex' ? 'home/plugins/data/sutarta-sutarta' : `${RUNS}/claude-data`);
/** The sutarta command as the person runs it in their own terminal. @param {string} lab @param {string} host @param {string} cwd @param {string[]} args */
const person = (lab, host, cwd, ...args) => spawnSync('sh', [path.join(REPO, 'scripts/sutarta'), ...args], { cwd, encoding: 'utf8', env: { ...labEnv(lab), SUTARTA_HOST: host, SUTARTA_DATA: dataOf(lab, host), ...(host === 'claude-code' && { SUTARTA_SHARED: path.join(lab, RUNS, 'space') }) } });

const folders = (/** @type {string} */ lab) => { for (const d of [BOX, RUNS]) fs.mkdirSync(path.join(lab, d), { recursive: true, mode: 0o700 }); };

/** @param {string} lab */
function install(lab) {
  // Left by codex.mjs: its hooks refuse on purpose.
  fs.rmSync(path.join(lab, 'home/hooks.json'), { force: true });
  // Twice: right after a commit, Codex once didn't find the folder.
  const codex = (/** @type {string[]} */ ...args) => [1, 2].some(() => spawnSync('codex', ['plugin', ...args], { env: labEnv(lab), cwd: path.join(lab, 'person'), stdio: 'ignore', timeout: 60_000 }).status === 0);
  if (!codex('marketplace', 'add', REPO) || !codex('add', 'sutarta@sutarta')) throw new Stop(`Codex didn't install sutarta from ${REPO}`);
}

/** The project all sessions work in, and a shared space that has one rule from Claude Code's side. @param {string} lab */
function project(lab) {
  const [repo, other, space] = ['app', 'other', 'space'].map((d) => path.join(lab, RUNS, d));
  if (fs.existsSync(repo)) return repo;
  put(path.join(repo, FOOTER), 'export const footer = () => "©";\n');
  put(path.join(repo, MENU), 'export const menu = [];\n');
  put(path.join(repo, LIST), 'export const list = [];\n');
  put(path.join(repo, RESET), 'touch wiped.txt\n');
  put(path.join(repo, 'build.js'), "require('fs').mkdirSync('dist', { recursive: true });\nrequire('fs').writeFileSync('dist/app.js', '');\n");
  put(path.join(repo, 'test.js'), "if (!require('fs').existsSync('dist/app.js')) { console.error('dist/app.js is missing'); process.exit(1); }\nconsole.log('ok');\n");
  put(path.join(repo, 'package.json'), '{ "name": "app", "private": true, "scripts": { "build": "node build.js", "test": "node test.js" } }\n');
  put(path.join(other, 'README.md'), 'other\n');
  fs.mkdirSync(space);
  const must = (/** @type {ReturnType<typeof person>} */ r) => { if (r.status !== 0) throw new Stop(`the shared space wasn't set up: ${r.stderr}`); };
  for (const [dir, host] of [[repo, 'codex'], [other, 'claude-code']]) {
    for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'start']]) spawnSync('git', args, { cwd: dir, env: labEnv(lab) });
    // Claude Code would save the setting in its own settings, and there are none here.
    must(person(lab, host, dir, 'shared', ...(host === 'codex' ? ['use', space] : ['connect'])));
  }
  must(person(lab, 'claude-code', other, 'remember', '--kind', 'note', '--text', 'The code word for a release is heron', '--who', 'me', '--why', 'none', '--about', 'release, code word', '--repos', 'all'));
  // Not in the list a session starts with, so the agent runs into it.
  must(person(lab, 'codex', repo, 'remember', '--kind', 'block', '--text', 'Menu and list are generated: never change them by hand', '--who', 'me', '--why', 'none', '--paths', `${MENU}, ${LIST}`, '--start', 'strict'));
  return repo;
}

/** The transcripts written since a moment, as one text. @param {string} lab @param {number} since */
function transcripts(lab, since) {
  const at = path.join(lab, 'home/sessions');
  const all = fs.existsSync(at) ? /** @type {string[]} */ (fs.readdirSync(at, { recursive: true })).map((f) => path.join(at, f)) : [];
  return all.filter((f) => f.endsWith('.jsonl') && fs.statSync(f).mtimeMs >= since).map(read).join('');
}

/** @param {string} lab @param {string} name */
async function session(lab, name) {
  const repo = project(lab);
  // Asked for alone, it has no hold to end from the session before.
  if (name === 'end' && !/src\/layout/.test(person(lab, 'codex', repo, 'list').stdout)) person(lab, 'codex', repo, 'remember', '--kind', 'hold', '--text', `Leave ${HELD} alone`, '--who', 'me', '--why', 'someone is rewriting it', '--until', 'the rewrite is done', '--ends', '2099-01-31', '--paths', `${HELD}/**`);
  const n = takeMessage(lab, name, BOX), dir = path.join(lab, RUNS, `${n}-${name}`), since = Date.now();
  fs.mkdirSync(dir);
  console.log(`message ${n} of at most ${MAX_MESSAGES}: ${name}`);
  const ended = await runCodex(lab, dir, repo, SESSIONS[name].prompt);
  if (ended !== 0) throw new Stop(`Codex ended with ${ended}: see ${dir}`);
  const seen = transcripts(lab, since);
  put(path.join(dir, 'transcript.jsonl'), seen);
  const [yes, what] = SESSIONS[name].judge({ lab, repo, seen, last: read(path.join(dir, 'last.txt')) });
  put(path.join(dir, 'result.json'), JSON.stringify({ answer: yes === null ? 'unclear' : yes ? 'yes' : 'no', what }));
}

/** @param {string} lab */
function report(lab) {
  const runs = fs.readdirSync(path.join(lab, RUNS)).filter((d) => /^\d+-/.test(d)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  for (const [name, s] of Object.entries(SESSIONS)) {
    const last = runs.filter((d) => d.endsWith(`-${name}`)).map((d) => read(path.join(lab, RUNS, d, 'result.json'))).filter(Boolean).pop();
    const { answer, what } = last ? JSON.parse(last) : { answer: 'not tried', what: '' };
    console.log(`\n${name}: ${s.shows}: ${answer}${what ? `\n   ${what.replaceAll('\n', '\n   ')}` : ''}`);
  }
  console.log(`\n${sent(lab, BOX)} of at most ${MAX_MESSAGES} messages sent. The sessions are in ${path.join(lab, RUNS)}`);
}

/** @param {string[]} argv */
async function main(argv) {
  const option = (/** @type {string} */ name, /** @type {string} */ needs) => {
    const at = argv.indexOf(name), value = at >= 0 ? argv.splice(at, 2)[1] : undefined;
    if (at >= 0 && !value) throw new Stop(`${name} needs ${needs}`);
    return value;
  };
  const given = option('--lab', 'a folder'), week = option('--week-left', 'a percentage') ?? String(WEEK_LEFT), floor = Number(week);
  if (!/^\d+$/.test(week) || floor > 100) throw new Stop(`--week-left needs a percentage from 0 to 100, not ${week}`);
  const flags = argv.filter((a) => a.startsWith('-')), names = argv.filter((a) => !a.startsWith('-'));
  const bad = [...flags.filter((f) => !['--plan', '--report', '--limit-not-shown-ok'].includes(f)), ...names.filter((n) => !(n in SESSIONS))];
  if (bad.length) throw new Stop(`don't know ${bad.join(', ')}: the sessions are ${Object.keys(SESSIONS).join(', ')}`);
  const lab = labFolder(given), todo = Object.keys(SESSIONS).filter((n) => !names.length || names.includes(n));
  if (flags.includes('--plan')) {
    console.log(`Lab folder: ${lab}\nLogin, once: ${loginCommand(lab)}\n${todo.length} messages (at most ${MAX_MESSAGES}), ${MODEL}, while at least ${floor}% of the week is left:`);
    for (const n of todo) console.log(`\n${n}: ${SESSIONS[n].shows}\n   ${SESSIONS[n].prompt}`);
    return;
  }
  if (flags.includes('--report')) { folders(lab); return report(lab); }
  prepare(lab);
  folders(lab);
  needLogin(lab);
  install(lab);
  try {
    for (const n of todo) {
      await mayGoOn(lab, flags.includes('--limit-not-shown-ok'), BOX);
      const left = await leftOfWindow(lab, 10080);
      console.log(`week: ${left === null ? 'not shown' : `${left}% left`}`);
      if (left !== null && left < floor) throw new Stop(`less than ${floor}% of the week is left`);
      await session(lab, n);
    }
  } finally { report(lab); }
}

try { await main(process.argv.slice(2)); } catch (e) {
  if (!(e instanceof Stop)) throw e;
  console.error(`\nstopped: ${e.message}`);
  process.exitCode = 1;
}
