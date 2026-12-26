// The commands that take a protection away wait for the person. A host that can ask puts the question, and
// what runs then is good for that one run; a host that can't refuses, and says how the person does it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { contract as onAll, withAsking, commandOf, shell, quiet, ok, idIn, put, get, kept } from './drivers.mjs';

const contract = (title, fn) => onAll(title, fn, { on: withAsking });
const remember = (s, kind, text, ...more) => s.sutarta('remember', '--kind', kind, '--text', text, '--who', 'Ana', '--why', 'none', ...more);
const hold = (s, glob = 'docs/**', text = 'Leave docs alone') => idIn(ok(remember(s, 'hold', text, '--until', 'Ana says so', '--paths', glob)));
const block = (s) => idIn(ok(remember(s, 'block', 'Never run npm run db:fresh', '--run', 'npm run db:fresh', '--start', 'strict')));
const end = (id, why = 'done with it') => ['end', id, '--why', why];
const inForce = (s, id) => ok(s.agentRuns(['list'])).stdout.includes(id);
// What the person reads about a call, whichever way the host tells: the question, or the refusal.
const told = (host, s, args) => {
  const said = s.tries(shell(typeof args === 'string' ? args : commandOf(args)));
  assert.equal(!!said.asks, host.can.includes('ask'), `asked: ${JSON.stringify(said)}`);
  assert.equal(!!said.refused, !host.can.includes('ask'));
  assert.equal(s.approval() === null, !said.asks);
  return said.asks || said.refused;
};
// The command a refusal says to run: a line of it. On its own, or, where nobody can be asked, by the
// person in their own terminal; that line starts with the settings it needs.
const aloneIn = (text) => text.split('\n').find((l) => /^sutarta /.test(l) && !/^sutarta [a-z ]+: /.test(l))
  || text.split('\n').find((l) => l.startsWith('SUTARTA_HOST='))?.replace(/^SUTARTA_HOST=.*\/scripts\/sutarta /, 'sutarta ');
const THEIRS = "can't be asked here\\. .*they can run it themselves, in their own terminal, in this folder:";

