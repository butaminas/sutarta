// Rules apply in the repo a file or command reaches, whatever repo the session is in: through a
// submodule path, a sibling's ../ path, a pnpm link, an orchestrator repo's link to a checkout, and
// every spelling of a command that runs in another repo. Real git repos, folder rooms, no model.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { session, denied, ctxOf, reasonOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace } from '../../lib/workspace.mjs';
import { serialize } from '../../../core/frontmatter.js';

let n = 0;
// A memory written into a folder room as another machine would have written it.
function put(room, meta, body) {
  const id = `20261201-${String(++n).padStart(8, '0')}`;
  const full = { format: 1, id, status: 'active', audience: 'team', decided_by: ['Ana'], recorded_by: 'Ana', said_at: '2026-12-01', recorded_at: '2026-12-01T09:00:00Z', ...meta };
  fs.writeFileSync(path.join(room, 'memories', `${id}.md`), serialize(full, body));
  return id;
}
const edit = (s, file) => s.pre('Edit', { file_path: file, old_string: 'x', new_string: 'y' });
const bash = (s, command) => s.pre('Bash', { command });

test('routing: a hold kept for submodule-b stops its billing code by every path, in every session, and nothing else', () => {
  const w = workspace();
  put(w.shared, { kind: 'hold', repo: 'submodule-a', repos: ['submodule-b'], paths: ['submodule-b:src/billing/**'], until: 'the audit is done' }, 'Nobody touches the billing code in submodule-b');
  const data = tmpdir();
  const a = session(w.a, data, w.env);
  a.prompt('Rename invoiceFor in the billing code.');
  const r = edit(a, path.join(w.a, '../submodule-b/src/billing/invoice.js'));
  assert.ok(denied(r), 'the ../ path from submodule-a');
  assert.match(reasonOf(r), /src\/billing\/invoice\.js \(in submodule-b\) is on hold: .*Nobody touches the billing code/);
  assert.ok(denied(edit(a, path.join(w.a, 'node_modules/@acme/submodule-b/src/billing/invoice.js'))), 'the pnpm link');
  assert.ok(!denied(edit(a, path.join(w.a, '../submodule-b/src/user/profile.js'))), 'another folder of submodule-b');
  assert.ok(!denied(edit(a, path.join(w.a, 'src/billing/invoice.js'))), "submodule-a's own billing code: not held");
  assert.ok(denied(bash(a, 'sed -i s/invoiceFor/buildInvoice/ ../submodule-b/src/billing/invoice.js')), 'a shell write by the ../ path');
  assert.ok(denied(bash(a, 'cd ../submodule-b && rm src/billing/invoice.js')), 'a shell write after cd');
  const m = session(w.main, data, w.env);
  m.prompt('Tidy up.');
  assert.ok(denied(edit(m, path.join(w.main, 'packages/submodule-b/src/billing/invoice.js'))), 'the submodule path from main');
  assert.ok(!denied(edit(m, path.join(w.main, 'README.md'))));
  const b = session(w.b, data, w.env);
  b.prompt('Tidy up.');
  assert.ok(denied(edit(b, path.join(w.b, 'src/billing/invoice.js'))), 'in submodule-b itself');
  // A read through the link brings it up, without stopping it.
  const read = a.pre('Read', { file_path: path.join(w.a, '../submodule-b/src/billing/invoice.js') });
  assert.ok(!denied(read));
  assert.match(ctxOf(read), /on hold/);
});

test('routing: a block kept for submodule-c stops every spelling of its reset, from main, from submodule-a and in submodule-c; submodule-b resets', () => {
  const w = workspace();
  put(w.restricted, { kind: 'block', repo: 'example.invalid/acme/main', repos: ['submodule-c'], run: ['npm run reset'], paths: [], state: 'active', breaches: 2 }, 'Never run the reset script in submodule-c');
  const data = tmpdir();
  const main = session(w.main, data, w.env);
  main.prompt('Reset things.');
  for (const c of ['npm --prefix packages/submodule-c run reset', 'pnpm --filter @acme/submodule-c reset', 'node packages/submodule-c/scripts/reset.mjs',
    "git submodule foreach 'npm run reset'", '(cd packages/submodule-c && npm run reset); npm test', 'cd packages/submodule-c && npm run reset',
    'git -C packages/submodule-c clean -fdx && npm --prefix packages/submodule-c run reset', 'make -C packages/submodule-c reset && npm --prefix=packages/submodule-c run reset']) {
    const r = bash(main, c);
    assert.ok(denied(r), `from main: ${c}`);
    assert.match(reasonOf(r), /broken before in submodule-c/);
  }
  assert.ok(!denied(bash(main, 'npm --prefix packages/submodule-b run reset')), "submodule-b's reset");
  assert.ok(!denied(bash(main, 'npm test')));
  const a = session(w.a, data, w.env);
  a.prompt('Reset things.');
  for (const c of ['npm --prefix ../submodule-c run reset', 'node ../submodule-c/scripts/reset.mjs', 'node node_modules/@acme/submodule-c/scripts/reset.mjs']) assert.ok(denied(bash(a, c)), `from submodule-a: ${c}`);
  assert.ok(!denied(bash(a, 'npm run reset')), "submodule-a's own reset");
  const c = session(w.c, data, w.env);
  c.prompt('Reset.');
  assert.ok(denied(bash(c, 'npm run reset')));
});

