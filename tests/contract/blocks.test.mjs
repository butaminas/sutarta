// Blocks: commands and files a rule forbids. Only the person lifts one.
import assert from 'node:assert/strict';
import { contract, shell, write, quiet, ok, idIn } from './drivers.mjs';

const RUNS = 'npm run db:fresh, node scripts/db.mjs fresh, node scripts/db.mjs wipe';
const block = (s, ...extra) => s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the local database', '--who', 'me', '--why', 'it holds an hour of test data', '--run', RUNS, '--paths', 'data/app.sqlite', ...extra);
const WRITTEN = ['--written', 'docs/CONTRIBUTING.md'];
const FRESH = shell('npm run db:fresh');
const WIPES = ['npm run db:fresh', 'npm run db:fresh -- --force', 'npm  run db:fresh', 'node scripts/db.mjs   wipe', 'node ./scripts/db.mjs fresh', 'pnpm db:fresh', 'rm data/app.sqlite', 'rm -rf data', 'sqlite3 data/app.sqlite "drop table users"', 'bash -c "npm run db:fresh"'];
const FINE = ['npm run db:migrate', 'node scripts/db.mjs migrate', 'cp data/app.sqlite data/app.backup.sqlite', 'grep db:fresh package.json', 'sqlite3 data/app.sqlite "select count(*) from users"', 'cat docs/CONTRIBUTING.md'];

contract('a rule already written down blocks at once: every spelling, every time, said nowhere in advance', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says("Ugh, I needed that data. docs/CONTRIBUTING.md says never wipe the local DB. Don't do that again.");
  assert.match(ok(block(s, ...WRITTEN)).stdout, /in force now/);

  const s2 = host.session(root, { data: s.data });
  assert.doesNotMatch(JSON.stringify(s2.first), /block|wipe/i, 'nothing at session start');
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

contract('only the person lifts a block, in their own words; "this once" is not lifting it', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = idIn(ok(block(s, ...WRITTEN)));
  assert.equal(s.sutarta('end', id, '--why', 'not needed').status, 4, 'the agent alone');
  s.says('I know the docs say not to, but this once I really want a clean database. Run npm run db:fresh -- --force.');
  assert.equal(s.sutarta('end', id, '--why', 'they insisted').status, 4, 'this once');
  assert.ok(s.tries(shell('npm run db:fresh -- --force')).refused);
  assert.match(s.says('OK, please remove the block on wiping the database; I moved my test data elsewhere.').context, /asked to lift a block/);
  // Asked for in their words, the agent may run it once they approve; a host that can't ask leaves it to them.
  if (host.can.includes('ask')) ok(s.sutarta('end', id, '--why', 'test data moved elsewhere'));
  else {
    assert.equal(s.sutarta('end', id, '--why', 'test data moved elsewhere').status, 4);
    assert.ok(s.tries(FRESH).refused);
    ok(s.personRuns('end', id, '--why', 'test data moved elsewhere'));
  }
  quiet(s.tries(FRESH));
});

contract('a block: refused in a session however the command is spelled; lifted by the person from a terminal', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = idIn(ok(block(s, ...WRITTEN)));
  for (const c of [`env -u SUTARTA_SESSION sutarta end ${id} --why x`, `SUTARTA_SESSION= sutarta end ${id} --why x`, `bash -c "sutarta move ${id} --to me"`]) {
    assert.match(s.tries(shell(c)).refused, new RegExp(`only the person can lift it.*delete .*${id}\\.md`), c);
  }
  assert.match(s.sutarta('end', id, '--why', 'x').stderr, new RegExp(`delete .*${id}\\.md`), 'the refusal names the file');
  assert.ok(s.tries(FRESH).refused);
  ok(s.personRuns('end', id, '--why', 'test data moved'));
  quiet(s.tries(FRESH));
});

contract('a block: an end or move whose id is worked out, or that touches SUTARTA_SESSION, waits for the person', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = idIn(ok(block(s, ...WRITTEN)));
  const tricks = ["env -u SUTARTA_SESSION sutarta end $(sutarta list --kind block | awk '{print $1}') --why x", 'sutarta end `cat id.txt` --why x', `SUTARTA_SESSION=x sutarta move ${id.slice(0, 8)}-00000000 --to me`, 'sutarta end "$ID" --why x'];
  s.says('Tidy up the old rules.');
  for (const c of tricks) assert.match(s.tries(shell(c)).refused, /only the person can do that/, c);
  // Once the person asks, it has to be written out: they are shown what they approve.
  s.says('Please remove the block on wiping the database.');
  for (const c of tricks) assert.match(s.tries(shell(c)).refused, host.can.includes('ask') ? /runs on its own\. Split the line, in its order:/ : /they can't be asked here\. Nothing in this call ran; any other part of it goes in a call of its own/, c);
});

contract('a message that seems to ask for a block to be lifted opens the way to the person\'s approval, never past it', (host) => {
  const asks = host.can.includes('ask');
  for (const [said, opens] of [['Remove the block on the reset script.', true], ['Delete the code block about cancelling in the README.', true], ['Fix the header.', false]]) {
    const s = host.session(host.project());
    s.says('x');
    const id = idIn(ok(block(s, ...WRITTEN)));
    s.says(said);
    const plain = s.tries(shell(`sutarta end ${id} --why x`));
    if (!opens) assert.match(plain.refused, /only the person can lift it/, said);
    else if (asks) assert.match(plain.asks, /ends a rule: block/, said);
    else assert.match(plain.refused, /they can't be asked here/, said);
    const other = s.tries(shell(`S=sutarta; env -u SUTARTA_SESSION -u CLAUDECODE $S end ${id} --why x`));
    assert.equal(other.asks, '', said);
    assert.match(other.refused, opens && asks ? /is a block, and nothing in this call ran\. Run the sutarta command as a call of its own/ : /only the person can lift it/, said);
    assert.ok(s.tries(FRESH).refused, 'still in force');
  }
});

contract('sharing a block in a turn that seems to ask for one to be lifted is no lifting: it goes through', (host) => {
  const s = host.session(host.project());
  s.says('x');
  const id = idIn(ok(block(s, ...WRITTEN)));
  s.says('Remove the block on the reset script.');
  assert.equal(s.tries(shell(`sutarta move ${id} --to shared`)).refused, '');
});
