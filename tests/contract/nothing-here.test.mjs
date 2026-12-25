// A rule that covers nothing here: asked about once, by the agent, with what comes nearest. And the day a rule is dated.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contract, add, edit, git, idIn, ok, put, quiet, shell } from './drivers.mjs';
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
  for (const paths of ['.env', '.env*', 'out/**', 'node_modules/**', 'ui/**', 'ui', '**/footer.html', '*.json', 'ui/new.html', 'yarn.lock, package.json', '{ui,web}/**', 'scripts', 'app/[id].vue', '../other/src/**', '~/notes.md']) {
    good(save(s, 'block', `Rule ${++n}`, '--paths', paths), paths);
  }
  for (const run of ['npm run reset', 'pnpm reset', 'npm test', 'yarn tsc', 'npm publish', 'git push --force', 'rm -rf ui', 'scripts/reset.sh', 'sh scripts/reset.sh', 'bash -c "npm run reset"', 'node scripts/lint.mjs --fix', 'cd ui && git stash', 'node_modules/.bin/tsc -b', 'git tag, npm run nowhere', 'curl https://example.invalid/hook', 'ssh prod ls', 'terraform destroy', 'kubectl delete ns', '/opt/tool/run now']) {
    const r = save(s, 'block', `Rule ${++n}`, '--run', run);
    if (/^(?:terraform|kubectl)/.test(run)) assert.doesNotMatch(r.stderr, /Nearest|Nothing here/, run); else good(r, run); // this machine may not have it
  }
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
