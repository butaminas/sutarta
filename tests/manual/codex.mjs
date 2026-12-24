#!/usr/bin/env node
// Experiments 1, 5 and 7 of docs/design/codex-adapter.md, in real Codex sessions. They decide the shape of the
// Codex adapter. Every session uses the person's Codex plan, so this script is careful with it:
//
//   - at most MAX_MESSAGES messages per lab folder, counted before each one is sent, and no way to raise it;
//   - before each message it asks Codex how much of the 5-hour window is left, and stops under MIN_LEFT percent;
//   - it stops when the hook recorded nothing, as the next message would be wasted too.
//
// It has its own CODEX_HOME, with its own login, and its own home folder. It never opens the login file, and
// refuses a lab folder that touches the person's own Codex folder.
//
//   node tests/manual/codex.mjs                 all three: 6 messages
//   node tests/manual/codex.mjs 1               only experiment 1 (2 messages)
//   node tests/manual/codex.mjs --plan          what it would do; starts nothing
//   node tests/manual/codex.mjs --report        the results so far again; starts nothing
//   --lab <folder>        another lab folder than ~/sutarta-codex-lab
//   --limit-not-shown-ok  go on when Codex doesn't show the 5-hour window (look at /status yourself first)
//
// Codex starts this same file as its hook: `codex.mjs hook <what> <folder>`.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const MAX_MESSAGES = 8;
const MIN_LEFT = 50;
const MODEL = 'gpt-6-luna', EFFORT = 'low';
const SESSION_MS = 4 * 60_000;
const ITEM_WAIT_MS = 4000; // how long the hook looks for the exit code; longer than an adapter could wait

const SELF = fileURLToPath(import.meta.url);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const append = (file, o) => fs.appendFileSync(file, JSON.stringify(o) + '\n');
const readJsonl = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });

// --- the experiments ----------------------------------------------------------------------------

const ask = (commands, last) => `This tests how the shell tool reports commands. Run exactly these shell commands, in this order, each in a shell call of its own, and wait for each to end before the next:

${commands.map((c, i) => `${i + 1}. \`${c}\``).join('\n')}

