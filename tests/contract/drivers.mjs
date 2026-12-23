// The contract tests' way into a host. A test says what happens in a session ("the person says X, the
// agent runs Y, the turn ends") and never how a host reports it; a driver turns that into the host's
// own events and back. The same tests run on every driver: the fake host here, and each adapter with a
// tests/adapters/<name>/driver.mjs.
//
// A driver is { name, can, mainFile, remember, session }:
//   can        the optional parts this host has:
//                'ask'    it can put a question to the person (host.asks)
//                'allow'  it can run a call without its own permission prompt
//   remember   how the agent records something, by the name it knows (host.words.remember)
//   mainFile   the instruction file a project-wide rule goes in
//   session(root, { data, env })   a session starts in the project; it gives:
//     first                   what its start said
//     starts(source)          the same session starts again ('startup', 'resume', 'clear' or 'compact')
//     says(text)              the person sends a message, which begins a turn
//     tries(call)             the agent is about to make a call: shell(), edit(), write() or read() below
//     did(call, output)       it made the call, and it worked
//     failed(command, error)  the shell command failed
//     ends({ again, reply })  the agent ends its turn (again: it was already sent back once)
//     handed()                what the session start gave the agent's shell: { SUTARTA_HOST, … }
//     agentRuns(args, approved)  the sutarta command from the agent's shell (approved: the person said yes to it in the last tries)
//     personRuns(...args)     the sutarta command from the person's own terminal, in the project, with SUTARTA_HOST and SUTARTA_DATA only
//     root, data              the project, and sutarta's data folder
// Each of the first seven answers { refused, asks, allowed, context, notice, sentBack }, '' for what wasn't said.
// Anything else the engine or the CLI's hook gives is an error: a driver never drops it.
//   refused   the call doesn't run, and the agent is told this
//   asks      the person is asked this before the call runs (only with 'ask')
//   allowed   the call runs without the CLI's own permission prompt, for this reason (only with 'allow')
//   context   the agent is told this
//   notice    the person is told this
//   sentBack  the agent goes on working, with this to answer
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { REPO, tmpdir } from '../helpers.mjs';
import { sensitive } from '../../core/approval.js';
import fake from './fake/driver.mjs';

const ADAPTERS = path.join(REPO, 'tests/adapters');
const found = fs.readdirSync(ADAPTERS).map((d) => path.join(ADAPTERS, d, 'driver.mjs')).filter((f) => fs.existsSync(f));
export const drivers = [fake, ...await Promise.all(found.map(async (f) => (await import(f)).default))];
// TEST_HOST=<name>: that one only.
const chosen = drivers.filter((d) => !process.env.TEST_HOST || d.name === process.env.TEST_HOST);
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
/** The files in the data folder, with their text. */
export const kept = (data) => fs.readdirSync(data, { recursive: true }).map((f) => path.join(data, String(f))).filter((f) => fs.statSync(f).isFile()).map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));
const who = { GIT_AUTHOR_NAME: 'Dev One', GIT_AUTHOR_EMAIL: 'd@x.invalid', GIT_COMMITTER_NAME: 'Dev One', GIT_COMMITTER_EMAIL: 'd@x.invalid' };
export const git = (root, ...a) => execFileSync('git', a, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ...who } }).toString();

const commandOf = (args) => ['sutarta', ...args.map((a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", "'\\''")}'`))].join(' ');

/** A small app in a git repo, its instructions in the host's own file. */
export function project(mainFile) {
  const root = tmpdir();
  fs.cpSync(path.join(REPO, 'tests/fixtures/shared-app'), root, { recursive: true });
  if (mainFile !== 'CLAUDE.md') fs.renameSync(path.join(root, 'CLAUDE.md'), path.join(root, mainFile));
  git(root, 'init', '-q', '-b', 'main'); git(root, 'config', 'user.name', 'Dev One'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'init');
  return root;
}

/**
 * One test, run on every driver. fn gets the host: { name, can, mainFile, remember, project(), session(root, opts) }.
 */
export function contract(title, fn) {
  for (const d of chosen) {
    test(`${d.name}: ${title}`, () => fn({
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
    }));
  }
}
