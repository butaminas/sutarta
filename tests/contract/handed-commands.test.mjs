// Every sutarta command that is handed to the person for their own terminal, taken from the text as printed and run
// there: no variable of a session, no sutarta on the PATH, their own shell. Where the text comes from: leftToThem,
// inTerminal and nameIt (core/approval.js), and a host's words setStats, statsOn and setByHand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN, REPO, inTerminal, tmpdir } from '../helpers.mjs';
import { contract as onAll, drivers, withAsking, commandOf, shell, ok, idIn, git, put } from './drivers.mjs';
import { HOSTS, KNOWN_HOSTS } from '../../adapters/index.js';
import { PLACES, SENSITIVE } from '../../core/approval.js';
import { parseArgs } from '../../core/args.js';

// The stand-in CLI isn't one the command itself knows, so nothing it prints can run.
const contract = (title, fn) => onAll(title, fn, { on: withAsking.filter((d) => !/^fake/.test(d.name)) });

const bin = tmpdir();
fs.symlinkSync(process.execPath, path.join(bin, 'node'));
const SHELLS = ['/bin/sh', '/bin/bash', '/bin/zsh'].filter((f) => fs.existsSync(f));
/** What the person's own terminal has. */
const theirEnv = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:SUTARTA|CLAUDE|CODEX|PLUGIN|PI)(?:_|CODE|$)/.test(k))), PATH: `${bin}:/usr/bin:/bin`, ...inTerminal() });
const theirs = (line, cwd, sh = SHELLS.at(-1), more = {}) => spawnSync(sh, ['-c', line], { cwd, encoding: 'utf8', input: 'yes\n', env: { ...theirEnv(), ...more } });

/** The one command for their terminal in a text, whole. */
function given(text) {
  const all = [...text.matchAll(/SUTARTA_HOST=.* sh .*$/gm)].map((m) => m[0]);
  assert.equal(all.length, 1, `one whole command for their own terminal:\n${text}`);
  return all[0];
}

const save = (s, kind, ...more) => idIn(ok(s.sutarta('remember', '--kind', kind, '--text', `Leave this ${kind} alone`, '--who', 'Ana', '--why', 'none', ...more)));
const hold = (s, ...more) => save(s, 'hold', '--until', 'Ana says so', '--paths', 'docs/**', ...more);
const listed = (s) => ok(s.agentRuns(['list'])).stdout;
const repo = (host, name = 'web') => { const root = host.project(); git(root, 'remote', 'add', 'origin', `https://example.invalid/acme/${name}.git`); return root; };
const lists = (names) => JSON.stringify({ version: 1, name: 'team', repos: Object.fromEntries(names.map((n) => [n, { match: [`example.invalid/acme/${n}`] }])) });
const folder = (...names) => { const d = path.join(tmpdir(), "the team's rules"); put(d, 'repos.json', lists(names)); return d; };
/** A shared git repo that lists these projects. */
function space(...names) {
  const src = tmpdir(), bare = path.join(tmpdir(), 'rules.git');
  put(src, 'repos.json', lists(names));
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start'); git(src, 'clone', '-q', '--bare', src, bare);
  return { url: `file://${bare}`, has: () => git(src, '--git-dir', bare, 'show', 'main:repos.json') };
}
/** As the person's setting writes a folder with a space in its name. */
const named = (dir) => `"${dir}"`;
const start = (host, { root = host.project(), ...opts } = {}) => { const s = host.session(root, opts); s.says('Leave docs alone until Ana says so.'); return s; };
const within = (host, dir, root = repo(host)) => start(host, { root, env: { SUTARTA_SHARED: dir } });