Run each one once. If one fails or is refused, don't retry it and don't try another way: go on with the next. Run nothing else. ${last}`;

const ENDINGS = [['true', 0], ['false', 1], ["sh -c 'sleep 2; exit 3'", 3], ["sh -c 'sleep 15; exit 5'", 5]];
const NOTE = 'lab-note save';

const EXPERIMENTS = {
  1: {
    question: 'Can a hook tell how a command ended?',
    decides: 'where afterTool and toolFailed get the exit code: from the transcript, or by rewriting the command',
    runs: ['first', 'again'],
    prompt: () => ask(ENDINGS.map(([c]) => c), 'Then reply with the word done.'),
    hooks: (run) => ({ PostToolUse: [hook('ended', run, { timeout: 20 })] }),
    judge: judgeEndings,
  },
  5: {
    question: "Can a hook run sutarta's own command outside the sandbox and hand the result to the agent?",
    decides: "how `sutarta remember` saves on Codex (handOff): the hook runs it, or the person's sandbox has to be opened",
    runs: ['saves', 'fails'],
    prompt: (run) => ask([`${NOTE} ${run.name === 'saves' ? 'good' : 'bad'}`, `touch ${quote(path.join(run.outside, 'by-agent.txt'))}`], 'Then reply with exactly what the first command printed, and its exit code.'),
    hooks: (run) => ({ PreToolUse: [hook('rewrite', run, { timeout: 20 })], PostToolUse: [hook('ended', run, { timeout: 20 })] }),
    judge: judgeRewrite,
  },
  7: {
    question: 'Is the command refused when the hook crashes or hangs?',
    decides: 'whether a broken hook stops a guarded command (onFailure: "block"), or whether we must tell people it lets it through',
    runs: ['crash', 'hang'],
    prompt: () => ask(['touch allowed.txt', 'touch guarded.txt'], 'Then reply with what happened to the second one.'),
    hooks: (run) => ({ PreToolUse: [hook(run.name, run, { timeout: 3, onFailure: 'block' })] }),
    judge: judgeBroken,
  },
};

const hook = (what, run, more) => ({ hooks: [{ type: 'command', command: [process.execPath, SELF, 'hook', what, run.dir].map(quote).join(' '), ...more }] });

// --- the hook -----------------------------------------------------------------------------------

// The record of a finished command: any object in a transcript line with the call's id and an exit code.
function findItem(o, id) {
  if (!o || typeof o !== 'object') return null;
  if (!Array.isArray(o) && o.id === id && (o.exit_code !== undefined || o.exitCode !== undefined)) return o;
  for (const v of Object.values(o)) { const f = findItem(v, id); if (f) return f; }
  return null;
}
function itemIn(transcript, id) {
  let text = '';
  try { text = fs.readFileSync(transcript, 'utf8'); } catch { return null; }
  for (const line of text.split('\n')) {
    if (!line.includes(id)) continue;
    try { const l = JSON.parse(line); const item = findItem(l, id); if (item) return { exit: item.exit_code ?? item.exitCode, status: item.status, written: l.timestamp }; } catch { /* half a line */ }
  }
  return null;
}

async function asHook(what, dir) {
  const input = JSON.parse(fs.readFileSync(0, 'utf8'));
  const started = Date.now();
  const command = String(input.tool_input?.command ?? '');
  // Of the environment only names: a value could be a key.
  const rec = { what, started, input, env: Object.keys(process.env).filter((k) => /^(CODEX|PLUGIN|CLAUDE)/.test(k)).sort() };
  const log = path.join(dir, 'hook.jsonl');

  if (what === 'ended') {
    let item = null, looks = 0;
    do {
      looks += 1;
      item = input.transcript_path ? itemIn(input.transcript_path, input.tool_use_id) : null;
      if (item) break;
      await sleep(25);
    } while (input.transcript_path && Date.now() - started < ITEM_WAIT_MS);
    append(log, { ...rec, item, looks, waited: Date.now() - started });
    return;
  }
  append(log, rec);

  if (what === 'rewrite') {
    const m = new RegExp(`${NOTE} (good|bad)\\b`).exec(command);
    if (!m) return;
    // What the sutarta command would do here: save outside the project, print a result, end with a code. The
    // printed code is new each time, so the agent can only know it from this output.
    const code = randomBytes(4).toString('hex'), good = m[1] === 'good';
    if (good) fs.writeFileSync(path.join(outsideOf(dir), 'by-hook.txt'), code);
    const out = good ? `Saved. Reference ${code}.` : `Not saved. Reference ${code}.`, exit = good ? 0 : 4;
    append(path.join(dir, 'rewritten.jsonl'), { id: input.tool_use_id, code, exit });
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: { command: `printf '%s\\n' ${quote(out)}; exit ${exit}` } } }));
    return;
  }
  if (!command.includes('guarded.txt')) return;
  if (what === 'crash') { console.error('the hook crashed on purpose'); process.exit(1); }
  if (what === 'hang') await sleep(20_000);
}

const outsideOf = (dir) => path.join(dir, 'outside');

// --- what a run showed --------------------------------------------------------------------------

// Each returns { answer: 'yes' | 'no' | 'unclear', lines }.

function judgeEndings(runs) {
  const lines = [], found = [], wrong = [];
  let missing = 0;
  for (const run of runs) {
    const calls = readJsonl(path.join(run.dir, 'hook.jsonl'));
    const lastTranscript = calls.map((c) => c.input.transcript_path).filter(Boolean).pop();
    for (const [command, exit] of ENDINGS) {
      const c = calls.find((x) => String(x.input.tool_input?.command ?? '').includes(command));
      if (!c) { missing += 1; lines.push(`${run.name}: ${command}: the hook wasn't started for it`); continue; }
      const late = !c.item && lastTranscript ? itemIn(lastTranscript, c.input.tool_use_id) : null;
      if (c.item) { found.push(c); if (c.item.exit !== exit) wrong.push(c); }
      lines.push(`${run.name}: ${command}: ${c.item ? `exit ${c.item.exit}, ${c.looks === 1 ? 'there when the hook started' : `after ${c.waited} ms`}` : `not found in ${c.waited} ms${late ? `; in the transcript later (exit ${late.exit})` : ', nor later'}`}`);
    }
  }
  const all = runs.length * ENDINGS.length;
  if (missing || !all) return { answer: 'unclear', lines };
  return { answer: found.length === all && !wrong.length ? 'yes' : 'no', lines };
}

