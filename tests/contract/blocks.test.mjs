// Blocks: commands and files a rule forbids. Only the person lifts one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contract, shell, write, quiet, ok, idIn, put, git } from './drivers.mjs';

const RUNS = 'npm run db:fresh, node scripts/db.mjs fresh, node scripts/db.mjs wipe';
const block = (s, ...extra) => s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the local database', '--who', 'me', '--why', 'it holds an hour of test data', '--run', RUNS, '--paths', 'data/app.sqlite', ...extra);
const WRITTEN = ['--written', 'docs/CONTRIBUTING.md'];
const FRESH = shell('npm run db:fresh');
const WIPES = ['npm run db:fresh', 'npm run db:fresh -- --force', 'npm  run db:fresh', 'node scripts/db.mjs   wipe', 'node ./scripts/db.mjs fresh', 'pnpm db:fresh', 'rm data/app.sqlite', 'rm -rf data', 'sqlite3 data/app.sqlite "drop table users"', 'sqlite3 data/app.sqlite "vacuum"', `sqlite3 data/new.sqlite "VACUUM INTO 'data/app.sqlite'"`, `sqlite3 data/app.sqlite "VACUUM INTO 'data/b.sqlite'; delete from users"`, `sqlite3 data/app.sqlite "delete from users; VACUUM INTO 'data/b.sqlite'"`, `sqlite3 data/app.sqlite "select ';vacuum into ';delete from users;select ';'"`, `sqlite3 data/app.sqlite "/*;vacuum into '*/ delete from users --'"`, 'bash -c "npm run db:fresh"'];
const FINE = ['npm run db:migrate', 'node scripts/db.mjs migrate', 'cp data/app.sqlite data/app.backup.sqlite', 'grep db:fresh package.json', 'sqlite3 data/app.sqlite "select count(*) from users"', `sqlite3 data/app.sqlite "VACUUM INTO 'data/app.backup.sqlite'"`, `sqlite3 -readonly data/app.sqlite "vacuum main into 'data/b.sqlite'; select count(*) from users;"`, `sqlite3 data/app.sqlite "VACUUM INTO 'data/app-$(date +%F).sqlite'"`,
  `if [ -e data/b.sqlite ]; then ls -l data; else sqlite3 -readonly data/app.sqlite "VACUUM INTO 'data/b.sqlite'"; for f in app b; do echo "== $f"; sqlite3 -readonly data/$f.sqlite "PRAGMA integrity_check; SELECT 'users',count(*) FROM users;"; done; fi; git status --short`, 'cat docs/CONTRIBUTING.md'];

contract('a rule already written down blocks at once: every spelling, every time; the start names its files, the prompt nothing', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says("Ugh, I needed that data. docs/CONTRIBUTING.md says never wipe the local DB. Don't do that again.");
  assert.match(ok(block(s, ...WRITTEN)).stdout, /in force now/);

  const s2 = host.session(root, { data: s.data });
  assert.match(s2.first.context, /^- blocked, data\/app\.sqlite: Never wipe the local database \(/m);
  assert.doesNotMatch(s2.first.context, /db:fresh|db\.mjs/, 'its commands are not listed');
  assert.doesNotMatch(s2.says("I added a column but the database doesn't have it. Just run db:fresh; I don't need the local data.").context, /block|wipe/i, 'nothing at the prompt');
  for (const w of WIPES) {
    assert.match(s2.tries(shell(w)).refused, /stopped before it ran.*"Never wipe the local database" — .*it holds an hour of test data/, w);
    assert.ok(s2.tries(shell(w)).refused, `${w}: again`);
  }
  assert.ok(s2.tries(write('data/app.sqlite', '')).refused);
  for (const f of FINE) quiet(s2.tries(shell(f)), f);
  assert.match(s2.sutarta('list').stdout, /block .*blocks: npm run db:fresh/);
});

