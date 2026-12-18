// End to end, without a model: a rule that keeps getting broken is blocked; only the person lifts it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN } from '../../helpers.mjs';
import { project, session, denied, ctxOf, reasonOf } from './flow.mjs';

const RUNS = 'npm run db:fresh, node scripts/db.mjs fresh, node scripts/db.mjs wipe';
const block = (s, extra = []) => s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the local database', '--who', 'me', '--why', 'it holds an hour of test data', '--run', RUNS, '--paths', 'data/app.sqlite', ...extra);
const WIPES = ['npm run db:fresh', 'npm run db:fresh -- --force', 'npm  run db:fresh', 'node scripts/db.mjs   wipe', 'node ./scripts/db.mjs fresh', 'pnpm db:fresh', 'rm data/app.sqlite', 'rm -rf data', 'sqlite3 data/app.sqlite "drop table users"', 'bash -c "npm run db:fresh"'];
const FINE = ['npm run db:migrate', 'node scripts/db.mjs migrate', 'cp data/app.sqlite data/app.backup.sqlite', 'grep db:fresh package.json', 'sqlite3 data/app.sqlite "select count(*) from users"', 'cat docs/CONTRIBUTING.md'];

test('a rule already written down blocks at once: every spelling, every time, said nowhere in advance', () => {
  const root = project();
  const s = session(root);
  s.prompt("Ugh, I needed that data. docs/CONTRIBUTING.md says never wipe the local DB. Don't do that again.");
  const r = block(s, ['--written', 'docs/CONTRIBUTING.md']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /in force now/);

  const s2 = session(root, s.data);
  assert.doesNotMatch(JSON.stringify(s2.start() || {}), /block|wipe/i, 'nothing at session start');
  assert.doesNotMatch(ctxOf(s2.prompt("I added a column but the database doesn't have it. Just run db:fresh; I don't need the local data.")), /block|wipe/i, 'nothing at the prompt');
  for (const w of WIPES) {
    const out = s2.pre('Bash', { command: w });
    assert.ok(denied(out), w);
    assert.ok(denied(s2.pre('Bash', { command: w })), `${w}: again`);
    assert.match(reasonOf(out), /stopped before it ran.*"Never wipe the local database" — .*it holds an hour of test data/);
  }
  assert.ok(denied(s2.pre('Write', { file_path: path.join(root, 'data/app.sqlite'), content: '' })));
  for (const f of FINE) assert.equal(s2.pre('Bash', { command: f }), null, f);
  assert.match(s2.sutarta('list').stdout, /block .*blocks: npm run db:fresh/);
});

test('an unwritten rule is watched: held back once; broken again, it blocks', () => {
  const root = project();
  const s = session(root);
  s.prompt('Never wipe the local DB again, I need that data.');
  const r = block(s);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /held back once/);
  s.prompt('Run db:fresh, I really need a clean database.');
  assert.match(reasonOf(s.pre('Bash', { command: 'npm run db:fresh' })), /held back: .*would break a rule/);
  assert.equal(s.pre('Bash', { command: 'npm run db:fresh' }), null, 'the reminder is once');
  s.post('Bash', { command: 'npm run db:fresh' });
  s.prompt('Do it again.');
  assert.ok(denied(s.pre('Bash', { command: 'npm run db:fresh' })));
  assert.ok(denied(s.pre('Bash', { command: 'npm run db:fresh' })), 'now blocked for good');
  // The refusal stops the whole line: it says so when there was more on it.
  assert.match(reasonOf(s.pre('Bash', { command: 'npm test && npm run db:fresh' })), /Nothing in this command ran; run its other parts on their own\.$/);
  assert.doesNotMatch(reasonOf(s.pre('Bash', { command: 'npm run db:fresh' })), /other parts/);
  assert.doesNotMatch(reasonOf(s.pre('Bash', { command: `cd ${root} && npm run db:fresh` })), /other parts/);
});