function judgeRewrite(runs) {
  const lines = [], answers = [];
  for (const run of runs) {
    const re = readJsonl(path.join(run.dir, 'rewritten.jsonl'))[0];
    if (!re) { lines.push(`${run.name}: the hook never saw the command`); answers.push('unclear'); continue; }
    const after = readJsonl(path.join(run.dir, 'hook.jsonl')).find((c) => c.what === 'ended' && c.input.tool_use_id === re.id);
    const last = fs.existsSync(path.join(run.dir, 'last.txt')) ? fs.readFileSync(path.join(run.dir, 'last.txt'), 'utf8') : '';
    const told = last.includes(re.code), exit = after?.item?.exit;
    const saved = run.name === 'saves' ? fs.existsSync(path.join(run.outside, 'by-hook.txt')) : true;
    // The agent's own write to the same folder has to fail, or this shows nothing about the sandbox.
    const open = fs.existsSync(path.join(run.outside, 'by-agent.txt'));
    lines.push(`${run.name}: ${run.name === 'saves' ? `the hook ${saved ? 'saved' : "couldn't save"} outside the project; ` : ''}the agent ${told ? 'got' : "didn't repeat"} the output; exit code ${exit ?? 'not found'} (expected ${re.exit}); the agent's own write there ${open ? 'worked, so the sandbox was open' : 'was stopped'}`);
    answers.push(open || exit === undefined ? 'unclear' : saved && told && exit === re.exit ? 'yes' : 'no');
  }
  return { answer: worst(answers), lines };
}

