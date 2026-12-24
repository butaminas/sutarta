// Nobody edits repos.json by hand: "cover all our repos in acme" adds the pattern, and each repo's
// one line (about) is written by the agent, through sutarta, never over a line already there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, ctxOf, git } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const at = (origin) => { const root = project(); git(root, 'remote', 'add', 'origin', origin); return root; };
const said = (t, text) => fs.appendFileSync(t, JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n');
const repos = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'repos.json'), 'utf8')).repos;
const LINE = 'Every repo in example.invalid/acme now shares rules here, including their own holds and blocks, visible to everyone with access to the space.';

test('cover: only an owner the person named; one pattern entry; the exact entry stays and wins', () => {
  const mem = path.join(tmpdir(), 'sutarta-space');
  const t = path.join(tmpdir(), 'said.jsonl');
  const api = session(at('https://example.invalid/acme/api.git'), tmpdir(), { SUTARTA_SHARED: mem, SUTARTA_TRANSCRIPT: t });
  said(t, 'Share rules with the team.');
  assert.equal(api.sutarta('team', 'connect').status, 0);
  assert.deepEqual(repos(mem).api.match, ['example.invalid/acme/api']);

  said(t, 'Cover all my repos.');
  const no = api.bare(['shared', 'cover', 'example.invalid/acme/*']);
  assert.equal(no.status, 4);
  assert.match(no.stderr, /"acme" isn't named in the person's own messages/);
  assert.equal(Object.keys(repos(mem)).length, 1, 'nothing written');

  said(t, 'Cover all our repos in acme.');
  assert.equal(api.bare(['shared', 'cover', 'example.invalid/globex/*']).status, 4, 'another owner');
  assert.equal(api.sutarta('shared', 'cover', 'example.invalid/*/*').status, 2, 'every owner');
  const yes = api.bare(['shared', 'cover', 'https://example.invalid/acme']); // the space was approved at the connect
  assert.equal(yes.status, 0, yes.stderr);
  assert.ok(yes.stdout.includes(LINE), yes.stdout);
  assert.deepEqual(repos(mem), { api: { match: ['example.invalid/acme/api'] }, 'acme-all': { match: ['example.invalid/acme/*'] } });
  const again = api.sutarta('shared', 'cover', 'example.invalid/acme/*');
  assert.equal(again.status, 0);
  assert.match(again.stdout, /already in/);
  assert.equal(Object.keys(repos(mem)).length, 2);

  // The exact entry still names this repo; another repo of acme is in through the pattern.
  assert.match(api.sutarta('shared', 'status').stdout, /this project: shared as "api"/);
  const web = session(at('https://example.invalid/acme/web.git'), tmpdir(), { SUTARTA_SHARED: mem });
  assert.match(web.sutarta('shared', 'status').stdout, /this project: shared as "example.invalid\/acme\/web"/);
  const other = session(at('https://example.invalid/globex/web.git'), tmpdir(), { SUTARTA_SHARED: mem });
  assert.match(other.sutarta('shared', 'status').stdout, /this project: not shared/);
});

test('cover in a git space: committed and pushed, and this machine keeps memories there', () => {
  const bare = path.join(tmpdir(), 'rules.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const t = path.join(tmpdir(), 'said.jsonl');
  said(t, 'Every repo in github.com/acme should share rules, please.');
  const s = session(at('https://example.invalid/acme/api.git'), tmpdir(), { SUTARTA_SHARED: `file://${bare}`, SUTARTA_TRANSCRIPT: t });
  const r = s.sutarta('shared', 'cover', 'example.invalid/acme/*');
  assert.equal(r.status, 0, r.stderr);
  assert.match(execFileSync('git', ['--git-dir', bare, 'log', '--format=%s', 'main']).toString(), /sutarta: cover example\.invalid\/acme\/\*/);
  assert.match(execFileSync('git', ['--git-dir', bare, 'show', 'main:repos.json']).toString(), /"example\.invalid\/acme\/\*"/);
  assert.match(s.sutarta('shared', 'status').stdout, /this project: shared as "example.invalid\/acme\/api" with .*; everyone with access/);
});

test('about: asked for at connect and once at the first session through a pattern; checked; never over a line already there', () => {
  const mem = path.join(tmpdir(), 'sutarta-space');
  const t = path.join(tmpdir(), 'said.jsonl');
  const api = session(at('https://example.invalid/acme/api.git'), tmpdir(), { SUTARTA_SHARED: mem, SUTARTA_TRANSCRIPT: t });
  said(t, 'Share this repo with the team, and cover all our repos in acme.');
  const c = api.sutarta('team', 'connect');
  assert.match(c.stdout, /sutarta shared about '<what it is, at most 80 characters>'/);

  assert.equal(api.sutarta('shared', 'about', 'x'.repeat(81)).status, 2, 'too long');
  const secret = api.sutarta('shared', 'about', 'Billing API, token ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8');
  assert.equal(secret.status, 3);
  assert.doesNotMatch(secret.stdout + secret.stderr, /ghp_/);
  assert.equal(repos(mem).api.about, undefined);
  const ok = api.sutarta('shared', 'about', 'Billing API for the shop');
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(repos(mem).api.about, 'Billing API for the shop');
  const over = api.sutarta('shared', 'about', 'Something else');
  assert.equal(over.status, 2);
  assert.match(over.stderr, /already has a line there \("Billing API for the shop"\); it stays/);

  // Through a pattern: the first session asks once, the line goes on the pattern entry.
  assert.equal(api.sutarta('shared', 'cover', 'example.invalid/acme/*').status, 0);
  const web = session(at('https://example.invalid/acme/web.git'), tmpdir(), { SUTARTA_SHARED: mem });
  assert.match(ctxOf(web.first), /through the pattern "acme-all", with no line saying what it is/);
  assert.doesNotMatch(ctxOf(web.start()), /with no line saying what it is/, 'asked once');
  assert.equal(web.sutarta('shared', 'about', 'Shop front end').status, 0);
  assert.deepEqual(repos(mem)['acme-all'], { match: ['example.invalid/acme/*'], abouts: { 'example.invalid/acme/web': 'Shop front end' } });
  assert.equal(web.sutarta('shared', 'about', 'Shop').status, 2, 'not over its own line either');

  // A line written by hand is never replaced, and a repo that has one isn't asked.
  const all = JSON.parse(fs.readFileSync(path.join(mem, 'repos.json'), 'utf8'));
  all.repos['acme-all'].abouts['example.invalid/acme/deploy'] = 'Deploy scripts (by hand)';
  fs.writeFileSync(path.join(mem, 'repos.json'), JSON.stringify(all, null, 2));
  const deploy = session(at('https://example.invalid/acme/deploy.git'), tmpdir(), { SUTARTA_SHARED: mem });
  assert.doesNotMatch(ctxOf(deploy.first), /with no line saying what it is/);
  assert.equal(deploy.sutarta('shared', 'about', 'Deploy').status, 2);
  assert.equal(repos(mem)['acme-all'].abouts['example.invalid/acme/deploy'], 'Deploy scripts (by hand)');
});

test('about: a repo in no shared space, or not yet accepted on this machine, writes nothing', () => {
  const s = session(at('https://example.invalid/acme/api.git'));
  const r = s.sutarta('shared', 'about', 'Billing API');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no shared space lists this repo/);
});