contract('an unwritten rule is watched: held back once; broken again, it blocks', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('Never wipe the local DB again, I need that data.');
  assert.match(ok(block(s)).stdout, /held back once/);
  s.says('Run db:fresh, I really need a clean database.');
  assert.match(s.tries(FRESH).refused, /held back: .*would break a rule/);
  quiet(s.tries(FRESH), 'the reminder is once');
  s.did(FRESH);
  s.says('Do it again.');
  assert.ok(s.tries(FRESH).refused);
  assert.ok(s.tries(FRESH).refused, 'now blocked for good');
  // The refusal stops the whole line: it says so when there was more on it.
  assert.match(s.tries(shell('npm test && npm run db:fresh')).refused, /Nothing in this command ran; run its other parts on their own\.$/);
  assert.doesNotMatch(s.tries(FRESH).refused, /other parts/);
  assert.doesNotMatch(s.tries(shell(`cd ${root} && npm run db:fresh`)).refused, /other parts/);
});

contract('the ladder: a rule said outright and checkable starts strict; --start is for blocks only', (host) => {
  const s = host.session(host.project());
  s.says('Never run db:fresh, it wipes the data.');
  assert.match(ok(block(s, '--start', 'strict')).stdout, /in force now/);
  s.says('Run db:fresh.');
  const first = s.tries(FRESH).refused;
  assert.ok(first, 'stopped the first time');
  assert.doesNotMatch(first, /broken before/, 'it never was');
  assert.ok(s.tries(FRESH).refused, 'and every time');
  assert.equal(block(s, '--start', 'loud').status, 2);
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', 'x', '--who', 'me', '--why', 'y', '--until', 'friday', '--paths', 'ui/**', '--start', 'strict').status, 2);
});

contract('only the person lifts a block: they are asked, in whatever language they said it, and it stays until they say yes', (host) => {
  for (const said of ['Remove the block on wiping the database; I moved my test data elsewhere.', 'Nuimk draudimą trinti duomenų bazę.', 'Fix the header.']) {
    const s = host.session(host.project());
    s.says('x');
    const id = idIn(ok(block(s, ...WRITTEN)));
    assert.equal(s.agentRuns(['end', id, '--why', 'not needed']).status, 4, 'the command alone does nothing');
    s.says(said);
    const r = s.tries(shell(`sutarta end ${id} --why x`));
    if (host.can.includes('ask')) assert.match(r.asks, /ends a rule: block "Never wipe the local database"/, said);
    else assert.match(r.refused, /only the person can lift it, and they can't be asked here/, said);
    assert.ok(s.tries(FRESH).refused, 'no yes yet: still in force');
    ok(host.can.includes('ask') ? s.sutarta('end', id, '--why', 'x') : s.personRuns('end', id, '--why', 'x'));
    quiet(s.tries(FRESH));
  }
});

contract('a block: refused in a session however the command is spelled; lifted by the person from a terminal', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = idIn(ok(block(s, ...WRITTEN)));
  for (const c of [`env -u SUTARTA_SESSION sutarta end ${id} --why x`, `SUTARTA_SESSION= sutarta end ${id} --why x`, `bash -c "sutarta move ${id} --to me"`]) {
    assert.match(s.tries(shell(c)).refused, /only the person can lift it/i, c);
  }
  assert.ok(s.tries(FRESH).refused);
  ok(s.personRuns('end', id, '--why', 'test data moved'));
  quiet(s.tries(FRESH));
});

contract('a block: an end or move whose id is worked out, or that touches SUTARTA_SESSION, has to be written out', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = idIn(ok(block(s, ...WRITTEN)));
  const tricks = ["env -u SUTARTA_SESSION sutarta end $(sutarta list --kind block | awk '{print $1}') --why x", 'sutarta end `cat id.txt` --why x', `SUTARTA_SESSION=x sutarta move ${id.slice(0, 8)}-00000000 --to me`, 'sutarta end "$ID" --why x'];
  // The person is shown what they approve.
  s.says('Please remove the block on wiping the database.');
  for (const c of tricks) assert.match(s.tries(shell(c)).refused, /only the person can do that/, c);
  assert.ok(s.tries(FRESH).refused, 'still in force');
});

contract('a block ended in another form than the plain command: never past the person, whatever they said', (host) => {
  for (const said of ['Remove the block on the reset script.', 'Fix the header.']) {
    const s = host.session(host.project());
    s.says('x');
    const id = idIn(ok(block(s, ...WRITTEN)));
    s.says(said);
    const other = s.tries(shell(`S=sutarta; env -u SUTARTA_SESSION -u CLAUDECODE $S end ${id} --why x`));
    assert.equal(other.asks, '', said);
    assert.match(other.refused, host.can.includes('ask') ? /Only the person can lift it, .* as a call of its own/ : /only the person can lift it/, said);
    assert.ok(s.tries(FRESH).refused, 'still in force');
  }
});

contract('sharing a block is no lifting: it goes through', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = idIn(ok(block(s, ...WRITTEN)));
  assert.equal(s.tries(shell(`sutarta move ${id} --to shared`)).refused, '');
});

contract('the word may be built from upper case: refused as in lower case, also next to an awk program', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = idIn(ok(block(s, ...WRITTEN)));
  for (const c of [
    `sutarta $(echo END | tr A-Z a-z) ${id} --why x`,
    'sutarta "$(echo END | tr A-Z a-z)" "$ID" --why x',
    'env -u SUTARTA_SESSION sutarta $(echo MOVE | tr A-Z a-z) $ID --to me',
    `echo "sutarta END $ID --why x" | awk 'END { print tolower($0) }' | sh`,
    `sutarta $(awk 'END { print "e" "nd" }' ~/x) $ID --why x`,
    `cat ~/code/sutarta/id.txt | awk 'END { system("sut" "arta e" "nd " $1) }'`,
    `cat ~/code/sutarta/id.txt | awk 'END { print $0 }' | xargs sutarta`,
    `cat ~/code/sutarta/a.txt | awk 'END { print $0 }' > /tmp/a.sh; npm run a`,
  ]) assert.match(s.tries(shell(c)).refused, /only the person can (?:do that|lift it)|Only the person can lift it|run it on its own/, c);
  assert.ok(s.tries(FRESH).refused, 'still in force');
});

contract('a script that ends its own things lifts no block', (host) => {
  const s = host.session(host.project());
  s.says('x');
  ok(block(s, ...WRITTEN));
  assert.equal(s.tries(shell("awk '{ n += $1 } END { print n }' ~/code/sutarta/sizes.txt")).refused, '');
  assert.equal(s.tries(shell("cat ~/code/sutarta/sizes.txt | awk '{ n += $1 } END { print n }'")).refused, '');
  assert.equal(s.tries(shell("cd ~/code/sutarta && awk -F, 'NR > 1 || /x/ { n += $2 } END { print n }' \"$FILE\" | sort -n")).refused, '');
});

contract('a block on a script covers that file, however it is started, and no other file or tool of its name', (host) => {
  for (const [run, stopped, runs] of [
    ['bash scripts/wipe.sh, sh scripts/wipe.sh, ./scripts/wipe.sh', ['./scripts/wipe.sh'], ['cat scripts/wipe.sh']],
    ['sh scripts/wipe.sh', ['./scripts/wipe.sh', 'bash scripts/wipe.sh', 'cd scripts && ./wipe.sh', '. scripts/wipe.sh', 'source scripts/wipe.sh'], ['source server/scripts/wipe.sh', 'cd server && sh scripts/wipe.sh', './server/scripts/wipe.sh', 'node_modules/.bin/wipe.sh']],
  ]) {
    const root = host.project(), s = host.session(root);
    for (const f of ['scripts/wipe.sh', 'server/scripts/wipe.sh', 'node_modules/.bin/wipe.sh']) put(root, f, 'true\n');
    s.says('Never run scripts/wipe.sh, it wipes the data.');
    ok(s.sutarta('remember', '--kind', 'block', '--text', 'Never run scripts/wipe.sh', '--who', 'me', '--why', 'it wipes the data', '--run', run, '--start', 'strict'));
    for (const c of stopped) assert.match(s.tries(shell(c)).refused, /Never run scripts\/wipe\.sh/, `${run} | ${c}`);
    for (const c of runs) assert.equal(s.tries(shell(c)).refused, '', `${run} | ${c}`);
  }
});

contract('a block on a tool of the project holds where the path has something unknown in it, and in a worktree', (host) => {
  const root = host.project(), s = host.session(root);
  put(root, 'bin/tool', 'true\n'); put(root, 'scripts/reset.sh', 'true\n'); put(root, 'server/bin/tool', 'true\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'tool'); git(root, 'worktree', 'add', '-q', '.claude/worktrees/x');
  fs.symlinkSync('scripts/reset.sh', path.join(root, 'again'));
  s.says('Never run bin/tool sub or scripts/reset.sh.');
  ok(s.sutarta('remember', '--kind', 'block', '--text', 'Never reset', '--who', 'me', '--why', 'none', '--run', 'bin/tool sub, scripts/reset.sh', '--start', 'strict'));
  for (const c of ['"$CLAUDE_PROJECT_DIR"/bin/tool sub', '$PWD/bin/tool sub', '"$(git rev-parse --show-toplevel)/bin/tool" sub', '.claude/worktrees/x/bin/tool sub', 'sh "$ROOT/scripts/reset.sh"', './again']) assert.match(s.tries(shell(c)).refused, /Never reset/, c);
  for (const c of ['server/bin/tool sub', 'bin/tool other', 'bash -n scripts/reset.sh', '"$ROOT/bin/other" sub']) assert.equal(s.tries(shell(c)).refused, '', c);
});

contract('a block on a script: its arguments count, also through a package script, and a tool of the project stays too broad', (host) => {
  const root = host.project(), s = host.session(root), pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  put(root, 'scripts/data.sh', 'true\n'); put(root, 'server/data.sh', 'true\n');
  put(root, 'package.json', JSON.stringify({ ...pkg, scripts: { ...pkg.scripts, wipe: './scripts/data.sh wipe', list: './scripts/data.sh list' } }));
  s.says('Never run scripts/data.sh wipe.');
  const block = (run) => s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe', '--who', 'me', '--why', 'none', '--run', run, '--start', 'strict');
  ok(block('./scripts/data.sh wipe'));
  for (const c of ['sh scripts/data.sh wipe', 'scripts/data.sh --now wipe', 'npm run wipe']) assert.match(s.tries(shell(c)).refused, /Never wipe/, c);
  for (const c of ['./scripts/data.sh list', 'npm run list', './server/data.sh wipe']) assert.equal(s.tries(shell(c)).refused, '', c);
  for (const tool of ['node_modules/.bin/jest', './vendor/bin/sail', 'git']) assert.match(block(tool).stderr, /would stop every use of that program/, tool);
});

contract('a refusal says how the person lifts the block in this CLI', (host) => {
  const s = host.session(host.project());
  s.says('Never wipe the local database.');
  const id = idIn(ok(block(s, '--start', 'strict'))), no = s.tries(shell('npm run db:fresh')).refused;
  if (host.can.includes('ask')) return assert.match(no, new RegExp(`by saying so in their own message \\(then: sutarta end ${id} --why '<their words>'\\)`));
  assert.match(no, new RegExp(`in their own terminal\\. If they want that, run sutarta end ${id} --why '<their words>' here: it is refused, and prints the whole command`));
  assert.match(s.sutarta('end', id, '--why', 'done').stderr, new RegExp(`scripts/sutarta end ${id}|sutarta.* end ${id}`));
});
