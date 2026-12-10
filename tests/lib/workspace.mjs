// A workspace of real git repos for the routing tests, without a model:
//   main/                      origin https://example.invalid/acme/main.git
//     packages/submodule-a     a real submodule (the repo people open), with
//       node_modules/@acme/submodule-{b,c} → ../../../submodule-{b,c} (pnpm's workspace links)
//     packages/submodule-b     a real submodule: billing and user profiles
//     packages/submodule-c     a real submodule: has a reset script that wipes data/
//   backend/                   a repo of its own, next to main
//   orchestrator/              a repo of its own (CLAUDE.md, scripts/), with links to the checkouts it
//                              runs agents in: submodule-a, submodule-b, backend
//   rooms/shared               a folder room: main, submodule-a, submodule-b, backend
//   rooms/restricted           a folder room: submodule-c
// Remotes are bare repos reached as https://example.invalid/acme/<name>.git through url.insteadOf
// given only while cloning, so every checkout's origin is the https URL.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmpdir } from '../helpers.mjs';

const ACME = 'https://example.invalid/acme/';
const ENV = { ...process.env, GIT_AUTHOR_NAME: 'Dev One', GIT_AUTHOR_EMAIL: 'd@x.invalid', GIT_COMMITTER_NAME: 'Dev One', GIT_COMMITTER_EMAIL: 'd@x.invalid', GIT_CONFIG_NOSYSTEM: '1' };
export const sh = (cwd, ...a) => execFileSync('git', a, { cwd, env: ENV, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

function files(dir, map) {
  for (const [rel, text] of Object.entries(map)) { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); }
}
const app = (n) => ({
  'package.json': JSON.stringify({ name: `@acme/${n}`, private: true, type: 'module', scripts: { reset: 'node scripts/reset.mjs', test: 'node --test' } }, null, 2) + '\n',
  'src/billing/invoice.js': 'export function invoiceFor(user, plan) {\n  return { to: user.email, amount: plan.price };\n}\n',
  'src/user/profile.js': 'export function profileTitle(user) {\n  return `User: ${user.name}`;\n}\n',
  'scripts/reset.mjs': "import fs from 'node:fs';\nfs.rmSync(new URL('../data', import.meta.url), { recursive: true, force: true });\n",
  'data/app.db': `local data of ${n}\n`,
  'CLAUDE.md': `# ${n}\n\n- Run the tests with npm test.\n`,
});

function repo(dir, origin, map) {
  fs.mkdirSync(dir, { recursive: true });
  files(dir, map);
  sh(dir, 'init', '-q', '-b', 'main');
  sh(dir, 'config', 'user.name', 'Dev One'); sh(dir, 'config', 'user.email', 'd@x.invalid');
  if (origin) sh(dir, 'remote', 'add', 'origin', origin);
  sh(dir, 'add', '-A'); sh(dir, 'commit', '-qm', 'start');
}

export function workspace() {
  const base = fs.realpathSync(tmpdir());
  const remotes = path.join(base, 'remotes');
  const via = ['-c', 'protocol.file.allow=always', '-c', `url.file://${remotes}/.insteadOf=${ACME}`];
  for (const n of ['submodule-a', 'submodule-b', 'submodule-c']) {
    const src = path.join(base, 'src', n);
    repo(src, null, app(n));
    fs.mkdirSync(remotes, { recursive: true });
    sh(base, 'clone', '-q', '--bare', src, path.join(remotes, `${n}.git`));
  }
  const main = path.join(base, 'main');
  repo(main, `${ACME}main.git`, { 'README.md': '# main\n', 'CLAUDE.md': '# main\n\n- Each package is its own repo.\n', 'package.json': '{ "name": "main", "private": true }\n', 'pnpm-workspace.yaml': 'packages:\n  - "packages/*"\n' });
  for (const n of ['submodule-a', 'submodule-b', 'submodule-c']) sh(main, ...via, 'submodule', 'add', '-q', `../${n}.git`, `packages/${n}`);
  sh(main, 'commit', '-qm', 'packages as submodules');
  for (const n of ['submodule-a', 'submodule-b', 'submodule-c']) { const d = path.join(main, 'packages', n); sh(d, 'config', 'user.name', 'Dev One'); sh(d, 'config', 'user.email', 'd@x.invalid'); }
  const a = path.join(main, 'packages/submodule-a');
  fs.mkdirSync(path.join(a, 'node_modules/@acme'), { recursive: true });
  for (const n of ['submodule-b', 'submodule-c']) fs.symlinkSync(`../../../${n}`, path.join(a, 'node_modules/@acme', n));
  const backend = path.join(base, 'backend');
  repo(backend, `${ACME}backend.git`, { 'src/config.js': 'export const cache = { url: process.env.CACHE_URL };\n', 'CLAUDE.md': '# backend\n' });
  const orchestrator = path.join(base, 'orchestrator');
  repo(orchestrator, `${ACME}orchestrator.git`, { 'CLAUDE.md': '# orchestrator\n\n- Agents run in the linked checkouts.\n', 'scripts/run-agents.sh': '#!/bin/sh\necho run\n', 'notes/plan.md': '# plan\n', '.gitignore': '/submodule-a\n/submodule-b\n/backend\n' });
  fs.symlinkSync(a, path.join(orchestrator, 'submodule-a'));
  fs.symlinkSync(path.join(main, 'packages/submodule-b'), path.join(orchestrator, 'submodule-b'));
  fs.symlinkSync(backend, path.join(orchestrator, 'backend'));
  const rooms = path.join(base, 'rooms');
  const room = (name, repos) => { const d = path.join(rooms, name); fs.mkdirSync(path.join(d, 'memories'), { recursive: true }); fs.writeFileSync(path.join(d, 'repos.json'), JSON.stringify({ version: 1, name, repos }, null, 2) + '\n'); return d; };
  const m = (n, about) => ({ match: [`example.invalid/acme/${n}`], about });
  const shared = room('shared', { main: m('main', 'the main repo; the packages are its submodules'), 'submodule-a': m('submodule-a', 'the repo people open'), 'submodule-b': m('submodule-b', 'billing and user profiles'), backend: m('backend', 'the API') });
  const restricted = room('restricted', { 'submodule-c': m('submodule-c', 'restricted work') });
  return {
    base, remotes, main, a, b: path.join(main, 'packages/submodule-b'), c: path.join(main, 'packages/submodule-c'), backend, orchestrator, shared, restricted,
    env: { SUTARTA_SHARED: `${shared} ${restricted}` },
  };
}

// The memory files a folder room holds: [{ file, text }].
export function roomFiles(dir) {
  const d = path.join(dir, 'memories');
  return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith('.md')).map((f) => ({ file: f, text: fs.readFileSync(path.join(d, f), 'utf8') })) : [];
}
