// sutarta list, in the repo where a decision for other repos was said: which of them it hasn't reached yet.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { contract, ok, git, put } from './drivers.mjs';

const repo = (host, name) => { const root = host.project(); git(root, 'remote', 'add', 'origin', `https://example.invalid/acme/${name}.git`); return root; };
const space = (repos) => { const d = tmpdir(); put(d, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos })); return d; };
const named = (...names) => Object.fromEntries(names.map((n) => [n, { match: [`example.invalid/acme/${n}`] }]));
const within = (host, dir, name) => { const s = host.session(repo(host, name), { env: { SUTARTA_SHARED: dir } }); s.says('The API moves to /api/v2. The others need to follow.'); return s; };
const place = (s, repos, ...more) => ok(s.sutarta('place', '--kind', 'decision', '--text', 'The API moves to /api/v2', '--who', 'Ana', '--why', 'none', '--repos', repos, ...more));
const list = (s, ...more) => ok(s.sutarta('list', ...more)).stdout;
/** As another repo notes it in the space when it has put the line in its files, or declined it. */
function answers(dir, what) {
  const [f] = fs.readdirSync(path.join(dir, 'memories')).filter((x) => x.endsWith('.md')).map((x) => path.join(dir, 'memories', x));
  fs.writeFileSync(`${f}.new`, fs.readFileSync(f, 'utf8').replace(/^(?:placed|declined): .*\n/gm, '').replace(/^pending: /m, (m) => `${Object.entries(what).map(([k, v]) => `${k}: ${JSON.stringify(v)}\n`).join('')}${m}`));
  fs.renameSync(`${f}.new`, f); // as sutarta and git write it: an edit in place is noticed only at the next session's start
}
const YES = { by: 'Ben', date: '2026-12-01' }, NO = { ...YES, words: 'not here' };

contract('a decision for other repos is listed where it was said, until each of them has it or declined it', (host) => {
  const dir = space(named('api', 'web', 'docs', 'admin')), s = within(host, dir, 'api');
  place(s, 'web,docs,admin');
  assert.match(list(s), /Said here for other repos .*\n {2}\S+ {2}decision {2}.*Ana.*\n {4}The API moves to \/api\/v2\n {4}not there yet: web, docs, admin\n/);
  answers(dir, { placed: { web: YES }, declined: { admin: NO } });
  assert.match(list(s), /not there yet: docs; there: web; declined: admin\n/);
  assert.match(list(s, '--kind', 'decision'), /not there yet: docs;/);
  assert.doesNotMatch(list(s, '--kind', 'hold'), /not there yet/);
  assert.doesNotMatch(list(within(host, dir, 'web')), /Said here for other repos/, 'it was said in api');
  answers(dir, { placed: { web: YES, docs: YES }, declined: { admin: NO } });
  assert.doesNotMatch(list(s), /Said here for other repos/, 'nothing is waiting');
  assert.match(list(s, '--all'), /there: web, docs; declined: admin\n/);
});

contract('one for every repo waits for each that the space lists by name, but not for the one it was said in', (host) => {
  const dir = space({ ...named('api', 'web', 'docs'), others: { match: ['example.invalid/acme/*'] } }), s = within(host, dir, 'api');
  place(s, 'all', '--where', 'all');
  answers(dir, { placed: { web: YES } });
  assert.match(list(s), /not there yet: docs; there: web\n/);
});
