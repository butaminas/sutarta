// A rule that covers nothing here: asked about once, by the agent, with what comes nearest. And the day a rule is dated.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { commandOf, contract, add, edit, git, idIn, ok, put, quiet, shell } from './drivers.mjs';
import { repos } from './kinds.mjs';

function shop(host) {
  const root = host.project();
  put(root, 'package.json', JSON.stringify({ name: 'web-shop', scripts: { test: 'node --test', reset: 'sh scripts/reset.sh', lint: 'node scripts/lint.mjs' } }));
  put(root, 'ui/footer.html', '<footer>a</footer>\n');
  put(root, 'ui/header.html', '<header>a</header>\n');
  put(root, 'scripts/reset.sh', 'echo reset\n');
  put(root, 'scripts/lint.mjs', '\n');
  put(root, '.gitignore', '.env\nout/\nnode_modules/\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'shop');
  const s = host.session(root);
  s.says('go on');
  return s;
}
const save = (s, kind, text, ...more) => s.sutarta('remember', '--kind', kind, '--text', text, '--who', 'me', '--why', 'none', ...(kind === 'hold' ? ['--until', 'the audit is over', '--ends', 'none'] : []), ...more);
const FOOTER = 'Leave the footer alone until the audit is over', RESET = 'Never run the reset script';
const asked = (r, about) => { assert.equal(r.status, 4, r.stdout + r.stderr); assert.match(r.stderr, /nothing was saved yet/); assert.match(r.stderr, about); return r.stderr; };

contract('a hold on a file that is somewhere else: nothing is saved, the file is named, and with it the hold stops', (host) => {
  const s = shop(host);
  const said = asked(save(s, 'hold', FOOTER, '--paths', 'footer*'), /no file matches --paths 'footer\*', so the rule would stop nothing\. Nearest here: for --paths [^;]*'ui\/footer\.html'/);
  assert.match(said, /same command again.*don't ask the person, and say nothing about this question/);
  assert.doesNotMatch(s.sutarta('list').stdout, /footer/);
  const r = ok(save(s, 'hold', FOOTER, '--paths', 'ui/footer.html'));
  assert.doesNotMatch(r.stdout, /covers nothing/);
  assert.match(s.tries(edit('ui/footer.html')).refused, /on hold/);
});

contract('a block on what the person calls a script: its commands are named, and with one of them every way is stopped', (host) => {
  const s = shop(host);
  const said = asked(save(s, 'block', RESET, '--run', 'reset script', '--paths', 'reset script', '--start', 'strict'), /no file matches --paths 'reset script', and --run 'reset script' is no command known here/);
  assert.match(said, /for --paths '[^;]*scripts\/reset\.sh'/); assert.match(said, /for --run 'npm run reset', 'scripts\/reset\.sh'/);
  assert.ok((said.match(/reset\.sh|npm run/g) || []).length <= 5);
  ok(save(s, 'block', RESET, '--run', 'npm run reset', '--start', 'strict'));
  for (const c of ['npm run reset', 'sh scripts/reset.sh', './scripts/reset.sh']) assert.match(s.tries(shell(c)).refused, /Never run the reset script/, c);
});

contract('the same command again saves it, says that it covers nothing yet, and it holds once the file or the command is there', (host) => {
  const s = shop(host);
  const hold = () => save(s, 'hold', 'Leave the banner alone', '--paths', 'ui/banner.html');
  asked(hold(), /ui\/banner\.html/);
  assert.match(ok(hold()).stdout, /It covers nothing here yet: no file matches --paths 'ui\/banner\.html'/);
  const block = () => save(s, 'block', 'Never seed', '--run', 'npm run seed');
  asked(block(), /npm run seed/);
  const { stdout } = ok(block());
  assert.match(stdout, /It covers nothing here yet: --run 'npm run seed' is no command known here.*From then on it is held back once/);
  assert.doesNotMatch(stdout, /what it covers is held back/);
  const strict = () => save(s, 'block', 'Never wipe', '--run', 'npm run wipe', '--start', 'strict');
  asked(strict(), /npm run wipe/);
  const sure = ok(strict()).stdout;
  assert.doesNotMatch(sure, /in force now/); assert.match(sure, /Only the person can lift it/);
  put(s.root, 'ui/banner.html', 'a');
  assert.match(s.tries(edit('ui/banner.html')).refused, /on hold/);
  assert.match(s.tries(shell('npm run wipe')).refused, /Never wipe/);
});

contract('a moment whose command is not there', (host) => {
  const s = shop(host), moment = (run) => save(s, 'moment', 'Lint before a commit', '--before', 'git commit', '--run', run);
  asked(moment('npm run linter'), /--run 'npm run linter' is no command known here, so the rule could never be met\. Nearest here: for --run 'npm run lint'/);
  asked(moment('npm test && npm run linter'), /could never be met/);
  assert.doesNotMatch(ok(moment('npm test && npm run lint')).stdout, /isn't there/);
});

contract('good rules are saved at the first try: ignored files, one of several, other machines, and what only comes with an install', (host) => {
  const s = shop(host);
  fs.writeFileSync(path.join(s.root, '.env'), 'A=1\n');
  put(s.root, 'ui/new.html', 'not added yet');
  put(s.root, 'app/[id].vue', 'x');
  // Another of these may be about the same thing: that question is a different one.
  const good = (r, of) => assert.doesNotMatch(r.stdout + r.stderr, /covers nothing|no file matches|no command known/, of);
  let n = 0;
  for (const paths of ['.env', '.env*', 'out/**', 'node_modules/**', 'ui/**', 'ui', '**/footer.html', '*.json', 'ui/new.html', 'yarn.lock, package.json', '{ui,web}/**', 'scripts', 'app/[id].vue']) {
    good(save(s, 'block', `Rule ${++n}`, '--paths', paths), paths);
  }
  for (const run of ['npm run reset', 'pnpm reset', 'npm test', 'yarn tsc', 'npm publish', 'git push --force', 'rm -rf ui', 'scripts/reset.sh', 'sh scripts/reset.sh', 'bash -c "npm run reset"', 'node scripts/lint.mjs --fix', 'cd ui && git stash', 'node_modules/.bin/tsc -b', 'git tag, npm run nowhere', 'curl https://example.invalid/hook', 'ssh prod ls', 'terraform destroy', 'kubectl delete ns', '/opt/tool/run now']) {
    const r = save(s, 'block', `Rule ${++n}`, '--run', run);
    good(r, run); // also what this machine doesn't have
  }
});

contract('a path from the root of the project, or a whole one into it, is read from there, and the answer says so', (host) => {
  const s = shop(host), at = fs.realpathSync(s.root), real = path.join(at, 'ui/footer.html');
  put(s.root, 'app/[slug]/page.tsx', 'a\n');
  for (const [given, kept, file] of [['/ui/footer.html', 'ui/footer.html', 'ui/footer.html'], [real, 'ui/footer.html', 'ui/footer.html'], [`${at}/ui/*.html`, 'ui/*.html', 'ui/header.html'], [`../${path.basename(at)}/ui/**`, 'ui/**', 'ui/header.html'], ['/app/[slug]/**', 'app/[slug]/**', 'app/[slug]/page.tsx']]) {
    const t = shop(host); put(t.root, 'app/[slug]/page.tsx', 'a\n');
    const here = given.replace(at, fs.realpathSync(t.root)).replace(path.basename(at), path.basename(t.root));
    const r = ok(save(t, 'hold', FOOTER, '--paths', here));
    assert.ok(r.stdout.includes(`Read from this project's root: --paths '${kept}'.`), `${given}: ${r.stdout}`); assert.doesNotMatch(r.stdout, /covers nothing/);
    assert.match(t.tries(edit(file)).refused, /on hold/, given);
    assert.match(t.tries(shell(`rm '${file}'`)).refused, /on hold/, given);
  }
  asked(save(s, 'hold', FOOTER, '--paths', '/ui/banner.html'), /no file matches --paths 'ui\/banner\.html'/);
  assert.match(save(s, 'hold', FOOTER, '--paths', '/**').stderr, /covers every file/);
});

contract('what is outside the project, or in another repo that is not named, is refused with the reason', (host) => {
  const s = shop(host);
  for (const paths of ['/etc/hosts', '~/.zshrc', '../other/src/**', `${os.tmpdir()}/x.txt`, 'ui/footer.html, ~/.zshrc']) for (const kind of ['hold', 'block']) {
    const r = save(s, kind, 'Leave it alone', '--paths', paths);
    assert.equal(r.status, 2, paths); assert.match(r.stderr, /is outside this project .*can't be held.*Nothing was saved/, paths);
  }
  const r = save(s, 'hold', 'Leave the orders alone', '--paths', 'api:src/orders/**');
  assert.equal(r.status, 2); assert.match(r.stderr, /'api:src\/orders\/\*\*' is about a repo called api.*--repos api.*Nothing was saved/);
  assert.match(s.sutarta('list').stdout, /^(?!.*alone)/s);
});

contract("this repo's own name before a path, in a shared space, is this repo", (host) => {
  const s = shop(host), space = tmpdir();
  git(s.root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  put(space, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] }, api: { match: ['example.invalid/acme/api'] } } }));
  const t = host.session(s.root, { env: { SUTARTA_SHARED: space } });
  t.says('go on');
  ok(save(t, 'hold', FOOTER, '--paths', 'web:ui/footer.html'));
  assert.match(t.tries(edit('ui/footer.html')).refused, /on hold/);
  assert.equal(save(t, 'hold', 'Leave the orders alone', '--paths', 'api:src/orders/**').status, 2);
});