contract('ending a rule waits for the person, who sees which rule; their yes is for one run of that command', (host) => {
  const s = host.session(host.project());
  s.says('Ana is done with the docs, end that hold.');
  const id = hold(s);
  assert.match(told(host, s, end(id)), new RegExp(`ends a rule: hold "Leave docs alone", until [^"]* \\(Ana, today.*${host.can.includes('ask') ? 'runs only if a person approves it here, or runs it in their own terminal' : THEIRS}`));
  const yes = s.approval();
  const refused = (r, why) => { assert.equal(r.status, 4, why); assert.match(r.stderr, /needs the person's approval, and nothing was done/, why); };
  refused(s.agentRuns(end(id)), 'no yes');
  if (yes) {
    refused(s.agentShell(yes.replace('done with it', 'x')), 'their yes to another command');
    refused(s.agentShell(yes.replace(/[0-9a-f]{32}/, 'a'.repeat(32))), 'made up');
    refused(s.agentShell(`cd docs && ${yes}`), 'in another folder');
    assert.ok(inForce(s, id));
    ok(s.agentShell(yes));
    refused(s.agentShell(yes), 'a second run');
  } else ok(s.personRuns(...end(id)));
  assert.ok(!inForce(s, id));
});

contract('two asked about at once: each yes is for its own command; one not used by the next message was a no', (host) => {
  const s = host.session(host.project());
  s.says('End them.');
  const ids = [hold(s), hold(s, 'ui/**', 'Leave the ui alone'), hold(s, 'server/**', 'Leave the server alone')];
  const yes = ids.map((id) => { told(host, s, end(id)); return s.approval(); });
  if (host.can.includes('ask')) {
    const [a, b] = yes.map((y) => /[0-9a-f]{32}/.exec(y)[0]);
    assert.equal(s.agentShell(yes[0].replace(a, b)).status, 4, 'the yes to the other one');
    ok(s.agentShell(yes[1])); ok(s.agentShell(yes[0]));
    s.says('No, leave the server one.');
    assert.equal(s.agentShell(yes[2]).status, 4, 'declined');
  }
  assert.ok(inForce(s, ids[2]));
});

contract('every other command that takes something away waits too, says what it does, and does nothing without a yes', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('Hello.');
  const others = [
    [['hook', 'install'], `installs a git hook that checks each commit, in ${fs.realpathSync(root)}`], [['hook', 'remove'], `removes the git hook that checks each commit, in ${fs.realpathSync(root)}`],
    [['stats', 'off'], 'deletes the counts kept so far'], [['shared', 'remove', 'x'], 'removes a shared space'],
    [['move', '20261201-aaaaaaaa', '--to', 'me'], 'takes a rule out of the shared space'], [['place', '--from', '20261201-aaaaaaaa', '--decline', 'no'], 'drops a rule agreed for this repo'],
  ];
  for (const [args, says] of others) {
    const text = told(host, s, args);
    assert.ok(text.includes(says), args.join(' '));
    assert.match(text, host.can.includes('ask') ? /It runs only if a person approves it here, or runs it / : new RegExp(THEIRS), args.join(' '));
    if (args[1] === 'remove' && args[0] === 'shared') assert.equal(/after ! in this session/.test(text), host.name === 'claude-code', 'only where a session has that');
    const r = s.agentRuns(args);
    assert.equal(r.status, 4, args.join(' '));
    assert.match(r.stderr, /needs the person's approval/);
  }
  assert.ok(!fs.existsSync(path.join(root, '.git/hooks/pre-commit')));
});

contract('a place for sharing that the person did not name is put to them, with who reads it', (host) => {
  const s = host.session(host.project()), space = path.join(tmpdir(), 'rules');
  s.says('Tegul visos mano repozitorijos dalinasi taisyklėmis.');
  const use = ['shared', 'use', space];
  assert.match(told(host, s, use), /shares this project's rules in \S+rules, .*\(a folder: every agent and person who can open it reads them\)/);
  const yes = s.approval();
  assert.equal(s.agentRuns(use).status, 4);
  assert.ok(!fs.existsSync(space), 'nothing without their yes');
  if (yes) assert.notEqual(s.agentShell(yes).status, 4, 'with it, past the question');
});

contract('saving and reading need nobody', (host) => {
  const s = host.session(host.project());
  s.says('Leave docs alone until Ana says so.');
  for (const args of [['remember', '--kind', 'hold', '--text', 'Leave docs alone', '--who', 'Ana', '--why', 'none', '--until', 'Ana says so', '--paths', 'docs/**'], ['list'], ['status'], ['stats'], ['hook', 'status'], ['why', 'docs/a.md'],
    ['place', '--kind', 'convention', '--text', 'Dates are ISO', '--who', 'me', '--why', 'none', '--where', 'all']]) {
    const { allowed, ...rest } = s.tries(shell(commandOf(args)));
    assert.equal(!!allowed, host.can.includes('allow'), args.join(' '));
    quiet({ ...rest, allowed: '' }, args.join(' '));
    ok(s.agentRuns(args));
  }
});

contract('in a longer line it is refused, with the command to run on its own: that one is asked about, and ends that rule', (host) => {
  const s = host.session(host.project());
  s.says('End it.');
  const id = hold(s), one = commandOf(end(id, 'x'));
  for (const c of [`cd . && ${one}`, `${one} | cat`, `${one}; echo $?`, `env -i ${one}`, `bash -c '${one}'`, `SUTARTA_TOKEN=x ${one}`, `cat <<'EOF' | sh\n${one}\nEOF`]) {
    const { refused } = s.tries(shell(c));
    assert.match(refused, host.can.includes('ask') ? /nothing in this call ran\. .*needs the person's approval, and runs on its own/ : /needs the person's approval, and they can't be asked here\. Nothing in this call ran/, c);
    assert.equal(aloneIn(refused), one, c);
    assert.equal(s.approval(), null, c);
  }
  if (host.can.includes('ask')) {
    // In its own order: what stands before it first, and it runs only if the line would get to it.
    const [, first, then, command, last, ...more] = s.tries(shell(`npm test && ${one}`)).refused.split('\n');
    assert.match(first, /^1\. What stands before it, if anything/);
    assert.match(then, /^2\. Only if the line would then go on to it \(after && that means it worked\), and in the same folder: run only this/);
    assert.equal(command, one);
    assert.match(last, /^3\. What comes after it, on the same terms\.$/);
    assert.deepEqual(more, []);
  }
  // Reasons a shell could misread come back as they were.
  for (const why of ["it's done; (really) > that", 'a\\b *.js ~ {1,2}', '']) {
    const it = end(hold(s, 'ui/**', 'Leave the ui alone'), why);
    const alone = aloneIn(s.tries(shell(`npm test; ${commandOf(it)} 2>&1 | tail -3`)).refused);
    // In a terminal an empty reason would only fail, so there the command has one.
    assert.equal(alone, commandOf(why || host.can.includes('ask') ? it : end(it[1], 'the person ended it')));
    told(host, s, alone);
    if (why && s.approval()) ok(s.agentShell(s.approval()));
  }
});

contract('what the hook could not see is refused by the command itself, and it says what to run', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('End it.');
  const id = hold(s), one = commandOf(end(id, 'x'));
  put(root, 'tidy.sh', `${one}\n`);
  assert.equal(s.tries(shell('sh tidy.sh')).refused, '');
  for (const c of ['sh tidy.sh', `x=sutarta; y=end; "$x" "$y" ${id} --why x`]) {
    const r = s.agentShell(c);
    assert.equal(r.status, 4, c);
    assert.equal(aloneIn(r.stderr), one, c);
    assert.match(r.stderr, /they can run it themselves, in their own terminal/, c);
  }
  assert.ok(inForce(s, id));
});

contract('the approved command is the one that was asked about: quotes, a backslash, a comment, $ as text', (host) => {
  const s = host.session(host.project());
  s.says('End them.');
  for (const [written, why] of [["'under $50'", 'under $50'], ['"Moved to C:\\docs"', 'Moved to C:\\docs'], ['"a \\"b\\" c"', 'a "b" c'], ['done # as agreed', 'done']]) {
    const id = hold(s);
    told(host, s, `sutarta end ${id} --why ${written}`);
    const r = s.approval() ? s.agentShell(s.approval()) : s.personRuns('end', id, '--why', why);
    assert.ok(ok(r).stdout.includes(why), r.stdout);
    assert.ok(!inForce(s, id));
  }
  // $, a backtick or a new line outside real single quotes would run something else on their yes.
  for (const c of [`sutarta hook install "it's $(touch pwned) '"`, "sutarta hook install \"it's `touch pwned` '\"", "sutarta hook install \\'$(touch pwned)\\'", "sutarta hook install # '\ntouch pwned #'"]) assert.match(s.tries(shell(c)).refused, /on its own|written out|in a call of its own/, c);
});

contract('the question names the rule that would end, not another id in the command', (host) => {
  const s = host.session(host.project());
  s.says('End one.');
  const a = hold(s, 'docs/**', 'Rule A'), b = hold(s, 'ui/**', 'Rule B');
  const text = told(host, s, ['end', '--why', a, b]);
  assert.match(text, /"Rule B"/);
  assert.doesNotMatch(text, /"Rule A"/);
});

contract('ending a block puts the block to the person, also in a turn they did not type; they can end it themselves', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = block(s);
  s.ends({ scheduled: ['Tidy up the rules.'] });
  s.says('Tidy up the rules.');
  if (host.can.includes('ask')) assert.match(told(host, s, end(id)), /ends a rule: block "Never run npm run db:fresh"/);
  else assert.match(s.tries(shell(commandOf(end(id)))).refused, /only the person can lift it/);
  ok(s.personRuns('hook', 'remove'));
  ok(s.personRuns(...end(id)));
  assert.ok(!inForce(s, id));
});

contract('a rule for that moment holds the command back first, then the person is asked', (host) => {
  const s = host.session(host.project());
  s.says('x');
  ok(remember(s, 'moment', 'Tests before the hook', '--before', 'sutarta hook install', '--run', 'npm test'));
  s.says('Install the commit hook.');
  for (let i = 0; i < 2; i++) assert.match(s.tries(shell('sutarta hook install')).refused, /rule for this moment.*Tests before the hook/);
  assert.match(told(host, s, ['hook', 'install']), /installs a git hook/);
});

contract('what comes after an approved call reads it without the approval, and keeps none of it', (host) => {
  const s = host.session(host.project());
  s.says('x');
  assert.match(ok(remember(s, 'block', 'Ask before the hook', '--run', 'sutarta hook install')).stdout, /held back once/);
  const rule = kept(s.data).find((f) => /memories\/[^/]+\.md$/.test(f.file));
  s.says('Install the hook.');
  told(host, s, ['hook', 'install']);
  const ran = s.approval() || 'sutarta hook install';
  s.failed(ran, 'Exit code 1');
  s.did(shell(ran), 'Installed');
  assert.equal(get('/', rule.file), rule.text, 'still only watched');
  const token = /[0-9a-f]{32}/.exec(ran)?.[0];
  if (token) for (const { file, text } of kept(s.data)) assert.ok(!text.includes(token), file);
});

contract('a session that kept nothing yet can still ask', (host) => {
  const s = host.session(host.project());
  s.says('Leave docs alone.');
  const id = hold(s);
  for (const { file } of kept(s.data)) if (/\/sessions\//.test(file)) fs.rmSync(file);
  told(host, s, end(id));
  if (s.approval()) ok(s.agentShell(s.approval()));
});
