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
  // A redirection glued to its file, and an --option=path, reach the repo of the path.
  assert.deepEqual(parts('echo x >../submodule-b/src/billing/invoice.js', w.a), [[A, 'echo x >../submodule-b/src/billing/invoice.js'], [B, 'echo x >src/billing/invoice.js']]);
  assert.deepEqual(parts('echo x 2>>../submodule-b/log.txt', w.a).map((p) => p[0]), [A, B]);
  assert.deepEqual(parts('tool --out=../submodule-b/src/x.js', w.a).map((p) => p[0]), [A, B]);
  // bash -c runs its command here, split like any other line.
  assert.deepEqual(parts("bash -c 'cd packages/submodule-c && npm run reset'", w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('sh -c "npm --prefix packages/submodule-c run reset"', w.main), [[C, 'npm run reset']]);
});

test('route: a folder changed in one subshell, or left again, does not carry over to the next command', () => {
  const both = [[B, 'npm run reset'], [C, 'npm run reset']];
  assert.deepEqual(parts('(cd packages/submodule-b && npm run reset) && (cd packages/submodule-c && npm run reset)', w.main), both);
  assert.deepEqual(parts(`cd ${w.main}/packages; (cd submodule-b && npm run reset) && (cd submodule-c && npm run reset); ls`, w.main).slice(0, 2), both);
  assert.deepEqual(parts('((cd packages/submodule-b && npm run reset); (cd packages/submodule-c && npm run reset)); npm test', w.main), [...both, ['main', 'npm test']]);
  assert.deepEqual(parts('(cd packages && (cd submodule-b && npm run reset) && (cd submodule-c && npm run reset) && npm test)', w.main), [...both, ['main/packages', 'npm test']]);
  assert.deepEqual(parts('cd packages/submodule-b && npm run reset && cd - && cd packages/submodule-c && npm run reset', w.main), both);
  assert.deepEqual(parts('pushd packages/submodule-b && npm run reset && popd && pushd packages/submodule-c && npm run reset', w.main), both);
  assert.deepEqual(parts('cd -- packages/submodule-c && npm run reset', w.main), [both[1]]);
});