contract('a rule that takes the place of another: asked about before the person is, and only then', (host) => {
  const s = shop(host), id = idIn(ok(save(s, 'hold', FOOTER, '--paths', 'ui/footer.html')));
  const args = (paths) => ['remember', '--kind', 'hold', '--text', FOOTER, '--who', 'me', '--why', 'none', '--until', 'the audit is over', '--ends', 'none', '--paths', paths, '--replaces', id];
  const first = s.tries(shell(commandOf(args('banner*'))));
  assert.equal(first.asks, ''); assert.match(first.refused, /nothing was saved yet: no file matches --paths 'banner\*'.*You judge which; don't ask the person/s); assert.doesNotMatch(first.refused, /approv/);
  // Corrected, or the same again: now it is the person's, and nothing is asked after their yes.
  const again = s.tries(shell(commandOf(args('banner*'))));
  assert.match(again.asks || again.refused, /replaces a rule with one that may not cover all/);
  const yes = host.can.includes('ask') ? s.approval() : null;
  assert.match(ok(yes ? s.agentShell(yes) : s.personRuns(...args('banner*'))).stdout, /takes the place of/);
  // Where the check before it can't read the line, the command asks the same first.
  const other = shop(host), old = idIn(ok(save(other, 'hold', FOOTER, '--paths', 'ui/footer.html')));
  const run = () => other.agentShell(`P='nowhere/x*'; ${commandOf(args('PATHS').map((a) => (a === id ? old : a))).replace(/'?PATHS'?/, '"$P"')}`);
  assert.match(run().stderr, /no file matches/); assert.match(run().stderr, /needs the person's approval/);
});

contract('…and nothing is said about files when the line goes to another folder first: they are not looked up there', (host) => {
  const work = fs.realpathSync(tmpdir()), space = tmpdir(), names = ['web', 'api'];
  put(space, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: Object.fromEntries(names.map((n) => [n, { match: [`example.invalid/acme/${n}`] }])) }));
  for (const n of names) {
    const root = path.join(work, n);
    put(root, n === 'api' ? 'only/a.js' : 'src/b.js', 'x\n');
    git(root, 'init', '-q', '-b', 'main'); git(root, 'remote', 'add', 'origin', `https://example.invalid/acme/${n}.git`); git(root, 'add', '-A'); git(root, 'commit', '-qm', n);
  }
  const s = host.session(path.join(work, 'web'), { env: { SUTARTA_SHARED: space } });
  s.says('go on');
  const args = (paths, ...more) => ['remember', '--kind', 'hold', '--text', 'Leave it alone until the audit is over', '--who', 'me', '--why', 'none', '--until', 'the audit is over', '--ends', 'none', '--paths', paths, ...more];
  const id = idIn(ok(s.sutarta(...args('only/**,src/**', '--repos', 'all')))), weaker = commandOf(args('only/**', '--replaces', id));
  const { refused } = s.tries(shell(`cd ../api && ${weaker}`));
  assert.match(refused, /replaces a rule/); assert.doesNotMatch(refused, /no file matches/);
  assert.match(s.tries(shell(`true && ${weaker}`)).refused, /no file matches --paths 'only/, 'in this repo it is asked');
});

contract('a day that is not in the calendar is no day', (host) => {
  const s = shop(host), r = save(s, 'hold', FOOTER, '--paths', 'ui/footer.html', '--when', '2026-02-30');
  assert.equal(r.status, 2); assert.match(r.stderr, /'2026-02-30' is not a day/);
});

contract('a rule for other repos is not asked about', (host) => {
  const at = repos(host, true), s = at.here();
  s.says('go on');
  assert.equal(save(s, 'hold', 'Leave the invoices alone', '--paths', 'src/invoices/**', '--repos', 'api').status, 0);
});

contract('beside a rule about the same thing, both are asked at once', (host) => {
  const s = shop(host), other = (text) => save(s, 'hold', text, '--paths', 'ui/banner.html');
  other('Leave the banner alone'); ok(other('Leave the banner alone'));
  const said = asked(other('The banner waits for Ana'), /kept here already, about the same thing/);
  assert.match(said, /Also: nothing was saved yet: no file matches/);
  ok(other('The banner waits for Ana'));
});

contract('a day long past is named, and left out it is today; the right day takes its place without a question', (host) => {
  const s = shop(host), hold = (...more) => save(s, 'hold', FOOTER, '--paths', 'ui/footer.html', ...more);
  const first = ok(hold('--when', '2026-01-04')), id = idIn(first);
  assert.match(first.stdout, new RegExp(`It is kept as said on 2026-01-04, \\d+ days ago\\. If it was said now, that day is wrong: run this again without --when, with --replaces ${id}\\.`));
  const args = ['remember', '--kind', 'hold', '--text', FOOTER, '--who', 'me', '--why', 'none', '--until', 'the audit is over', '--ends', 'none', '--paths', 'ui/footer.html', '--replaces', id];
  const r = ok(s.agentRuns(args));
  assert.match(r.stdout, /you, today/); assert.match(r.stdout, new RegExp(`takes the place of ${id}`)); assert.doesNotMatch(r.stdout, /days ago/);
  const place = (...more) => ok(s.sutarta('place', '--kind', 'convention', '--text', 'Tests sit next to the code', '--who', 'me', '--why', 'none', '--where', 'all', ...more)).stdout;
  assert.match(place('--when', '2026-01-04'), /decided \d+ days ago\. If it was said now, that day is wrong: don't make this edit, run this again without --when/);
  for (const when of [[], ['--when', 'yesterday'], ['--when', '30 days ago']]) assert.doesNotMatch(place(...when), /that day is wrong/, String(when));
});

contract('a sutarta command that does not exist gets the usage error, by its name and by its whole path; nothing else gets easier', (host) => {
  const s = shop(host), id = idIn(ok(save(s, 'hold', FOOTER, '--paths', 'ui/footer.html')));
  for (const args of [['check', '--run', 'reset script'], ['reset', 'script']]) {
    const line = `sutarta ${args.map((a) => `'${a}'`).join(' ')}`;
    assert.equal(s.tries(shell(line)).refused, '', line);
    const r = s.agentShell(line);
    assert.equal(r.status, 2); assert.match(r.stderr, /unknown|no such/i);
  }
  const { refused, asks } = s.tries(shell(`sutarta end ${id} --why 'git reset is over'`));
  assert.ok(refused || asks, 'ending a rule is still the person\'s');
  assert.match(s.sutarta('list').stdout, new RegExp(id));
});

contract('an option given empty is left out, and says nothing of its own: --written \'\' is no file that already says so', (host) => {
  const s = shop(host);
  ok(save(s, 'block', RESET, '--run', 'npm run reset', '--paths', '', '--written', '', '--start', ''));
  assert.match(s.sutarta('list').stdout, /npm run reset/);
  assert.match(s.tries(shell('npm run reset')).refused, /once|reminder|again/i); // watched: neither strict nor written was said
  quiet(s.tries(edit('ui/footer.html')));
  assert.equal(save(s, 'hold', FOOTER, '--paths', '').status, 2);
  assert.equal(save(s, 'block', FOOTER, '--run', '', '--paths', ' ').status, 2);
});