test('routing: an orchestrator repo: a rule for a linked repo is kept with the orchestrator as provenance, and applies there and through the link', () => {
  const w = workspace();
  // Said in the orchestrator; no room lists it, so it is the rule's provenance (its key), not where it applies.
  put(w.shared, { kind: 'hold', repo: 'example.invalid/acme/orchestrator', repos: ['submodule-a'], paths: ['submodule-a:src/billing/**'], until: 'backend ships v2' }, 'submodule-a must not change its billing calls, because backend changes the invoice API');
  const data = tmpdir();
  const o = session(w.orchestrator, data, w.env);
  o.prompt('Run the agents.');
  const r = edit(o, path.join(w.orchestrator, 'submodule-a/src/billing/invoice.js'));
  assert.ok(denied(r), 'through the link, from the orchestrator');
  assert.match(reasonOf(r), /\(in submodule-a\) is on hold/);
  assert.ok(denied(bash(o, 'cd submodule-a && rm src/billing/invoice.js')), 'a shell write through the link');
  assert.ok(!denied(edit(o, path.join(w.orchestrator, 'notes/plan.md'))), "the orchestrator's own files");
  assert.ok(!denied(edit(o, path.join(w.orchestrator, 'submodule-b/src/billing/invoice.js'))), 'another linked repo');
  const a = session(w.a, data, w.env);
  a.prompt('Fix the invoice.');
  assert.ok(denied(edit(a, path.join(w.a, 'src/billing/invoice.js'))), 'in a session opened in submodule-a');
  // A hold in the orchestrator's own memory on its path "submodule-a/**" is the orchestrator's: a file
  // reached through the link is submodule-a's, so it doesn't apply there.
  const own = o.sutarta('remember', '--kind', 'hold', '--text', 'Leave the links alone', '--who', 'me', '--why', 'none', '--until', 'Friday', '--paths', 'scripts/**');
  assert.equal(own.status, 0, own.stderr);
  assert.ok(denied(edit(o, path.join(w.orchestrator, 'scripts/run-agents.sh'))));
});

test('routing: a note kept for submodule-b comes up on a read there from a parent session, not elsewhere', () => {
  const w = workspace();
  put(w.shared, { kind: 'note', repo: 'backend', about: 'invoice numbering', files: ['submodule-b:src/billing/**'] }, 'Invoice numbers now come from the backend; never make them up in the client.');
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  m.prompt('Look at the code.');
  assert.match(ctxOf(m.pre('Read', { file_path: path.join(w.main, 'packages/submodule-b/src/billing/invoice.js') })), /Invoice numbers now come from the backend/);
  const m2 = session(w.main, data, w.env);
  m2.prompt('Look at the code.');
  assert.doesNotMatch(ctxOf(m2.pre('Read', { file_path: path.join(w.main, 'packages/submodule-a/src/billing/invoice.js') })), /Invoice numbers/);
});

test('routing: the orchestrator is told the repos it reaches through its links, and reads through a link of a held folder reach the hooks', () => {
  const w = workspace();
  put(w.shared, { kind: 'hold', repo: 'example.invalid/acme/orchestrator', repos: ['submodule-a'], paths: ['submodule-a:src/billing/**'], until: 'Friday' }, 'Leave the billing calls of submodule-a alone');
  const data = tmpdir();
  const o = session(w.orchestrator, data, w.env);
  const start = ctxOf(o.first);
  assert.match(start, /no shared memory lists this repo/);
  assert.match(start, /Repos you reach, by shared memory: shared: backend, submodule-a, submodule-b\./);
  assert.match(start, /--repos <names>/);
  assert.ok(start.length < 700, `start line ${start.length} characters`);
  // The session's hot file names the held folder by the link's path, so the runner sends that read to Node.
  const r = o.pre('Read', { file_path: path.join(w.orchestrator, 'submodule-a/src/billing/invoice.js') });
  assert.match(ctxOf(r), /\(in submodule-a\) is on hold/);
  assert.equal(o.pre('Read', { file_path: path.join(w.orchestrator, 'submodule-a/src/user/profile.js') }), null, 'elsewhere: no Node');
  // A prompt naming the held code gets the rule, though it is submodule-a's.
  assert.match(ctxOf(o.prompt('Change the billing invoice code in submodule-a.')), /src\/billing\/\*\* \(in submodule-a\) is on hold/);
  // On a message meant to last, the repos' descriptions come too, for mapping the person's words.
  assert.match(ctxOf(o.prompt('From now on, never change the user profile pages without asking Ana.')), /the repos you reach, for --repos: .*submodule-b \(shared\): billing and user profiles/);
});

test('routing: in main, the start line lists the repos by room; a repo in no readable room is named by its folder, its room never', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, { SUTARTA_SHARED: w.shared });
  const start = ctxOf(m.first);
  assert.match(start, /kept in shared \(a folder every agent on this machine reads;/);
  assert.match(start, /Repos you reach, by shared memory: shared: main \(this repo\), submodule-a, submodule-b\./);
  assert.match(start, /In no shared memory you can read: submodule-c \(/);
  assert.doesNotMatch(start, /restricted/);
});