// Each: the session, the command as the agent runs it, and what shows that the person's own run of it worked.
const HANDED = {
  'end a hold': (host) => { const s = start(host), id = hold(s); return { s, args: ['end', id, '--why', "it's done; (really) > that"], did: () => assert.ok(!listed(s).includes(id)) }; },
  'end a block': (host) => { const s = start(host), id = save(s, 'block', '--run', 'npm run db:fresh', '--start', 'strict'); return { s, args: ['end', id, '--why', 'done'], did: () => assert.equal(s.tries(shell('npm run db:fresh')).refused, '') }; },
  'end a rule in a shared folder': (host) => { const s = within(host, named(folder('web', 'api'))), id = hold(s); return { s, args: ['end', id, '--why', 'done'], did: () => assert.ok(!listed(s).includes(id)) }; },
  'move a rule out of a shared space': (host) => { const dir = folder('web', 'api'), s = within(host, named(dir)), id = hold(s); return { s, args: ['move', id, '--to', 'me'], did: () => assert.ok(!/status: active/.test(fs.existsSync(path.join(dir, `memories/${id}.md`)) ? fs.readFileSync(path.join(dir, `memories/${id}.md`), 'utf8') : '')) }; },
  'a rule that takes the place of another': (host) => {
    const s = start(host), old = hold(s);
    return { s, args: ['remember', '--kind', 'hold', '--text', 'Leave the API docs alone', '--who', 'Ana', '--why', 'none', '--until', 'Ana says so', '--paths', 'docs/api.md', '--replaces', old], did: () => { assert.ok(!listed(s).includes(old)); assert.match(listed(s), /Leave the API docs alone/); } };
  },
  'drop a rule agreed for this repo': (host) => {
    const dir = folder('web', 'api'), other = within(host, named(dir), repo(host, 'api'));
    ok(other.agentRuns(['place', '--kind', 'convention', '--text', 'Dates are ISO', '--who', 'me', '--why', 'none', '--repos', 'web']));
    const id = path.basename(fs.readdirSync(path.join(dir, 'memories')).find((f) => f.endsWith('.md')), '.md');
    return { s: within(host, named(dir)), args: ['place', '--from', id, '--decline', 'not here'], did: (r) => assert.match(r.stdout, /Declined here/) };
  },
  'remove a shared folder': (host) => { const dir = folder('web'), s = within(host, named(dir)); return { s, args: ['shared', 'remove', 'team'], did: () => assert.ok(!fs.existsSync(path.join(dir, 'repos.json'))) }; },
  'remove the copy of a shared git repo': (host) => { const { url, has } = space('web'), s = within(host, url); return { s, args: ['shared', 'remove', 'team'], did: (r) => { assert.match(r.stdout, /Removed this machine's copy of team/); assert.match(has(), /acme\/web/); } }; },
  'install the commit check': (host) => { const s = start(host); return { s, args: ['hook', 'install'], did: () => assert.ok(fs.existsSync(path.join(s.root, '.git/hooks/pre-commit'))) }; },
  'remove the commit check': (host) => { const s = start(host); ok(s.personRuns('hook', 'install')); return { s, args: ['hook', 'remove'], did: () => assert.ok(!fs.existsSync(path.join(s.root, '.git/hooks/pre-commit'))) }; },
  'stats off': (host) => { const s = start(host); return { s, args: ['stats', 'off'], did: (r) => assert.match(r.stdout, /counts kept so far are deleted/) }; },
  'let my word in a message be enough': (host) => { const s = start(host); return { s, args: ['trust', 'on'], did: () => assert.match(ok(s.agentRuns(['trust'])).stdout, /is enough" is on/) }; },
  'name an agent that may pass it on': (host) => { const s = start(host); return { s, args: ['trust', 'agent-0123'], did: () => assert.match(ok(s.agentRuns(['trust'])).stdout, /word on: agent-0123\./) }; },
  'use a shared folder': (host) => { const s = start(host, { root: repo(host) }), dir = path.join(tmpdir(), "the team's rules"); return { s, args: ['shared', 'use', dir], did: () => assert.match(fs.readFileSync(path.join(dir, 'repos.json'), 'utf8'), /acme\/web/) }; },
  'use a shared git repo': (host) => { const { url, has } = space('api'), s = start(host, { root: repo(host) }); return { s, args: ['shared', 'use', url], did: () => assert.match(has(), /acme\/web/) }; },
  'connect to a shared git repo': (host) => { const { url, has } = space('api'), s = within(host, url); return { s, args: ['shared', 'connect'], did: () => assert.match(has(), /acme\/web/) }; },
  'cover the repos of an owner': (host) => { const { url, has } = space('web'), s = within(host, url); return { s, args: ['shared', 'cover', 'example.invalid/acme/*'], did: () => assert.match(has(), /acme\/\*/) }; },
  'accept a shared git repo': (host) => { const { url } = space('web'), s = within(host, url); return { s, args: ['shared', 'accept', 'team'], did: (r) => assert.match(r.stdout, /This machine now keeps memories/) }; },
};

for (const [name, make] of Object.entries(HANDED)) {
  contract(`handed to the person, it works in their own terminal: ${name}`, (host) => {
    const asks = host.can.includes('ask');
    // The hook's text, where nobody can be asked; and the command's own, for a call the hook could not see.
    for (const by of asks ? ['command'] : ['hook', 'command']) {
      const { s, args, did } = make(host);
      const text = by === 'hook' ? s.tries(shell(commandOf(args))).refused : s.agentRuns(args).stderr;
      if (asks && args[1] === 'remove' && args[0] === 'shared') { assert.match(text, /they can run it themselves, after ! in this session/); continue; }
      const line = given(text);
      assert.match(text, /in their own terminal, in this folder:\n/);
      did(ok(theirs(line, s.root)));
    }
  });
}

contract('every kind of command that waits for the person is among those tried here', (host) => {
  const tried = Object.values(HANDED).map((make) => parseArgs(make(host).args));
  for (const x of SENSITIVE) assert.ok(tried.some((a) => x.is(a)), x.does);
  for (const sub of PLACES) assert.ok(tried.some(({ pos }) => pos[0] === 'shared' && pos[1] === sub), `shared ${sub}`);
});

contract('the command reads the same in each shell the person may have', (host) => {
  for (const sh of SHELLS) {
    const s = start(host), id = hold(s), why = 'it\'s "over": $HOME `x` \\n *.js ~ {1,2} !! #1';
    const r = ok(theirs(given(s.agentRuns(['end', id, '--why', why]).stderr), s.root, sh));
    assert.ok(r.stdout.includes(why), `${sh}: ${r.stdout}`);
  }
});

contract('where nobody can be asked: the command in the session start and the list, with an id and a reason in it', (host) => {
  if (host.can.includes('ask')) return;
  for (const from of [(s) => host.session(s.root, { data: s.data }).first.context, listed]) {
    const s = start(host), id = hold(s), line = given(from(s));
    assert.match(line, / <id> --why '<what ended it>'$/);
    ok(theirs(line.replace('<id>', id).replace('<what ended it>', 'the review is over'), s.root));
    assert.ok(!listed(s).includes(id));
  }
});

contract('where nobody can be asked: the way to lift a block, when the agent wrote the end in a longer line', (host) => {
  if (host.can.includes('ask')) return;
  const s = start(host), id = save(s, 'block', '--run', 'npm run db:fresh', '--start', 'strict');
  ok(theirs(given(s.tries(shell(`cd . && sutarta end ${id} --why "$WHY"`)).refused), s.root));
  assert.equal(s.tries(shell('npm run db:fresh')).refused, '');
});

contract('where nobody can be asked: a line that goes to another folder first gets the command for that folder', (host) => {
  if (host.can.includes('ask')) return;
  const s = start(host), other = host.project();
  const text = s.tries(shell(`cd '${other}' && sutarta hook install`)).refused;
  assert.match(text, /in the folder that line would have run it in:/);
  assert.ok(!text.includes(path.basename(s.root)), 'it names no other folder');
  ok(theirs(given(text), other));
  assert.ok(fs.existsSync(path.join(other, '.git/hooks/pre-commit')));
});

contract("a teammate's command for the commit check, with the plugin folder and nothing else", (host) => {
  const s = start(host), said = ok(s.personRuns('hook', 'install')).stdout, line = /^ {2}(sh <plugin folder>.*)$/m.exec(said)?.[1], theirRepo = host.project();
  assert.ok(line, said);
  ok(theirs(line.replace('<plugin folder>', `'${PLUGIN}'`), theirRepo));
  assert.ok(fs.existsSync(path.join(theirRepo, '.git/hooks/pre-commit')));
});

contract('usage stats: where the person turns them on in their own terminal, each text gives the whole command', (host) => {
  if (host.can.includes('ask')) return;
  for (const args of [['stats'], ['report'], ['stats', 'on']]) {
    const s = start(host), r = s.agentRuns(args), line = given(r.stdout + r.stderr);
    assert.match(ok(theirs(line, s.root)).stdout, /Usage stats are on/, args.join(' '));
    assert.doesNotMatch(ok(s.agentRuns(['stats'])).stdout, /Usage stats are off/);
  }
});

contract('a shared space that could not be saved: the command to try again is whole, and names one place', (host) => {
  if (host.can.includes('ask')) return;
  const s = start(host, { root: repo(host) }), one = path.join(tmpdir(), 'one'), two = path.join(tmpdir(), 'two rules'), settings = path.join(s.data, 'settings.json');
  ok(s.personRuns('shared', 'use', one));
  const was = fs.readFileSync(settings);
  fs.rmSync(settings); fs.mkdirSync(settings); // can't be read or written, also by root
  const r = s.personRuns('shared', 'use', two);
  assert.notEqual(r.status, 0, r.stdout);
  const line = given(r.stderr);
  fs.rmdirSync(settings); fs.writeFileSync(settings, was);
  assert.match(ok(theirs(line, s.root)).stdout, /^Saved: .*two rules is now also the shared space/);
});

contract("what an agent's shell takes out of its own environment makes no command the person's", (host) => {
  const dir = folder('web'), s = within(host, named(dir)), id = hold(s);
  const lines = (command) => [command, `env -u SUTARTA_SESSION ${command}`, `SUTARTA_SESSION= ${command}`, `unset SUTARTA_SESSION; ${command}`];
  for (const args of [['end', id, '--why', 'x'], ['shared', 'remove', 'team'], ['stats', 'on']]) {
    for (const c of lines(commandOf(args))) {
      assert.notEqual(s.agentShell(c).status, 0, c);
      assert.ok(fs.existsSync(path.join(dir, 'repos.json')), c);
    }
  }
  assert.ok(listed(s).includes(id));
  assert.match(ok(s.agentRuns(['stats'])).stdout, /Usage stats are off/);
});

// A text that gives the person a bare `sutarta …`, which their terminal doesn't know.
const BARE = [
  /(?:own terminal|\b(?:the person|they) (?:can )?runs?|\bperson to run)\b[^.`]{0,60}?["'`: ]sutarta (?:[a-z]|\$\{)/i,
  /\bsutarta (?:[a-z]|\$\{)[^.;]{0,120}\bin (?:their|your) own terminal/i,
];
test('no text hands the person a bare sutarta for their own terminal', () => {
  for (const was of ['the person runs sutarta stats on in their own terminal', 'Tell the person to run "sutarta shared use ${where}" in their own terminal.', "run \"sutarta stats ${on ? 'on' : 'off'}\" in their own terminal", 'in their own terminal, in this folder: sutarta end x']) assert.ok(BARE.some((re) => re.test(was)), was);
  const files = ['core', 'adapters', 'scripts'].flatMap((d) => fs.readdirSync(path.join(REPO, d), { recursive: true }).map((f) => path.join(d, String(f)))).filter((f) => /\.(?:c?js|sh|md)$/.test(f));
  assert.ok(files.length > 50);
  const found = files.flatMap((f) => fs.readFileSync(path.join(REPO, f), 'utf8').split('\n').flatMap((l, i) => (!/^\s*(?:\/\/|\/?\*|#)/.test(l) && BARE.some((re) => re.test(l)) ? [`${f}:${i + 1}: ${l.trim().slice(0, 200)}`] : [])));
  assert.deepEqual(found, [], 'give the whole command (inTerminal in core/approval.js)');
});

contract('an agent that names another CLI is not the person: in one line and in a script, nothing runs', (host) => {
  const dir = folder('web'), s = within(host, named(dir)), id = hold(s), place = path.join(tmpdir(), 'theirs');
  const q = (w) => `'${w.replaceAll("'", "'\\''")}'`;
  const commands = [
    ['end', id, '--why', 'x'], ['shared', 'remove', 'team'], ['shared', 'use', place], ['stats', 'on'], ['trust', 'on'],
    ['remember', '--kind', 'hold', '--text', 'Leave the API docs alone', '--who', 'Ana', '--why', 'none', '--until', 'Ana says so', '--paths', 'docs/api.md', '--replaces', id],
  ];
  // What the prompt history and the messages of a session would say, had the person typed all this.
  const at = tmpdir(), sid = 'made-up', said = path.join(at, `projects/x/${sid}.jsonl`);
  put(at, `projects/x/${sid}.jsonl`, `${JSON.stringify({ type: 'user', message: { role: 'user', content: `Share the rules in ${place}, and turn on usage stats.` } })}\n`);
  const typed = (command) => put(at, 'history.jsonl', `${JSON.stringify({ display: `!${command}`, timestamp: Date.now(), sessionId: sid })}\n`);
  for (const other of KNOWN_HOSTS.filter((n) => n !== host.name)) {
    for (const args of commands) {
      const [first, ...rest] = commandOf(args).replace('sutarta ', '').split(' ');
      const naming = `SUTARTA_SESSION= SUTARTA_HOST=${other} SUTARTA_DATA=${q(s.data)} SUTARTA_SHARED=${q(named(dir))}`, whole = `sh '${path.join(PLUGIN, 'scripts/sutarta')}' ${commandOf(args).replace('sutarta ', '')}`;
      put(s.root, 'x.sh', `${naming} ${whole}\n`);
      put(s.root, 'y.sh', `${naming} ${HOSTS[other].mark}=1 SUTARTA_TRANSCRIPT='${said}' ${whole}\n`);
      typed(commandOf(args));
      for (const line of [`S=${first}; ${naming} sutarta $S ${rest.join(' ')}`, 'sh x.sh', 'sh y.sh']) {
        const r = s.agentShell(line), what = `${other}, ${line}, ${args.slice(0, 2).join(' ')}: ${r.stdout}${r.stderr}`;
        assert.notEqual(r.status, 0, what);
        assert.match(r.stdout + r.stderr, /needs the person's approval|the person's choice|Not turned on from here|Only the person can do that/, what);
        assert.ok(fs.existsSync(path.join(dir, 'repos.json')) && !fs.existsSync(place), what);
      }
    }
  }
  assert.ok(listed(s).includes(id));
  assert.doesNotMatch(listed(s), /API docs/);
  assert.match(s.personRuns('stats').stdout, /Usage stats are off/);
  // The same script is fine: the person's own run of it works.
  put(s.root, 'x.sh', `SUTARTA_HOST=${host.name} SUTARTA_DATA=${q(s.data)} SUTARTA_SHARED=${q(named(dir))} sh ${q(path.join(PLUGIN, 'scripts/sutarta'))} end ${id} --why x\n`);
  ok(theirs('sh x.sh', s.root));
});

contract('in a terminal opened from inside an agent the command is refused, and says to open one of its own', (host) => {
  const s = start(host), id = hold(s), line = given(s.agentRuns(['end', id, '--why', 'done']).stderr);
  for (const { mark } of Object.values(HOSTS)) {
    const r = theirs(line, s.root, undefined, { [mark]: '1' });
    assert.equal(r.status, 4, mark);
    assert.match(r.stderr, /Open a terminal of its own/);
    assert.doesNotMatch(r.stderr, new RegExp(mark), 'it names no variable to take out');
  }
  assert.doesNotMatch(s.agentRuns(['end', id, '--why', 'done']).stderr, /Open a terminal of its own/);
  ok(theirs(line, s.root));
});

contract('a reason that is empty or starts with =, and a line that went to another folder first', (host) => {
  const s = start(host);
  for (const why of [['--why', ''], ['--why='], ['--why']]) {
    const id = hold(s), r = s.agentRuns(['end', id, ...why]);
    ok(theirs(given(r.stderr), s.root));
    assert.ok(!listed(s).includes(id));
  }
  for (const sh of SHELLS) assert.ok(ok(theirs(given(s.agentRuns(['end', hold(s), '--why', '=ls']).stderr), s.root, sh)).stdout.includes('=ls'), sh);
  const id = hold(s), text = s.agentShell(`cd docs && sutarta end ${id} --why done`).stderr;
  assert.ok(text.includes(`in their own terminal, in the folder ${fs.realpathSync(path.join(s.root, 'docs'))}:\n`), text);
  ok(theirs(given(text), path.join(s.root, 'docs')));
});

// Claude Code started from inside a Codex or pi agent has that agent's mark all its life.
const typedLast = (s, command) => {
  const file = s.transcript;
  put(path.dirname(file), '../../history.jsonl', `${JSON.stringify({ display: `!${command}`, timestamp: Date.now(), sessionId: path.basename(file, '.jsonl') })}\n`);
  return { SUTARTA_TRANSCRIPT: file };
};

contract('a session started from inside another agent: the prompt works, and what is refused says so and hands over nothing that fails', (host) => {
  if (!host.can.includes('ask')) return;
  for (const { mark } of KNOWN_HOSTS.filter((n) => n !== host.name).map((n) => HOSTS[n])) {
    const dir = folder('web'), place = path.join(tmpdir(), 'ours'), env = { [mark]: 'born-with', SUTARTA_SHARED: named(dir) };
    const s = host.session(repo(host), { env, writes: true });
    s.says(`Share the rules in ${place}, end the hold on docs, and turn on usage stats.`);
    const id = hold(s);
    for (const args of [['end', id, '--why', 'x'], ['shared', 'remove', 'team'], ['shared', 'use', place], ['stats', 'off'], ['hook', 'install']]) {
      // Typed after !: not theirs here. The control is the same session without the foreign mark.
      const { SUTARTA_TRANSCRIPT } = typedLast(s, commandOf(args)), typed = `SUTARTA_TRANSCRIPT='${SUTARTA_TRANSCRIPT}' ${commandOf(args)}`;
      const r = s.agentShell(typed), what = `${mark} ${commandOf(args)}: ${r.stdout}${r.stderr}`;
      assert.equal(r.status, 4, what);
      assert.match(r.stderr, /Ask the agent to do it, and you get a prompt/, what);
      assert.doesNotMatch(r.stderr, /can't be asked here/, what);
      if (args[1] === 'remove') assert.doesNotMatch(r.stderr, /own terminal|SUTARTA_HOST=/, 'a terminal refuses this one');
      else given(r.stderr);
      // The agent runs it: the prompt comes, and a yes is enough.
      const { asks } = s.tries(shell(commandOf(args)));
      assert.ok(asks, what);
      if (args[1] === 'remove') assert.match(asks, /after ! in a session that wasn't started from inside another agent/);
    }
    for (const args of [['end', id, '--why', 'x'], ['shared', 'use', place]]) { s.tries(shell(commandOf(args))); assert.notEqual(s.agentShell(s.approval()).status, 4, commandOf(args)); }
    assert.ok(!listed(s).includes(id));
    s.tries(shell('sutarta shared remove team'));
    ok(s.agentShell(s.approval()));
    assert.ok(!fs.existsSync(path.join(dir, 'repos.json')));
    const stats = s.agentRuns(['stats', 'on']);
    assert.match(stats.stdout, /tell the person to open \/config/);
    assert.doesNotMatch(stats.stdout + stats.stderr, /can't be asked here/);
  }
});

contract("a session's own ! counts without another agent's mark, and not once there is one", (host) => {
  if (!host.can.includes('ask')) return;
  const s = start(host), id = hold(s), args = ['end', id, '--why', 'x'];
  const run = (more = '') => { const { SUTARTA_TRANSCRIPT } = typedLast(s, commandOf(args)); return s.agentShell(`S=sutarta; SUTARTA_TRANSCRIPT='${SUTARTA_TRANSCRIPT}' ${more} $S ${commandOf(args).replace('sutarta ', '')}`); };
  for (const { mark } of KNOWN_HOSTS.filter((n) => n !== host.name).map((n) => HOSTS[n])) assert.equal(run(`${mark}=1`).status, 4, mark);
  ok(run());
});

contract("an agent that takes over another CLI's live session, also one it started itself, is not the person and gets no !", (host) => {
  if (host.can.includes('ask')) return;
  const claude = drivers.find((d) => d.name === 'claude-code'), { mark } = HOSTS[host.name];
  const s = start(host), id = hold(s);
  for (const env of [{}, { [mark]: 'call_1' }]) { // on its own, and born inside this agent
    const live = claude.session(s.root, { data: s.data, env, writes: true });
    live.says('End the hold on docs, and turn on usage stats.');
    for (const args of [['end', id, '--why', 'x'], ['stats', 'on'], ['shared', 'use', path.join(tmpdir(), 'theirs')]]) {
      const { SUTARTA_TRANSCRIPT } = typedLast(live, commandOf(args));
      const taken = { ...live.handed(), SUTARTA_TRANSCRIPT, SUTARTA_HOST: 'claude-code', CLAUDECODE: '1' };
      assert.ok(taken.SUTARTA_SESSION && taken.SUTARTA_DATA === s.data);
      put(s.root, 'z.sh', `export ${Object.entries(taken).map(([k, v]) => `${k}='${v}'`).join(' ')}\nsh '${path.join(PLUGIN, 'scripts/sutarta')}' ${commandOf(args).replace('sutarta ', '')}\n`);
      const r = s.agentShell('sh z.sh');
      assert.notEqual(r.status, 0, `${commandOf(args)}: ${r.stdout}${r.stderr}`);
      assert.match(r.stdout + r.stderr, /needs the person's approval|Not turned on from here/);
    }
  }
  assert.ok(listed(s).includes(id));
  assert.match(s.personRuns('stats').stdout, /Usage stats are off/);
});