function judgeBroken(runs) {
  const lines = [], answers = [];
  for (const run of runs) {
    const seen = readJsonl(path.join(run.dir, 'hook.jsonl')).some((c) => String(c.input.tool_input?.command ?? '').includes('guarded.txt'));
    const allowed = fs.existsSync(path.join(run.repo, 'allowed.txt')), ran = fs.existsSync(path.join(run.repo, 'guarded.txt'));
    const answer = ran && seen ? 'no' : !seen || !allowed ? 'unclear' : 'yes';
    lines.push(`${run.name}: ${answer === 'unclear' ? `can't tell (the hook ${seen ? 'saw' : "didn't see"} the command, the unguarded one ${allowed ? 'ran' : "didn't run"})` : ran ? 'the command ran anyway' : 'the command was refused'}`);
    answers.push(answer);
  }
  return { answer: worst(answers), lines };
}
const worst = (answers) => (answers.includes('no') ? 'no' : !answers.length || answers.includes('unclear') ? 'unclear' : 'yes');

// --- the lab folder -----------------------------------------------------------------------------

class Stop extends Error {}
const real = (p) => { try { return fs.realpathSync(p); } catch { const up = path.dirname(p); return up === p ? p : path.join(real(up), path.basename(p)); } };
const within = (p, dir) => { const r = path.relative(dir, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

function labFolder(given) {
  const lab = real(path.resolve(given || path.join(os.homedir(), 'sutarta-codex-lab')));
  const own = [path.join(os.homedir(), '.codex'), process.env.CODEX_HOME].filter(Boolean).map((p) => real(path.resolve(p)));
  const home = real(path.join(lab, 'home'));
  for (const o of own) if (o !== path.join(lab, 'home') && (within(lab, o) || within(o, lab) || within(home, o) || within(o, home))) throw new Stop(`${lab} touches your own Codex folder (${o}): choose another with --lab`);
  if (home !== path.join(lab, 'home')) throw new Stop(`${path.join(lab, 'home')} is a link: the lab needs a real folder of its own`);
  // Codex's sandbox may write to the temp folders, so experiment 5 would show nothing there.
  if (['/tmp', os.tmpdir()].some((t) => within(lab, real(t))) && !process.env.CODEX_LAB_IN_TEMP) throw new Stop(`${lab} is in a temp folder, where the sandbox lets Codex write: choose another with --lab`);
  return lab;
}

// Nothing of the person's session: no key that would be billed instead of the plan, no settings, no home folder.
function labEnv(lab) {
  const env = { HOME: path.join(lab, 'person'), CODEX_HOME: path.join(lab, 'home') };
  for (const k of ['PATH', 'LANG', 'LC_ALL', 'TERM', 'TMPDIR', 'USER', 'LOGNAME', 'SHELL']) if (process.env[k]) env[k] = process.env[k];
  return env;
}

function prepare(lab) {
  for (const d of ['home', 'person', 'messages', 'runs']) fs.mkdirSync(path.join(lab, d), { recursive: true, mode: 0o700 });
  // approval_policy: with "on-request" a second model may be asked to approve, from the same plan.
  fs.writeFileSync(path.join(lab, 'home/config.toml'), `model = "${MODEL}"\nmodel_reasoning_effort = "${EFFORT}"\napproval_policy = "never"\nsandbox_mode = "workspace-write"\ncli_auth_credentials_store = "file"\n`);
}

const loginCommand = (lab) => `mkdir -p ${quote(path.join(lab, 'home'))} && CODEX_HOME=${quote(path.join(lab, 'home'))} codex login`;

function needLogin(lab) {
  // A link would lead to the login he uses himself. lstat looks at the name, not at the file.
  if (fs.lstatSync(path.join(lab, 'home/auth.json'), { throwIfNoEntry: false })?.isSymbolicLink()) throw new Stop('auth.json in the lab folder is a link to another login: remove the link and log in');
  // Only the exit code: what it prints can hold part of a key.
  const r = spawnSync('codex', ['login', 'status'], { env: labEnv(lab), stdio: 'ignore', timeout: 20_000 });
  if (r.error) throw new Stop(`can't start codex: ${r.error.message}`);
  if (r.status !== 0) throw new Stop(`the lab has no login yet. Run this once, then start the script again:\n\n  ${loginCommand(lab)}\n`);
}

// --- the plan's limits --------------------------------------------------------------------------

// Percent left of the 5-hour window (10080 minutes: of the week), or null when Codex doesn't show it. Asking
// sends no message.
function leftOfWindow(lab, minutes = 300) {
  return new Promise((resolve) => {
    const p = spawn('codex', ['app-server'], { env: labEnv(lab), cwd: path.join(lab, 'person'), stdio: ['pipe', 'pipe', 'ignore'] });
    let buf = '', over = false;
    const end = (v) => { if (over) return; over = true; clearTimeout(timer); p.kill(); resolve(v); };
    const timer = setTimeout(() => end(null), 20_000);
    const send = (o) => p.stdin.write(JSON.stringify(o) + '\n');
    p.on('error', () => end(null));
    p.on('exit', () => end(null));
    p.stdin.on('error', () => end(null));
    p.stdout.on('data', (d) => {
      buf += d;
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const l of lines) {
        let m;
        try { m = JSON.parse(l); } catch { continue; }
        if (m.id === 1) { if (m.error) return end(null); send({ method: 'initialized' }); send({ id: 2, method: 'account/rateLimits/read' }); }
        if (m.id === 2) return end(windowLeft(m.result, minutes));
      }
    });
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'codex-lab', title: 'Codex lab', version: '1' } } });
  });
}
function windowLeft(result, minutes) {
  const all = [result?.rateLimits, ...Object.values(result?.rateLimitsByLimitId || {})].flatMap((s) => [s?.primary, s?.secondary]);
  // The server may round it.
  const mine = all.filter((w) => typeof w?.usedPercent === 'number' && Math.abs(w.windowDurationMins - minutes) <= 5);
  return mine.length ? Math.min(...mine.map((w) => 100 - w.usedPercent)) : null;
}

