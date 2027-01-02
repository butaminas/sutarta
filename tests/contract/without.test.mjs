// docs/adapters.md says what is lost without each optional part of a host. The fake host has none of
// them, so each row is checked on it as it is: an adapter built from the page alone gets this.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PRELOADED, REPO, cliData, tmpdir } from '../helpers.mjs';
import * as engine from '../../core/session.js';
import { passedOn, setTrust } from '../../core/trust.js';
import { createHost } from './fake/host.mjs';
import fake from './fake/driver.mjs';
import claude from '../adapters/claude-code/driver.mjs';
import { project, shell, edit, write, quiet, ok, idIn, put, get, add, git } from './drivers.mjs';

const start = (opts, root = project(fake.mainFile)) => ({ root, s: fake.session(root, opts) });
const hold = (s, ...more) => s.agentRuns(['remember', '--kind', 'hold', '--text', 'Leave docs alone', '--who', 'me', '--why', 'none', '--until', 'Ana says so', '--paths', 'docs/**', ...more]);
const RULE = 'From now on, always run the linter before you commit.';
// Nothing said to this CLI's people may be about another one, or promise what it can't do.
const own = (text) => { assert.doesNotMatch(text, /Claude|\/config|\/plugin|gets a prompt|after ! in/); return text; };
// A command the agent was told to give the person, in a terminal that has nothing of the session's. The
// fake CLI isn't registered in adapters/index.js, so its own entry point stands in for scripts/sutarta.
const PROGRAM = `sh ${path.join(REPO, 'scripts/sutarta')} `;
const lineIn = (text) => text.split('\n').find((l) => l.startsWith('SUTARTA_HOST='));
function inTheirTerminal(root, text) {
  const line = lineIn(text);
  assert.ok(line?.includes(PROGRAM), text);
  return sh(root, line, {});
}
const sh = (cwd, line, env) => spawnSync('sh', ['-c', line.replace(PROGRAM, `'${process.execPath}' '${path.join(REPO, 'tests/contract/fake/run.mjs')}' cli `)], { cwd, encoding: 'utf8', env: { ...PRELOADED, PATH: process.env.PATH, HOME: process.env.HOME, ...env } });