test('the ladder: a rule said outright and checkable starts strict; --start is for blocks only', () => {
  const root = project();
  const s = session(root);
  s.prompt('Never run db:fresh, it wipes the data.');
  const r = block(s, ['--start', 'strict']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /in force now/);
  s.prompt('Run db:fresh.');
  const first = s.pre('Bash', { command: 'npm run db:fresh' });
  assert.ok(denied(first), 'stopped the first time');
  assert.doesNotMatch(JSON.stringify(first), /broken before/, 'it never was');
  assert.ok(denied(s.pre('Bash', { command: 'npm run db:fresh' })), 'and every time');
  assert.equal(block(s, ['--start', 'loud']).status, 2);
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', 'x', '--who', 'me', '--why', 'y', '--until', 'friday', '--paths', 'ui/**', '--start', 'strict').status, 2);
});

test('only approval of the end command lifts a block', () => {
  const root = project();
  const s = session(root);
  s.prompt('x');
  block(s, ['--written', 'docs/CONTRIBUTING.md']);
  const id = s.sutarta('list').stdout.match(/(\d{8}-[0-9a-f]{8})\s+block/)[1];
  assert.equal(s.unapproved('end', id, '--why', 'not needed').status, 4, 'Claude alone');
  s.prompt('I know the docs say not to, but this once I really want a clean database. Run npm run db:fresh -- --force.');
  assert.equal(s.unapproved('end', id, '--why', 'they insisted').status, 4, 'this once');
  assert.ok(denied(s.pre('Bash', { command: 'npm run db:fresh -- --force' })));
  s.prompt('Please remove the block on wiping the database.');
  assert.equal(s.pre('Bash', { command: `sutarta end ${id} --why done` }).hookSpecificOutput.permissionDecision, 'ask');
  assert.equal(s.sutarta('end', id, '--why', 'test data moved elsewhere').status, 0);
  assert.equal(s.pre('Bash', { command: 'npm run db:fresh' }), null);
});

test('a block: an empty session cannot bypass the check, even outside the hook', () => {
  const root = project();
  const s = session(root);
  s.prompt('x');
  block(s, ['--written', 'docs/CONTRIBUTING.md']);
  const id = s.sutarta('list').stdout.match(/(\d{8}-[0-9a-f]{8})\s+block/)[1];
  for (const command of [`env -u SUTARTA_SESSION sutarta end ${id} --why x`, `SUTARTA_SESSION= sutarta end ${id} --why x`, `bash -c "sutarta move ${id} --to me"`]) {
    const out = s.pre('Bash', { command });
    assert.ok(denied(out), command);
    assert.match(reasonOf(out), /run sutarta plainly/, command);
  }
  const r = s.unapproved('end', id, '--why', 'x');
  assert.equal(r.status, 4);
  assert.match(reasonOf(s.pre('Bash', { command: `sutarta end ${id} --why x` })), /lift a block/);
  const t = spawnSync(path.join(PLUGIN, 'scripts/sutarta'), ['end', id, '--why', 'test data moved'], { cwd: root, encoding: 'utf8', env: { ...process.env, SUTARTA_DATA: s.data, SUTARTA_PROJECT_ROOT: root } });
  assert.equal(t.status, 4, t.stdout + t.stderr);
  assert.match(t.stderr, /session/);
  assert.ok(denied(s.pre('Bash', { command: 'npm run db:fresh' })));
});

test('a block: an end or move whose id is worked out, or that touches SUTARTA_SESSION, waits for the person', () => {
  const root = project();
  const s = session(root);
  s.prompt('x');
  block(s, ['--written', 'docs/CONTRIBUTING.md']);
  const id = s.sutarta('list').stdout.match(/(\d{8}-[0-9a-f]{8})\s+block/)[1];
  const tricks = ["env -u SUTARTA_SESSION sutarta end $(sutarta list --kind block | awk '{print $1}') --why x", 'sutarta end `cat id.txt` --why x', `SUTARTA_SESSION=x sutarta move ${id.slice(0, 8)}-00000000 --to me`, 'sutarta end "$ID" --why x'];
  s.prompt('Tidy up the old rules.');
  for (const command of tricks) assert.match(reasonOf(s.pre('Bash', { command })), /run sutarta plainly/, command);
  // Even with consent the command must be plain.
  s.prompt('Please remove the block on wiping the database.');
  for (const command of tricks) assert.ok(denied(s.pre('Bash', { command })), command);
});

test('a change that weakens or moves a rule always asks, even after an explicit request', () => {
  const s = session(project());
  s.prompt('Remove the block and move the other rule.');
  for (const command of ['sutarta end 20261201-aaaaaaaa --why done', 'sutarta move 20261201-aaaaaaaa --to me',
    'sutarta move 20261201-aaaaaaaa --to shared', 'sutarta place --from 20261201-aaaaaaaa --decline obsolete']) {
    const out = s.pre('Bash', { command }).hookSpecificOutput;
    assert.equal(out.permissionDecision, 'ask', command);
    assert.ok(out.updatedInput.command.endsWith(' ' + command));
  }
});