test('route: a command run in every package, or in a folder only known at run time, is a part in every repo reached', () => {
  const all = ['main', A, B, C];
  assert.deepEqual(parts('pnpm -r reset', w.main), all.map((d) => [d, 'pnpm reset']));
  assert.deepEqual(parts('pnpm --recursive run reset', w.main), all.map((d) => [d, 'pnpm run reset']));
  assert.deepEqual(parts('npm run reset --workspaces', w.main), all.map((d) => [d, 'npm run reset']));
  assert.deepEqual(parts('npm run reset -ws', w.main), all.map((d) => [d, 'npm run reset']));
  assert.deepEqual(parts('npm run reset -w @acme/submodule-c', w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('npm run reset --workspace=@acme/submodule-c', w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('yarn workspaces foreach -A run reset', w.main), all.map((d) => [d, 'yarn run reset']));
  assert.deepEqual(parts('pnpm --filter "./packages/**" reset', w.main), all.map((d) => [d, 'pnpm reset']));
  assert.deepEqual(parts('turbo run reset', w.main), all.map((d) => [d, 'npm run reset']));
  assert.deepEqual(parts('turbo reset --filter=@acme/submodule-c', w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('cd $DIR && npm run reset', w.main), all.map((d) => [d, 'npm run reset']));
  assert.deepEqual(parts('cd "$(git rev-parse --show-toplevel)/packages/submodule-c" && cd scripts && npm run reset', w.main), [['main', 'git rev-parse --show-toplevel'], ...all.map((d) => [d, 'npm run reset'])]);
  assert.deepEqual(parts('cd packages/* && npm run reset', w.main), all.map((d) => [d, 'npm run reset']));
  assert.deepEqual(parts('npm --prefix $D run reset', w.main), all.map((d) => [d, 'npm run reset']));
  assert.deepEqual(parts('git -C "$D" clean -fdx', w.main), all.map((d) => [d, 'git clean -fdx']));
  assert.deepEqual(parts(`cd $D && cd ${w.main} && npm test`, w.main), [['main', 'npm test']], 'an absolute folder is known again');
  assert.deepEqual(parts('pnpm -r reset', w.a).map((p) => p[0]).sort(), [...all].sort(), 'from a submodule too');
  // bash -lc and other flag clusters with c; yarn v1, lerna, nx; turbo with several tasks.
  assert.deepEqual(parts("bash -lc 'npm --prefix packages/submodule-c run reset'", w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts("zsh -ec 'cd packages/submodule-c && npm run reset'", w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('yarn workspaces run reset', w.main), all.map((d) => [d, 'yarn run reset']));
  assert.deepEqual(parts('lerna run reset', w.main), all.map((d) => [d, 'npm run reset']));
  assert.deepEqual(parts('lerna run reset --scope @acme/submodule-c', w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('nx run-many -t lint,reset', w.main), [...all.map((d) => [d, 'npm run reset']), ...all.map((d) => [d, 'npm run lint'])]);
  assert.deepEqual(parts('nx run @acme/submodule-c:reset', w.main), [[C, 'npm run reset']]);
  assert.deepEqual(parts('turbo run build reset', w.main), [...all.map((d) => [d, 'npm run reset']), ...all.map((d) => [d, 'npm run build'])]);
  assert.deepEqual(parts('turbo run build reset --filter=@acme/submodule-c', w.main), [[C, 'npm run reset'], [C, 'npm run build']]);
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
  assert.match(appliesLine(split), /^Applies in: submodule-a, submodule-b \(kept in shared\); submodule-c \(kept in restricted, which will show it was said in main\)\./);
  // An orchestrator no room lists: provenance only.
  assert.deepEqual(where(plan(w.orchestrator, 'submodule-a')), ['shared:submodule-a@example.invalid/acme/orchestrator']);
  // all: every repo of the room that lists this one.
  assert.deepEqual(where(plan(w.main, 'all')), ['shared:*@main']);
  assert.ok(plan(w.orchestrator, 'all').error, 'all needs a room that lists this repo');
});

test('route: a repo no readable room lists is left out and said; only unknown names are refused', () => {
  const p = plan(w.main, 'submodule-b,frontend');
  assert.deepEqual(p.left, ['frontend']);
  assert.match(appliesLine(p), /Left out: frontend \(no shared space you can read lists it\)/);
  const none = plan(w.main, 'frontend');
  assert.match(none.error, /no shared space this machine reads lists frontend\. The repos they list: .*submodule-b/);
});

test('route: two rooms that list the same repos: the narrower wins, a real tie is refused, --room and an earlier pick decide', () => {
  const also = path.join(w.base, 'rooms', 'also');
  fs.mkdirSync(path.join(also, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(also, 'repos.json'), JSON.stringify({ version: 1, name: 'also', repos: { 'submodule-b': { match: ['example.invalid/acme/submodule-b'] } } }));
  const env = { SUTARTA_SHARED: `${w.shared} ${w.restricted} ${also}` };
  const p = (spec, more = {}) => planRooms({ data: tmpdir(), env, project: project(w.a), spec: parseRepos(spec), ...more });
  assert.deepEqual(where(p('submodule-b')), ['also:submodule-b@example.invalid/acme/submodule-a'], 'the narrower room (a strict subset) wins');
  assert.deepEqual(where(p('submodule-b', { pick: { 'submodule-b': 'shared' } })), ['also:submodule-b@example.invalid/acme/submodule-a'], 'a pick settles only a real tie: the narrower room still wins');
  fs.writeFileSync(path.join(also, 'repos.json'), JSON.stringify({ version: 1, name: 'also', repos: { 'submodule-b': { match: ['example.invalid/acme/submodule-b'] }, backend: { match: ['example.invalid/acme/backend'] }, x: { match: ['example.invalid/acme/x'] }, y: { match: ['example.invalid/acme/y'] } } }));
  const tie = p('submodule-b');
  assert.ok(tie.tie);
  assert.match(tie.error, /more than one shared space lists submodule-b: (shared, also|also, shared)\. Ask the person which/);
  assert.deepEqual(where(p('submodule-b', { room: 'also' })), ['also:submodule-b@example.invalid/acme/submodule-a']);
  assert.deepEqual(where(p('submodule-b', { pick: { 'submodule-b': 'shared' } })), ['shared:submodule-b@submodule-a']);
  assert.match(p('submodule-b', { room: 'restricted' }).error, /--room restricted doesn't list submodule-b/);
  // A split with a tie: --room settles the repos it lists; the others go where they would anyway.
  assert.match(p('submodule-b,submodule-c').error, /more than one shared space lists submodule-b/);
  assert.deepEqual(where(p('submodule-b,submodule-c', { room: 'also' })).sort(), ['also:submodule-b@example.invalid/acme/submodule-a', 'restricted:submodule-c@example.invalid/acme/submodule-a']);
  assert.deepEqual(where(p('submodule-b,submodule-c', { pick: { 'submodule-b': 'shared' } })).sort(), ['restricted:submodule-c@example.invalid/acme/submodule-a', 'shared:submodule-b@submodule-a']);
  assert.match(p('submodule-b,submodule-c', { room: 'nowhere' }).error, /--room nowhere doesn't list/);
  // Two ties: one --room each (given twice, or comma-separated).
  const third = path.join(w.base, 'rooms', 'third');
  fs.mkdirSync(path.join(third, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(third, 'repos.json'), JSON.stringify({ version: 1, name: 'third', repos: { 'submodule-c': { match: ['example.invalid/acme/submodule-c'] } } }));
  const env3 = { SUTARTA_SHARED: `${w.shared} ${w.restricted} ${also} ${third}` };
  const p3 = (spec, more = {}) => planRooms({ data: tmpdir(), env: env3, project: project(w.a), spec: parseRepos(spec), ...more });
  const one = p3('submodule-b,submodule-c', { room: 'also' });
  assert.ok(one.tie);
  assert.match(one.error, /more than one shared space lists submodule-c: restricted, third|--room also doesn't list submodule-c; the rooms that do: restricted, third \(give --room once for each tie\)/);
  assert.deepEqual(where(p3('submodule-b,submodule-c', { room: ['also', 'third'] })).sort(), ['also:submodule-b@example.invalid/acme/submodule-a', 'third:submodule-c@example.invalid/acme/submodule-a']);
  assert.deepEqual(where(p3('submodule-b,submodule-c', { room: 'also,third' })).sort(), ['also:submodule-b@example.invalid/acme/submodule-a', 'third:submodule-c@example.invalid/acme/submodule-a']);
  fs.rmSync(third, { recursive: true, force: true });
  assert.deepEqual(rooms(tmpdir(), env).map((r) => r.name), ['shared', 'restricted', 'also']);
});
