// The contract tests' way into a host. A test says what happens in a session ("the person says X, the
// agent runs Y, the turn ends") and never how a host reports it; a driver turns that into the host's
// own events and back. The same tests run on every driver: the fake host here, and each adapter with a
// tests/adapters/<name>/driver.mjs.
//
// A driver is { name, can, mainFile, remember, session }:
//   can        the optional parts this host has:
//                'ask'      it can put a question to the person (host.asks)
//                'allow'    it can run a call without its own permission prompt
//                'judge'    it can have a message read in the background (host.judges)
//                'sweep'    it says which files the sweep checks (host.isSwept)
//                'helpers'  it has helper agents, and says which one made a call
//                'heard'    a command can look up what the person said (host.heard)
//                'read'     it has a tool of its own that reads a file (without it the agent uses its shell)
//   remember   how the agent records something, by the name it knows (host.words.remember)
//   mainFile   the instruction file a project-wide rule goes in
//   cannot     the tests its CLI can't pass, by their exact title, each with the reason. Such a test still runs, and has
//              to fail: one that passes is taken off the list
//   session(root, { data, env, judge })   a session starts in the project (judge: the shell command that
//                reads messages in the background; without it nobody does); it gives:
//     first                   what its start said
//     starts(source)          the same session starts again ('startup', 'resume', 'clear' or 'compact')
//     says(text)              the person sends a message, which begins a turn
//     tries(call, helper)     the agent (or this helper of it) is about to make a call: shell(), edit(), write() or read() below
//     did(call, output, helper)   it made the call, and it worked
//     failed(command, error)  the shell command failed
//     ends({ scheduled })     the agent ends its turn (scheduled: the prompts it has set for later)
//     approval()              the command line that runs when the person says yes to the question of the last tries; null: none was put
//     handed()                what the session start gave the agent's shell: { SUTARTA_HOST, … }
//     agentShell(line)        a line as the agent's shell runs it, whoever was asked
//     agentRuns(args, approved)  the sutarta command from the agent's shell (approved: the person said yes to it in the last tries)
//     personRuns(...args)     the sutarta command from the person's own terminal, in the project, with SUTARTA_HOST and SUTARTA_DATA only
//     transcript              the file the hooks read the person's messages from, on a host that has one
//     root, data              the project, and sutarta's data folder
// Each of the first seven answers { refused, asks, allowed, context, notice, sentBack }, '' for what wasn't said.
// Anything else the engine or the CLI's hook gives is an error: a driver never drops it.
//   refused   the call doesn't run, and the agent is told this
//   asks      the person is asked this before the call runs (only with 'ask')
//   allowed   the call runs without the CLI's own permission prompt, for this reason (only with 'allow')
//   context   the agent is told this
//   notice    the person is told this
//   sentBack  the agent is sent back to work instead of ending its turn, which sutarta never does
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO, tmpdir } from '../helpers.mjs';
import { sensitive } from '../../core/approval.js';
import fake, { asking } from './fake/driver.mjs';

const ADAPTERS = path.join(REPO, 'tests/adapters');
const found = fs.readdirSync(ADAPTERS).map((d) => path.join(ADAPTERS, d, 'driver.mjs')).filter((f) => fs.existsSync(f));
export const drivers = [fake, ...await Promise.all(found.map(async (f) => (await import(f)).default))];
// TEST_HOST=<name>: that one only.
const chosen = drivers.filter((d) => !process.env.TEST_HOST || d.name === process.env.TEST_HOST);
/** The hosts here, and the fake one again as a CLI that can ask: for the tests about the person's approval. */
export const withAsking = chosen.flatMap((d) => (d === fake ? [fake, asking] : [d]));
if (!chosen.length) throw new Error(`TEST_HOST=${process.env.TEST_HOST}: no such driver; there are ${drivers.map((d) => d.name).join(', ')}`);

// The calls an agent makes. Files are relative to the project.
export const shell = (command) => ({ shell: command });
export const edit = (file, from = 'a', to = 'b') => ({ file, from, to });
export const write = (file, content) => ({ file, content });
export const read = (file) => ({ file, read: true });

