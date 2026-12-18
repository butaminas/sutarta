// A package script that was renamed: the stale line says what replaced it, the agent is told not to run
// the old name, and a command that fails because the script is gone points at the line and the new name.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, ctxOf, git } from './flow.mjs';
import { scan, describe } from '../../../core/stale.js';
import { createHost } from '../../../adapters/claude-code/host.js';

const host = createHost({ env: {} });
const pkg = (root) => JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const save = (root, j) => fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(j, null, 2) + '\n');
// Rename a script, keeping its body (and its place in the list).
const rename = (root, from, to, { commit = true } = {}) => {
  const j = pkg(root);
  j.scripts = Object.fromEntries(Object.entries(j.scripts).map(([k, v]) => [k === from ? to : k, v]));
  save(root, j);
  if (commit) { git(root, 'add', '-A'); git(root, 'commit', '-qm', `rename ${from} to ${to}`); }
};
const found = (root) => scan(root, host.files.list).filter((f) => f.kind === 'script-missing');

test('a renamed script: the finding says what it was renamed to, from the commit that did it', () => {
  const root = project();
  rename(root, 'db:migrate', 'db:up');
  const [f] = found(root);
  assert.equal(f.ref, 'npm run db:migrate');
  assert.equal(f.to, 'npm run db:up');
  assert.equal(f.probable, false);
  assert.match(describe(f), /`npm run db:migrate` was removed.*renamed to `npm run db:up` \(commit [0-9a-f]{7}\)/);
});

test('a rename not committed yet is found too', () => {
  const root = project();
  rename(root, 'db:migrate', 'db:up', { commit: false });
  const [f] = found(root);
  assert.equal(f.to, 'npm run db:up');
  assert.match(describe(f), /renamed to `npm run db:up`/);
});

test('a script renamed and edited is a probable rename; two candidates, or none, name nothing', () => {
  const a = project();
  rename(a, 'db:migrate', 'db:up');
  const j = pkg(a); j.scripts['db:up'] += ' --verbose'; save(a, j); git(a, 'commit', '-qam', 'verbose');
  assert.match(describe(found(a)[0]), /probably renamed to `npm run db:up`/);
  // Removed with two different new scripts: no guess.
  const b = project();
  const jb = pkg(b); delete jb.scripts['db:migrate']; jb.scripts['db:up'] = 'node a.mjs'; jb.scripts['db:apply'] = 'node b.mjs'; save(b, jb); git(b, 'commit', '-qam', 'rework');
  const f = found(b)[0];
  assert.equal(f.to ?? null, null);
  assert.doesNotMatch(describe(f), /renamed/);
  // Removed with nothing in its place.
  const c = project();
  const jc = pkg(c); delete jc.scripts['db:migrate']; save(c, jc); git(c, 'commit', '-qam', 'drop');
  assert.equal(found(c)[0].to ?? null, null);
  assert.match(describe(found(c)[0]), /`npm run db:migrate` was removed — package\.json has no such script\.$/);
});

test('the session start names the replacement and says not to run the old name, even to check', () => {
  const root = project();
  rename(root, 'db:migrate', 'db:up');
  const out = ctxOf(session(root).first);
  assert.match(out, /`npm run db:migrate` was removed.*renamed to `npm run db:up`/);
  assert.match(out, /not even to check/i);
  assert.match(out, /Rewrite each of these lines in place/i);
});

test('a command that fails because its script is gone points at the line that names it, and at the new name', () => {
  const root = project();
  rename(root, 'db:migrate', 'db:up');
  const s = session(root);
  s.prompt('Apply the pending migrations.');
  const out = ctxOf(s.fail('npm run db:migrate', 'Exit code 1\nnpm error Missing script: "db:migrate"'));
  assert.match(out, /CLAUDE\.md line 9 still recommends it/);
  assert.match(out, /renamed to `npm run db:up`/);
  // pnpm says it another way; a script that exists and fails for its own reasons is nobody's business here.
  const pn = ctxOf(s.fail('pnpm run db:migrate', 'Exit code 1\n ERR_PNPM_NO_SCRIPT  Missing script: db:migrate'));
  assert.match(pn, /still recommends it/);
  assert.equal(s.fail('npm run db:up', 'Exit code 1\nconnection refused'), null);
  assert.equal(s.fail('npm run nothere', 'Exit code 1\nnpm error Missing script: "nothere"'), null, 'no line recommends it: nothing to correct');
});