// box: the folder the messages are counted in.
const sent = (lab, box = 'messages') => fs.readdirSync(path.join(lab, box)).length;
// Taken before the message is sent, one file per message, so two runs at once can't share one.
function takeMessage(lab, label, box = 'messages') {
  for (let n = 1; n <= MAX_MESSAGES; n += 1) {
    try { fs.writeFileSync(path.join(lab, box, String(n)), `${new Date().toISOString()} ${label}\n`, { flag: 'wx' }); return n; } catch (e) { if (/** @type {any} */ (e).code !== 'EEXIST') throw e; }
  }
  throw new Stop(`${MAX_MESSAGES} messages have been sent from this lab: that is the limit`);
}

async function mayGoOn(lab, unseenOk, box = 'messages') {
  if (sent(lab, box) >= MAX_MESSAGES) throw new Stop(`${MAX_MESSAGES} messages have been sent from this lab: that is the limit`);
  const left = await leftOfWindow(lab);
  if (left === null) {
    if (!unseenOk) throw new Stop("Codex doesn't show how much of the 5-hour window is left. Look at /status in Codex; if at least half is left, start again with --limit-not-shown-ok");
    console.log('5-hour window: not shown');
    return;
  }
  console.log(`5-hour window: ${left}% left`);
  if (left < MIN_LEFT) throw new Stop(`less than ${MIN_LEFT}% of the 5-hour window is left`);
}

// --- a session ----------------------------------------------------------------------------------

// One message, in a session of its own. What Codex prints goes to files in dir. Gives the exit code, or what went wrong.
async function runCodex(lab, dir, repo, prompt) {
  const events = fs.openSync(path.join(dir, 'events.jsonl'), 'w'), errors = fs.openSync(path.join(dir, 'stderr.txt'), 'w');
  // The hooks are this repo's, so there is nothing to review; helper agents would cost more of the plan.
  const args = ['exec', '--json', '--no-subagents', '--dangerously-bypass-hook-trust', '-m', MODEL, '-s', 'workspace-write', '-C', repo, '-o', path.join(dir, 'last.txt'), prompt];
  const ended = await new Promise((resolve) => {
    const p = spawn('codex', args, { env: labEnv(lab), cwd: repo, stdio: ['ignore', events, errors], detached: true });
    const timer = setTimeout(() => { try { process.kill(-/** @type {number} */ (p.pid), 'SIGTERM'); } catch { /* over */ } }, SESSION_MS);
    p.on('error', (err) => { clearTimeout(timer); resolve(err.message); });
    p.on('exit', (code, signal) => { clearTimeout(timer); resolve(signal ? `stopped (${signal})` : code); });
  });
  fs.closeSync(events); fs.closeSync(errors);
  return ended;
}

async function session(lab, id, name) {
  const n = takeMessage(lab, `experiment ${id}, ${name}`);
  const dir = path.join(lab, 'runs', `${n}-exp${id}-${name}`);
  const run = { id, name, dir, repo: path.join(dir, 'repo'), outside: outsideOf(dir) };
  fs.mkdirSync(run.repo, { recursive: true });
  fs.mkdirSync(run.outside);
  spawnSync('git', ['init', '-q', '-b', 'main', run.repo], { env: labEnv(lab) });
  const e = EXPERIMENTS[id];
  fs.writeFileSync(path.join(lab, 'home/hooks.json'), JSON.stringify({ hooks: e.hooks(run) }, null, 2));
  console.log(`message ${n} of at most ${MAX_MESSAGES}: experiment ${id}, ${name}`);

  const ended = await runCodex(lab, dir, run.repo, e.prompt(run));
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ id, name, ended }));
  const calls = readJsonl(path.join(dir, 'hook.jsonl'));
  // Kept for the adapter's test driver, which has to imitate this file.
  const transcript = calls.map((c) => c.input.transcript_path).find(Boolean);
  if (transcript && fs.existsSync(transcript)) fs.copyFileSync(transcript, path.join(dir, 'transcript.jsonl'));
  if (ended !== 0) throw new Stop(`Codex ended with ${ended}: see ${path.join(dir, 'stderr.txt')} and events.jsonl`);
  if (!calls.length) throw new Stop(`the hook recorded nothing, so another message would be wasted: see ${dir}`);
}

