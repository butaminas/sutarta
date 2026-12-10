// What runs where (partsOf), the repos a session reaches (nearby), and where a memory for other repos
// is kept (planRooms), on a workspace of real git repos: submodules, pnpm links, an orchestrator repo
// with links to checkouts, and two folder rooms.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { workspace } from '../lib/workspace.mjs';
import { tmpdir } from '../helpers.mjs';
import { partsOf, nearby, planRooms, parseRepos, appliesLine, rooms } from '../../core/route.js';
import { repoChain } from '../../core/repos.js';

const w = workspace();
const short = (p) => path.relative(w.base, p);
const parts = (line, cwd) => partsOf(line, cwd).map((p) => [short(p.dir), p.text]);
const C = 'main/packages/submodule-c', B = 'main/packages/submodule-b', A = 'main/packages/submodule-a';

test('route: every spelling of a command in another repo is a part there, as typed from its root', () => {
  assert.deepEqual(parts('npm --prefix packages/submodule-c run reset', w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('pnpm --filter @acme/submodule-c reset', w.main), [[C, 'pnpm reset']]);
  assert.deepEqual(parts('pnpm --filter=@acme/submodule-c reset', w.main), [[C, 'pnpm reset']]);
  assert.deepEqual(parts('node packages/submodule-c/scripts/reset.mjs', w.main), [['main', 'node packages/submodule-c/scripts/reset.mjs'], [C, 'node scripts/reset.mjs']]);
  assert.deepEqual(parts("git submodule foreach 'npm run reset'", w.main), [[A, 'npm run reset'], [B, 'npm run reset'], [C, 'npm run reset']]);
  assert.deepEqual(parts('(cd packages/submodule-c && npm run reset); npm test', w.main), [[C, 'npm run reset'], ['main', 'npm test']]);
  assert.deepEqual(parts('cd packages/submodule-c && npm run reset', w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('git -C packages/submodule-c clean -fdx && make -C packages/submodule-c reset', w.main), [[C, 'git clean -fdx'], [C, 'make reset']]);
  assert.deepEqual(parts('npm --prefix ../submodule-c run reset', w.a), [[C, 'npm run reset']]);
  assert.deepEqual(parts('node node_modules/@acme/submodule-c/scripts/reset.mjs', w.a), [[A, 'node node_modules/@acme/submodule-c/scripts/reset.mjs'], [C, 'node scripts/reset.mjs']]);
  assert.deepEqual(parts('sed -i s/a/b/ ../submodule-b/src/billing/invoice.js', w.a), [[A, 'sed -i s/a/b/ ../submodule-b/src/billing/invoice.js'], [B, 'sed -i s/a/b/ src/billing/invoice.js']]);
  // A redirection stays with the line as typed.
  assert.deepEqual(parts('echo hi > notes.txt', w.main), [['main', 'echo hi > notes.txt']]);
});

test('route: a path through a link belongs to the linked repo, never to the repo the link is in', () => {
  assert.deepEqual(repoChain(path.join(w.orchestrator, 'submodule-a/src/billing/invoice.js')).map((f) => short(f.root)), [A, 'main']);
  assert.deepEqual(repoChain(path.join(w.orchestrator, 'notes/plan.md')).map((f) => short(f.root)), ['orchestrator']);
  assert.deepEqual(repoChain(path.join(w.a, 'node_modules/@acme/submodule-b/src/x.js')).map((f) => short(f.root)), [B, 'main']);
});

test('route: the repos a session reaches: its chain, its submodules, and the repos linked into it', () => {
  assert.deepEqual(nearby(w.main).map((f) => short(f.root)), ['main', A, B, C]);
  assert.deepEqual(nearby(w.a).map((f) => short(f.root)), [A, 'main', B, C]);
  const o = nearby(w.orchestrator);
  assert.deepEqual(o.map((f) => short(f.root)), ['orchestrator', 'backend', A, B]);
  assert.equal(short(o.find((f) => f.key.endsWith('/submodule-a')).via), 'orchestrator/submodule-a');
  assert.equal(nearby(w.main, null, 2).length, 2, 'capped');
});

test('route: --repos names: this, all, or names; anything else is refused', () => {
  assert.deepEqual(parseRepos('this'), { names: [], self: true });
  assert.deepEqual(parseRepos('all'), { names: [], all: true });
  assert.deepEqual(parseRepos('Submodule-B, submodule-c,submodule-b'), { names: ['submodule-b', 'submodule-c'], self: false });
  assert.ok(parseRepos('').error);
  assert.ok(parseRepos('a/b').error);
});

const project = (root) => ({ root, origin: `example.invalid/acme/${path.basename(root)}` });
const plan = (from, spec, more = {}) => planRooms({ data: tmpdir(), env: w.env, project: project(from), spec: parseRepos(spec), ...more });
const where = (p) => p.parts.map((x) => `${x.room.name}:${x.names.join('+')}@${x.home}`);

test('route: a memory for other repos goes to the room that lists them all, else one part per room', () => {
  assert.deepEqual(where(plan(w.a, 'submodule-b')), ['shared:submodule-b@submodule-a']);
  // From main about submodule-c: home need not be listed where it goes; it is kept by its key there.
  assert.deepEqual(where(plan(w.main, 'submodule-c')), ['restricted:submodule-c@example.invalid/acme/main']);
  const split = plan(w.main, 'submodule-a,submodule-b,submodule-c');
  assert.deepEqual(where(split), ['shared:submodule-a+submodule-b@main', 'restricted:submodule-c@example.invalid/acme/main']);
  assert.match(appliesLine(split), /^Applies in: submodule-a, submodule-b \(kept in shared\); submodule-c \(kept in restricted\)\./);
  // An orchestrator no room lists: provenance only.
  assert.deepEqual(where(plan(w.orchestrator, 'submodule-a')), ['shared:submodule-a@example.invalid/acme/orchestrator']);
  // all: every repo of the room that lists this one.
  assert.deepEqual(where(plan(w.main, 'all')), ['shared:*@main']);
  assert.ok(plan(w.orchestrator, 'all').error, 'all needs a room that lists this repo');
});

test('route: a repo no readable room lists is left out and said; only unknown names are refused', () => {
  const p = plan(w.main, 'submodule-b,frontend');
  assert.deepEqual(p.left, ['frontend']);
  assert.match(appliesLine(p), /Left out: frontend \(no shared memory you can read lists it\)/);
  const none = plan(w.main, 'frontend');
  assert.match(none.error, /no shared memory this machine reads lists frontend\. The repos they list: .*submodule-b/);
});

test('route: two rooms that list the same repos: the narrower wins, a real tie is refused, --room and an earlier pick decide', () => {
  const also = path.join(w.base, 'rooms', 'also');
  fs.mkdirSync(path.join(also, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(also, 'repos.json'), JSON.stringify({ version: 1, name: 'also', repos: { 'submodule-b': { match: ['example.invalid/acme/submodule-b'] } } }));
  const env = { SUTARTA_SHARED: `${w.shared} ${w.restricted} ${also}` };
  const p = (spec, more = {}) => planRooms({ data: tmpdir(), env, project: project(w.a), spec: parseRepos(spec), ...more });
  assert.deepEqual(where(p('submodule-b')), ['also:submodule-b@example.invalid/acme/submodule-a'], 'the narrower room (a strict subset) wins');
  fs.writeFileSync(path.join(also, 'repos.json'), JSON.stringify({ version: 1, name: 'also', repos: { 'submodule-b': { match: ['example.invalid/acme/submodule-b'] }, backend: { match: ['example.invalid/acme/backend'] }, x: { match: ['example.invalid/acme/x'] }, y: { match: ['example.invalid/acme/y'] } } }));
  const tie = p('submodule-b');
  assert.ok(tie.tie);
  assert.match(tie.error, /more than one shared memory lists submodule-b: (shared, also|also, shared)\. Ask the person which/);
  assert.deepEqual(where(p('submodule-b', { room: 'also' })), ['also:submodule-b@example.invalid/acme/submodule-a']);
  assert.deepEqual(where(p('submodule-b', { pick: { 'submodule-b': 'shared' } })), ['shared:submodule-b@submodule-a']);
  assert.match(p('submodule-b', { room: 'restricted' }).error, /--room restricted doesn't list submodule-b/);
  assert.deepEqual(rooms(tmpdir(), env).map((r) => r.name), ['shared', 'restricted', 'also']);
});
