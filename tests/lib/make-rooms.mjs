// Shared memories (rooms) full of memories that have nothing to do with the task at hand, for the
// efficiency scenario (p4): ROOMS bare git repos under DIR, listing REPOS repos between them (the
// project, as "app", in the first), holding MEMORIES memories after years of use (most ended), on
// other repos, plus a few of the project's own about tasks and commands the task doesn't touch.
// Nothing reaches the project's reads: none of its own memories is a hold or a note, and the first
// room (the one listing it) has no active note, so a Read in the project never needs Node. One
// moment rule (before git tag) is split over the first two rooms.
//   node tests/lib/make-rooms.mjs DIR ROOMS REPOS MEMORIES PROJECT_KEY   → prints the SUTARTA_SHARED value
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { serialize } from '../../core/frontmatter.js';

const [dir, rooms, repos, memories, key] = process.argv.slice(2);
const R = Number(rooms), N = Number(repos), M = Number(memories);
const TOPICS = ['invoices, billing', 'image uploads', 'email templates', 'feature flags', 'search index', 'queue workers', 'webhooks', 'payment provider'];
const git = (cwd, ...a) => execFileSync('git', ['-c', 'core.fsmonitor=false', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd, stdio: 'ignore' });

function memory(i, repo, own, firstRoom) {
  const kinds = own ? ['task', 'moment', 'block'] : ['hold', 'task', 'moment', 'block', 'note'];
  const kind = kinds[i % kinds.length];
  const ended = !own && (Math.floor(i / 5) % 10 < 8 || (firstRoom && kind === 'note'));
  const d = new Date(Date.UTC(2023, 0, 1) + i * 3600e3).toISOString();
  const id = `${d.slice(0, 10).replace(/-/g, '')}-${(i >>> 0).toString(16).padStart(8, '0')}`;
  const meta = { format: 1, id, status: ended ? 'ended' : 'active', audience: 'team', recorded_at: d, kind, decided_by: ['Ana'], said_at: d.slice(0, 10), recorded_by: 'Ana', why: 'a reason someone gave', repo };
  if (kind === 'hold') Object.assign(meta, { until: 'the review is done', paths: [own ? 'docs/legal/**' : `area${i % 50}/**`] });
  if (kind === 'task') meta.task = own ? 'quarterly invoice export' : `task ${i % 30}`;
  if (kind === 'moment') Object.assign(meta, { before: 'git tag', run: `make check${i % 7}` });
  if (kind === 'block') Object.assign(meta, { run: [`make wipe${i}`], paths: [], state: 'active' });
  if (kind === 'note') meta.about = TOPICS[Math.floor(i / 50) % TOPICS.length];
  if (ended) Object.assign(meta, { ended_at: d, ended_by: 'Ana', ended_why: 'done' });
  return { id, text: serialize(meta, `Rule number ${i}: something the team agreed, in one sentence of about this length.`) };
}

const urls = [];
let i = 0;
for (let r = 0; r < R; r++) {
  const bare = path.join(dir, `room-${r + 1}.git`), work = path.join(dir, `room-${r + 1}-work`);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  execFileSync('git', ['-c', 'core.fsmonitor=false', 'clone', '-q', bare, work], { stdio: 'ignore' });
  const names = Array.from({ length: Math.ceil(N / R) }, (_, k) => `repo-${r + 1}-${k + 1}`);
  const list = Object.fromEntries(names.map((n) => [n, { match: [`example.invalid/acme/${n}`] }]));
  if (r === 0) { delete list[names[0]]; list.app = { match: [key] }; }
  fs.writeFileSync(path.join(work, 'repos.json'), JSON.stringify({ version: 1, name: `room-${r + 1}`, repos: list }, null, 2));
  fs.mkdirSync(path.join(work, 'memories'));
  const share = Math.round(M / R);
  for (let k = 0; k < share; k++, i++) {
    const own = r === 0 && k < 20;
    const m = memory(i, own ? 'app' : names[1 + (k % (names.length - 1))], own, r === 0);
    fs.writeFileSync(path.join(work, 'memories', `${m.id}.md`), m.text);
  }
  // One rule split over the first two rooms (a group, no part ended): every session start looks for
  // an ended part of it.
  if (r < 2 && R > 1) {
    const d = '2026-11-01T09:00:00.000Z';
    const meta = { format: 1, id: `20261101-5b11700${r + 1}`, status: 'active', audience: 'team', recorded_at: d, kind: 'moment', decided_by: ['Ana'], said_at: d.slice(0, 10), recorded_by: 'Ana', why: 'a reason someone gave',
      repo: r === 0 ? 'app' : key, repos: [r === 0 ? 'app' : names[1]], group: '5b117000', before: 'git tag', run: 'make release-check' };
    fs.writeFileSync(path.join(work, 'memories', `${meta.id}.md`), serialize(meta, 'Before tagging a release, run the release check.'));
  }
  git(work, 'add', '-A'); git(work, 'commit', '-qm', 'years of memories'); git(work, 'push', '-q', 'origin', 'HEAD:main');
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  urls.push(`file://${bare}`);
}
process.stdout.write(urls.join(' '));