/** Nothing at all was said. */
export const quiet = (said, message) => assert.deepEqual(said, { refused: '', asks: '', allowed: '', context: '', notice: '', sentBack: '' }, message);
/** A sutarta command that worked. */
export const ok = (r) => { assert.equal(r.status, 0, r.stdout + r.stderr); return r; };
export const idIn = (r) => /\d{8}-[0-9a-f]{8}/.exec(r.stdout)[0];
export const put = (root, rel, text) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
export const add = (root, rel, text) => fs.appendFileSync(path.join(root, rel), text);
export const get = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
/** The files in the data folder, with their text. Read again when one goes meanwhile: the background check takes locks. */
export const kept = (data, tries = 50) => {
  try {
    return fs.readdirSync(data, { recursive: true }).map((f) => path.join(data, String(f))).filter((f) => fs.statSync(f, { throwIfNoEntry: false })?.isFile()).map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));
  } catch (e) {
    if (e.code !== 'ENOENT' || !tries) throw e;
    return kept(data, tries - 1);
  }
};
const who = { GIT_AUTHOR_NAME: 'Dev One', GIT_AUTHOR_EMAIL: 'd@x.invalid', GIT_COMMITTER_NAME: 'Dev One', GIT_COMMITTER_EMAIL: 'd@x.invalid' };
export const git = (root, ...a) => execFileSync('git', a, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...who } }).toString();

export const commandOf = (args) => ['sutarta', ...args.map((a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`))].join(' ');

// Who reads the messages in the background: a stand-in that answers from the words. log: a file it adds what it was sent to.
export const standIn = (log = '') => `${log ? `FAKE_JUDGE_LOG='${log}' ` : ''}'${process.execPath}' '${path.join(REPO, 'tests/fake-judge.mjs')}'`;

// What the tests' rules are about and the app doesn't have: a rule that covers nothing is asked about first.
const RULED = ['docs/api.md', 'server/greet.js', 'server/footer.js', 'web/footer.js', 'web/menu.js'], SCRIPTS = ['reset', 'wipe', 'zebra'];
/** A small app in a git repo, its instructions in the host's own file. */
export function project(mainFile) {
  const root = tmpdir();
  fs.cpSync(path.join(REPO, 'tests/fixtures/shared-app'), root, { recursive: true });
  if (mainFile !== 'CLAUDE.md') fs.renameSync(path.join(root, 'CLAUDE.md'), path.join(root, mainFile));
  for (const f of RULED) put(root, f, '// hello\n');
  const pkg = JSON.parse(get(root, 'package.json'));
  for (const name of SCRIPTS) pkg.scripts[name] = `echo ${name}`;
  put(root, 'package.json', `${JSON.stringify(pkg, null, 2)}\n`);
  git(root, 'init', '-q', '-b', 'main'); git(root, 'config', 'user.name', 'Dev One'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'init');
  return root;
}

/**
 * One test, run on every driver. fn gets the host: { name, can, mainFile, remember, project(), session(root, opts) }.
 * needs: an optional part the test is about (a host without it has nothing here to test); on: other drivers than all.
 */
export function contract(title, fn, { needs = '', on = chosen } = {}) {
  for (const d of on) {
    if (needs && !d.can.includes(needs)) continue;
    const why = d.cannot?.[title];
    if (why) test(`${d.name} can't: ${title} (${why})`, () => assert.rejects(async () => fn(hostOf(d)), undefined, `it can: take it off the list in ${d.name}'s driver`));
    else test(`${d.name}: ${title}`, () => fn(hostOf(d)));
  }
}
const hostOf = (d) => ({
  name: d.name, can: d.can, mainFile: d.mainFile, remember: d.remember,
  project: () => project(d.mainFile),
  session(root, opts) {
    const s = d.session(root, opts);
    // The agent runs a sutarta command. One that waits for the person is put to them first, and they say yes.
    s.sutarta = (...args) => {
      const said = sensitive(args) ? s.tries(shell(commandOf(args))) : null;
      return said?.refused ? { status: 4, stdout: '', stderr: said.refused } : s.agentRuns(args, !!said?.asks);
    };
    return s;
  },
});

/** One test with two CLIs on one machine. fn gets the host, and another one beside it: each adapter with the next, the fake one with the first. */
export const twoClis = (title, fn) => contract(title, (host) => fn(host, hostOf(drivers.find((d) => d.name !== host.name && d !== fake))));
/** One test with every CLI on one machine: fn gets them all. */
export const allClis = (title, fn) => test(`all: ${title}`, () => fn([fake, ...drivers.filter((d) => d !== fake && d !== asking)].map(hostOf)));