const ROWS = {
  helperStart() {
    const { root, s } = start();
    ok(s.agentRuns(['remember', '--kind', 'block', '--text', 'Never run db:fresh', '--who', 'me', '--why', 'none', '--run', 'npm run db:fresh', '--start', 'strict']));
    const ctx = engine.context(createHost({ env: { FAKE_DATA: s.data } }), { cwd: root, sessionId: 'x', turnId: 'y', helper: 'z' });
    assert.ok(engine.beforeTool(ctx, { kind: 'shell', command: 'npm run db:fresh' })?.deny, "a helper's call is checked");
  },
  asks() {
    const { root, s } = start();
    s.says('Leave docs alone until Ana says so.');
    const id = idIn(ok(hold(s)));
    for (const c of [`sutarta end ${id} --why 'it is done'`, `npm test && sutarta end ${id} --why 'it is done'`]) {
      const said = s.tries(shell(c));
      assert.equal(said.asks, '');
      assert.match(own(said.refused), /ends a rule: hold "Leave docs alone".*can't be asked here/, c);
    }
    // The command itself says the same when the CLI didn't see it coming.
    const r = s.agentRuns(['end', id, '--why', 'it is done']);
    assert.equal(r.status, 4);
    const given = own(r.stderr);
    // It is the person's to run: not the agent's, before or in its shell.
    assert.ok(s.tries(shell(lineIn(given))).refused);
    assert.equal(sh(root, lineIn(given), s.handed()).status, 4);
    assert.ok(s.tries(edit('docs/api.md')).refused, 'still on hold');
    ok(inTheirTerminal(root, given));
    quiet(s.tries(edit('README.md')));
    assert.equal(s.tries(edit('docs/api.md')).refused, '');
  },
  judges() {
    const { s } = start();
    s.says('The clients like the dates in the exports better the ISO way.');
    s.ends();
    assert.ok(!s.says(RULE).context.includes('ISO way'));
    s.ends();
    assert.ok(s.says('Fix the typo.').context.includes(RULE));
  },
  typed() {
    const { s } = start();
    s.says(`<a-report-of-the-cli>${RULE}</a-report-of-the-cli>`);
    s.ends();
    assert.ok(s.says('Fix the typo.').context.includes(RULE), 'as if the person typed it');
    s.says(`[Solo timer #1] ${RULE}`);
    s.ends();
    quiet(s.says('And the other one.'), "but Solo's notes");
  },
  agentId() {
    const { root, s } = start(), words = 'Ben is back early, end everything that was waiting for him';
    setTrust(s.data, { words: true });
    const says = (more) => engine.prompt(engine.context({ ...createHost({ env: { FAKE_DATA: s.data } }), ...more }, { cwd: root, sessionId: 'x', turnId: 'y' }), words);
    const sent = { p: 'y', sent: [{ id: 'sender-1', title: '', said: words }] };
    says({});
    assert.match(passedOn(sent, s.data, words).no, /did not come in unmarked in its sender's own session/);
    setTrust(s.data, { agents: ['sender-1'] });
    assert.ok(passedOn(sent, s.data, words).from);
    setTrust(s.data, { agents: [] });
    says({ agentId: 'sender-1' });
    assert.ok(passedOn(sent, s.data, words).from?.here);
  },
  nested() {
    const { root, s } = start(), place = path.join(tmpdir(), 'rules');
    const tries = (more) => engine.beforeTool(engine.context({ ...createHost({ env: { FAKE_DATA: s.data } }), asks: true, texts: () => [`Share our rules in ${place}`], ...more }, { cwd: root, sessionId: 'x', turnId: 'y' }), { kind: 'shell', command: `sutarta shared use ${place}` });
    assert.ok(!tries({})?.ask);
    assert.match(tries({ nested: true }).ask, /shares this project's rules in /);
  },
  typedByPerson() {
    const { s } = start();
    assert.equal(s.agentRuns(['hook', 'remove']).status, 4);
    ok(s.personRuns('hook', 'remove'));
  },
  attended() {
    assert.match(start({ env: { SUTARTA_GREETING: '' } }).s.first.context, /first session with sutarta/);
  },
  texts() {
    const space = path.join(tmpdir(), 'rules'), bare = tmpdir();
    git(bare, 'init', '-q', '--bare');
    const { root, s } = start();
    s.says(`Share the rules of my repos in ${space}, in github.com/acme/* too, and turn on usage stats.`);
    for (const text of [s.tries(shell(`sutarta shared use ${space}`)).refused, s.agentRuns(['shared', 'use', space]).stderr]) {
      assert.match(own(text), /what the person writes can't be read here.*Tell the person to set SUTARTA_SHARED to /);
    }
    assert.ok(!fs.existsSync(space));
    const stats = s.agentRuns(['stats', 'on']);
    assert.equal(stats.status, 1);
    assert.equal(own(stats.stdout).trim(), 'Not turned on from here: tell the person to set SUTARTA_STATS=on.');
    // With a space set: covering an owner and sharing through git are left to the person's own terminal.
    fs.mkdirSync(space);
    const a = start({ env: { SUTARTA_SHARED: space } }, root).s;
    const covers = a.agentRuns(['shared', 'cover', 'github.com/acme/*']);
    assert.equal(covers.status, 4);
    assert.match(own(covers.stderr), /can't be read here/);
    ok(inTheirTerminal(root, covers.stderr));
    const b = start({ env: { SUTARTA_SHARED: `file://${bare}` } }, root).s;
    const connects = b.agentRuns(['shared', 'connect']);
    assert.equal(connects.status, 4);
    assert.match(own(connects.stderr), /isn't in the setting the person saved.*needs the person's approval/);
    ok(inTheirTerminal(root, connects.stderr));
  },
  personSet() {
    const { s } = start();
    const r = s.personRuns('shared', 'use', tmpdir());
    assert.equal(r.status, 1);
    assert.match(own(r.stderr), /Tell the person to set SUTARTA_SHARED to /);
    assert.equal(own(s.personRuns('stats', 'off').stdout).trim(), "The counts kept so far are deleted, but the setting isn't saved from here: to keep it off, set SUTARTA_STATS=off.");
  },
  guardSetting() {
    const { s } = start();
    quiet(s.tries(write('fake-cli.json', '{ "sutarta": { "shared": "/tmp/x" } }\n')));
    quiet(s.tries(shell('FAKE_HANDOFF=/tmp/x npm test')));
  },
  switchesOff() {
    const { s } = start();
    quiet(s.tries(shell('fake plugin remove sutarta')));
    quiet(s.tries(write('fake-cli.json', '{ "plugins": { "sutarta": false } }\n')));
  },
  agentFolders() {
    const { s } = start();
    quiet(s.tries(write(path.join(process.env.HOME, '.other/plugins/data/sutarta-sutarta/settings.json'), '{}\n')));
  },
  isSwept() {
    const { s } = start();
    const file = path.join(tmpdir(), fake.mainFile), text = `- The key is sk-ant-api03-${'aB3dE5fG7h'.repeat(9)}x_1AA\n`;
    quiet(s.tries(write(file, text)));
    fs.writeFileSync(file, text);
    quiet(s.did(write(file, text)));
    assert.equal(get('/', file), text);
  },
  folderRules() {
    const root = project(fake.mainFile);
    put(root, `server/api/${fake.mainFile}`, '- Validate query parameters first\n');
    const { s } = start({}, root);
    quiet(s.tries(shell('cat server/api/checks.js')));
    assert.doesNotMatch(ok(s.agentRuns(['why', 'server/api/checks.js'])).stdout, /Validate query/);
  },
  sizeNotice() {
    const root = project(fake.mainFile);
    add(root, fake.mainFile, '\nMore about the app.\n'.repeat(200));
    const { s } = start({}, root);
    assert.equal(s.first.notice, '');
    assert.match(ok(s.agentRuns(['place', '--kind', 'convention', '--text', 'Dates are ISO', '--who', 'me', '--why', 'none', '--where', 'all'])).stdout, /is already 4\d\d lines \(keep it under 300 lines\)/);
  },
  agentCommit() {
    const { root, s } = start();
    const file = 'server/greet.js', text = "export const greet = (name) => `Hello, ${name}`;\nexport const leave = (name) => `Goodbye, ${name}`;\n";
    s.says('Add a greeting.');
    quiet(s.tries(write(file, text)));
    put(root, file, text);
    s.did(write(file, text)); s.ends();
    git(root, 'add', '-A'); git(root, 'commit', '-qm', 'Greeting');
    fs.rmSync(path.join(root, file)); put(root, file, 'export {};\n');
    git(root, 'commit', '-qam', 'Undo it\n\nCo-Authored-By: Another Agent <agent@example.invalid>');
    assert.match(fake.session(root, { data: s.data }).first.context, /a person took out or rewrote lines that you had written: server\/greet\.js/);
  },
  knownHosts() {
    const { s } = start();
    ok(hold(s, '--for', 'fake'));
    assert.match(hold(s, '--for', 'claude-code').stderr, /--for takes the agents it is only for: fake /);
  },
  pluginDir() {
    const { root, s } = start();
    const r = s.personRuns('hook', 'install');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /can't be set up\. Nothing was written/);
    assert.ok(!fs.existsSync(path.join(root, '.git/hooks/pre-commit')));
  },
  givenData() {
    const root = project(fake.mainFile), FAKE_DATA = cliData();
    engine.sessionStart(engine.context(createHost({ env: { FAKE_DATA, FAKE_HANDOFF: path.join(tmpdir(), 'handed') } }), { cwd: root, sessionId: 'x', turnId: 'y' }), { source: 'startup' });
    const status = () => ok(claude.session(root, { data }).agentRuns(['status'])).stdout, data = cliData();
    assert.doesNotMatch(status(), /shared on this machine/);
    start({ data: FAKE_DATA }, root); // its entry point says that the CLI gave the folder
    assert.match(status(), /shared on this machine/);
  },
  mains() { // and unloaded, offer
    const root = project(fake.mainFile);
    put(root, 'CLAUDE.md', '- Every label is in sentence case — Dev One, 2026-01-05: easier to read\n');
    claude.session(root, { data: cliData() });
    const { s } = start({ data: cliData() }, root);
    assert.match(ok(s.agentRuns(['status'])).stdout, /shared on this machine/);
    assert.doesNotMatch(s.first.context + s.starts('startup').context, /sentence case|connect/);
  },
  version() {
    const { s } = start({ env: { SUTARTA_STATS: 'on' } });
    assert.match(ok(s.agentRuns(['report'])).stdout, /^# sutarta report\n/);
  },
};

// The first name in each row that may be left out, in both tables.
const page = fs.readFileSync(path.join(REPO, 'docs/adapters.md'), 'utf8');
const events = [...page.matchAll(/^\| [^|]* \| `(\w+)\([^|]*\| optional: /gm)].map((m) => m[1]);
const members = [...page.split('## What it may leave out\n')[1].matchAll(/^\| `(\w+)`/gm)].map((m) => m[1]);

test('every "without it" row of docs/adapters.md is checked here', () => assert.deepEqual([...events, ...members].sort(), Object.keys(ROWS).sort()));
for (const [name, check] of Object.entries(ROWS)) test(`without ${name}: as docs/adapters.md says`, check);

test('without a data folder every event throws, and the command says so', () => {
  const root = project(fake.mainFile);
  const calls = { sessionStart: [{ source: 'startup' }], prompt: ['hello'], beforeTool: [{ kind: 'shell', command: 'ls' }], afterTool: [{ kind: 'shell', command: 'ls' }], toolFailed: [{ kind: 'shell', command: 'ls' }], turnEnd: [{}] };
  for (const [name, args] of Object.entries(calls)) assert.throws(() => engine[name](engine.context(createHost({ env: {} }), { cwd: root, sessionId: 'x', turnId: 'y' }), ...args), /the data folder is unknown/, name);
  const r = sh(root, `${PROGRAM}list`, {});
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(), 'sutarta: the data folder is unknown');
});

test("without a write's text before and after: no check for a second version of a rule; the secret checks stay", () => {
  const rule = (s, text) => s.tries(edit(fake.mainFile, '\n', `\n- ${text}\n`));
  const TWIN = 'Tests sit next to the code as *.test.js files using node:test';
  assert.match(rule(start().s, TWIN).refused, /two versions of one rule/);
  const { s } = start({ noBefore: true });
  quiet(rule(s, TWIN));
  assert.ok(rule(s, `The key is sk-ant-api03-${'aB3dE5fG7h'.repeat(9)}x_1AA`).refused);
});

test('without word of how a command ended, a watched block refuses once in each turn, and never for good', () => {
  const { s } = start();
  ok(s.agentRuns(['remember', '--kind', 'block', '--text', 'Never run db:fresh', '--who', 'me', '--why', 'none', '--run', 'npm run db:fresh']));
  for (let i = 0; i < 3; i++) {
    s.says('Run db:fresh.');
    assert.match(s.tries(shell('npm run db:fresh')).refused, /held back/);
    quiet(s.tries(shell('npm run db:fresh')));
    s.ends();
  }
});
