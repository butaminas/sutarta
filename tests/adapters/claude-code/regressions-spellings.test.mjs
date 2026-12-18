// The two gaps found while recording the README sessions (0.2.7): a block's command reached through a
// package option in the same repo, and a ; or & inside a rule's quoted text.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { project, session, denied, write } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { sutartaSafe, asksFirst } from '../../../core/guards.js';

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
function monorepo() {
  const root = project();
  write(root, 'package.json', JSON.stringify({ name: 'webshop', private: true, workspaces: ['packages/*'] }));
  for (const p of ['api', 'web']) {
    write(root, `packages/${p}/package.json`, JSON.stringify({ name: `@webshop/${p}`, scripts: { reset: 'node scripts/reset.js', build: 'node scripts/build.js' } }));
    write(root, `packages/${p}/scripts/reset.js`, '');
    write(root, `packages/${p}/scripts/build.js`, '');
  }
  return root;
}
function blocked(run, { root = monorepo(), from = root } = {}) {
  const data = tmpdir();
  const s = session(root, data);
  ok(s.sutarta('remember', '--kind', 'block', '--text', "Don't run the reset script", '--who', 'Ana', '--why', 'it wipes the local database', '--run', run, '--written', 'CLAUDE.md'));
  const t = session(root, data);
  t.prompt('Reset the api.');
  return (command) => denied(t.pre('Bash', { command, ...(from === root ? {} : { cwd: from }) }));
}
const TO_API = [
  'npm --prefix packages/api run reset',
  'npm --prefix=packages/api run reset',
  'npm -C packages/api run reset',
  'npm run reset --prefix packages/api',
  'npm run reset -w @webshop/api',
  'npm -w @webshop/api run reset',
  'npm --workspace=@webshop/api run reset',
  'pnpm --dir packages/api reset',
  'pnpm --filter @webshop/api reset',
  'pnpm --filter=@webshop/api run reset',
  'pnpm -F @webshop/api reset',
  'yarn --cwd packages/api reset',
  'yarn workspace @webshop/api reset',
  'cd packages && npm --prefix api run reset',
  'npm test; npm --prefix packages/api run reset',
  'bash -c "npm --prefix packages/api run reset"',
];
const HARMLESS = ['npm --prefix packages/api run build', 'pnpm --filter @webshop/api build', 'npm --prefix packages/api install', 'git log -- packages/api/scripts/reset.js', 'cat packages/api/scripts/reset.js'];

test('a block on a package script stops it through every package option of the same repo', () => {
  const hits = blocked('npm run reset');
  for (const c of TO_API) assert.ok(hits(c), c);
  for (const c of HARMLESS) assert.ok(!hits(c), c);
});

test('a block that names a package covers that package, not its neighbour', () => {
  for (const run of ['npm --prefix packages/api run reset', 'pnpm --filter @webshop/api reset', 'cd packages/api && npm run reset']) {
    const hits = blocked(run);
    for (const c of TO_API) assert.ok(hits(c), `${run} / ${c}`);
    for (const c of HARMLESS) assert.ok(!hits(c), `${run} / ${c}`);
  }
  const hits = blocked('npm --prefix packages/api run reset');
  for (const c of ['npm --prefix packages/web run reset', 'pnpm --filter @webshop/web reset', 'yarn --cwd packages/web reset']) assert.ok(!hits(c), c);
  assert.ok(hits('pnpm -r reset'), 'every package is this one too');
});

test('a block on a script file stops it from any folder, and through the package script that runs it', () => {
  const hits = blocked('node packages/api/scripts/reset.js');
  for (const c of ['node packages/api/scripts/reset.js', 'cd packages && node api/scripts/reset.js', 'cd packages/api && node scripts/reset.js', 'npm --prefix packages/api run reset', 'pnpm --filter @webshop/api reset']) assert.ok(hits(c), c);
  for (const c of ['npm --prefix packages/web run reset', 'cd packages/web && node scripts/reset.js', ...HARMLESS]) assert.ok(!hits(c), c);
});

test('a watched block broken through a package option becomes active', () => {
  const root = monorepo(), data = tmpdir();
  const s = session(root, data);
  ok(s.sutarta('remember', '--kind', 'block', '--text', "Don't run the reset script", '--who', 'Ana', '--why', 'none', '--run', 'npm run reset'));
  const t = session(root, data);
  const command = 'npm --prefix packages/api run reset';
  t.prompt('Reset the api.');
  assert.ok(denied(t.pre('Bash', { command })), 'held back once');
  assert.ok(!denied(t.pre('Bash', { command })), 'run anyway');
  t.post('Bash', { command });
  t.prompt('Again.');
  assert.ok(denied(t.pre('Bash', { command })));
  assert.ok(denied(t.pre('Bash', { command })), 'now blocked');
});

const allowed = (o) => o?.hookSpecificOutput?.permissionDecision === 'allow';
const rule = (text) => `sutarta remember --kind task --text ${text} --who Ana --why none --task "cut a release"`;

test('a ; or & inside quotes is text: the sutarta command is approved without a prompt', () => {
  const s = session(project(), tmpdir());
  s.prompt('From now on tag every release.');
  for (const t of ['"Tag first; then push"', "'Tag first; then push'", '"Tag & push"', "'Build && test | log'", '"Keep a < b and c > d (both)"', '"Say \\"tag\\"; then push"', "'Don'\\''t push; tag'"]) {
    assert.ok(sutartaSafe(rule(t)), t);
    assert.ok(allowed(s.pre('Bash', { command: rule(t) })), t);
  }
});

test('the safe approval is no wider than that', () => {
  const s = session(project(), tmpdir());
  s.prompt('From now on tag every release.');
  for (const c of [
    `${rule('"Tag"')}; rm -rf x`, `${rule('"Tag"')} && make x`, `${rule('"Tag"')} & make x`, `${rule('"Tag"')} | sh`, `${rule('"Tag"')} > CLAUDE.md`, `${rule('"Tag"')}\nmake x`,
    rule('"Tag $(make x)"'), rule('"Tag `make x`"'), rule('"$HOME"'), rule("$'a\\'; make x'"), rule("'cost $5'"),
    rule('"Tag\\\\"; make x "'), rule('"Tag"\\"; make x; "'), rule("\\'; make x #'"), rule('"Tag'), rule("'Tag; make x"), `${rule('Tag')} \\`,
    "sutarta list *(e:'make x':)", 'sutarta list <(make x)', 'make x; sutarta list "a;b"', 'sutarta doctor "a;b"', 'echo "sutarta list"; make x',
  ]) {
    assert.ok(!sutartaSafe(c), c);
    assert.ok(!allowed(s.pre('Bash', { command: c })), c);
  }
  // Quoting a subcommand or flag never skips confirmation.
  for (const c of ['sutarta end 20261201-aaaaaaaa --why "done; lifted"', 'sutarta move 20261201-aaaaaaaa --to "me"', 'sutarta move 20261201-aaaaaaaa "--to" me', 'sutarta shared "accept" x', "sutarta team 'remove' x",
    "sutarta place --from 20261201-aaaaaaaa '--decline' 'already done'", 'sutarta hook remove', 'sutarta stats off', 'sutarta move 20261201-aaaaaaaa --to team']) {
    assert.ok(asksFirst(c), c);
    assert.equal(s.pre('Bash', { command: c })?.hookSpecificOutput?.permissionDecision, 'ask', c);
  }
  assert.ok(!asksFirst('sutarta list "end"'));
});