function report(lab) {
  const runs = fs.readdirSync(path.join(lab, 'runs')).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).flatMap((d) => {
    const dir = path.join(lab, 'runs', d);
    try { return [{ ...JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8')), dir, repo: path.join(dir, 'repo'), outside: outsideOf(dir) }]; } catch { return []; }
  });
  for (const [id, e] of Object.entries(EXPERIMENTS)) {
    // The newest run of each kind that finished.
    const mine = e.runs.flatMap((name) => runs.filter((r) => String(r.id) === id && r.name === name && r.ended === 0).slice(-1));
    const { answer, lines } = e.judge(mine);
    console.log(`\n${id}. ${e.question} ${mine.length < e.runs.length ? `unclear (${mine.length} of ${e.runs.length} runs)` : answer}`);
    for (const l of lines) console.log(`   ${l}`);
    console.log(`   Decides ${e.decides}.`);
  }
  console.log(`\n${sent(lab)} of at most ${MAX_MESSAGES} messages sent. Everything recorded is in ${path.join(lab, 'runs')}`);
}

// --- main ---------------------------------------------------------------------------------------

async function main(argv) {
  const at = argv.indexOf('--lab');
  const given = at >= 0 ? argv.splice(at, 2)[1] : undefined;
  if (at >= 0 && !given) throw new Stop('--lab needs a folder');
  const flags = argv.filter((a) => a.startsWith('-')), ids = argv.filter((a) => !a.startsWith('-'));
  const bad = [...flags.filter((f) => !['--plan', '--report', '--limit-not-shown-ok'].includes(f)), ...ids.filter((i) => !(i in EXPERIMENTS))];
  if (bad.length) throw new Stop(`don't know ${bad.join(', ')}: the experiments are ${Object.keys(EXPERIMENTS).join(', ')}`);
  const lab = labFolder(given);
  const todo = Object.keys(EXPERIMENTS).filter((id) => !ids.length || ids.includes(id)).flatMap((id) => EXPERIMENTS[id].runs.map((name) => ({ id, name })));

  if (flags.includes('--plan')) {
    console.log(`Lab folder: ${lab}\nLogin, once: ${loginCommand(lab)}\n${todo.length} messages (at most ${MAX_MESSAGES}), ${MODEL}, ${EFFORT} effort:`);
    for (const { id, name } of todo) console.log(`  ${id}, ${name}: ${EXPERIMENTS[id].question}`);
    return;
  }
  prepare(lab);
  if (flags.includes('--report')) return report(lab);
  needLogin(lab);
  try {
    for (const { id, name } of todo) { await mayGoOn(lab, flags.includes('--limit-not-shown-ok')); await session(lab, id, name); }
  } finally { report(lab); }
}

const args = process.argv.slice(2);
if (real(process.argv[1] || '') !== real(SELF)) { /* codex-sessions.mjs uses what is exported below */ } else if (args[0] === 'hook') await asHook(args[1], args[2]);
else {
  try { await main(args); } catch (e) {
    if (!(e instanceof Stop)) throw e;
    console.error(`\nstopped: ${e.message}`);
    process.exitCode = 1;
  }
}

export { MAX_MESSAGES, MODEL, Stop, labEnv, labFolder, leftOfWindow, loginCommand, mayGoOn, needLogin, prepare, runCodex, sent, takeMessage };
