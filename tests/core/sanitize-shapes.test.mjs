// A teammate's memory reaches the agent only in the shapes the plugin writes. The fields that say
// where it applies are lists and only lists; a malformed author field is dropped, the memory kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../helpers.mjs';
import { sanitize, repoKey } from '../../core/team.js';
import { localRemote } from '../../core/project.js';

const base = { id: '20261210-0000000a', kind: 'hold', status: 'active', repo: 'submodule-a', decided_by: ['Ana'], paths: ['src/**'] };
const ok = (extra) => sanitize({ meta: { ...base, ...extra }, body: 'x' });

test('sanitize: scope fields are lists of names only', () => {
  assert.deepEqual(ok({ repos: ['submodule-b', 'submodule-c'] }).meta.repos, ['submodule-b', 'submodule-c']);
  assert.deepEqual(ok({ repos: ['*'] }).meta.repos, ['*']);
  for (const repos of ['submodule-b-extra', 'submodule-b', ['Submodule A'], [1], { 0: 'submodule-b' }, Array(51).fill('x')]) assert.equal(ok({ repos }), null, JSON.stringify(repos));
  assert.equal(ok({ for: 'claude-code' }), null);
  assert.deepEqual(ok({ for: ['claude-code'] }).meta.for, ['claude-code']);
  assert.equal(ok({ for: ['Claude Code'] }), null);
  assert.equal(ok({ files: 'values*.yaml' }), null);
  assert.equal(ok({ files: [''] }), null);
  assert.deepEqual(ok({ files: ['deploy/**/values*.yaml'] }).meta.files, ['deploy/**/values*.yaml']);
  assert.equal(ok({ pending: 'submodule-b' }), null);
  assert.equal(ok({ group: ['g'] }), null);
  assert.equal(ok({ ends_in: { repo: 'x' } }), null);
  assert.equal(ok({ ends_in: 'submodule-b' }).meta.ends_in, 'submodule-b');
});

test('sanitize: run is one command for a moment rule, a list for a block', () => {
  const moment = { kind: 'moment', before: 'git commit' }, block = { kind: 'block' };
  assert.equal(ok({ ...moment, run: 'npm run check' }).meta.run, 'npm run check');
  assert.equal(ok({ ...moment, run: ['npm run check'] }), null);
  assert.deepEqual(ok({ ...block, run: ['make reset'] }).meta.run, ['make reset']);
  assert.equal(ok({ ...block, run: 'make reset' }), null);
  assert.equal(ok({ ...block, run: [1] }), null);
});

test('sanitize: a malformed host or placed is dropped, the memory kept', () => {
  const m = ok({ host: 'Claude Code!', ended_host: ['x'], breach_host: 'codex', placed: ['submodule-b'] });
  assert.ok(m);
  assert.equal(m.meta.host, undefined);
  assert.equal(m.meta.ended_host, undefined);
  assert.equal(m.meta.breach_host, 'codex');
  assert.equal(m.meta.placed, undefined);
  assert.deepEqual(ok({ placed: { 'submodule-b': { by: 'Ana', date: '2026-12-10', hash: 'a1b2' }, 'submodule-c': '2026-12-11' } }).meta.placed, { 'submodule-b': { by: 'Ana', date: '2026-12-10', hash: 'a1b2' }, 'submodule-c': '2026-12-11' });
  assert.equal(ok({ placed: { 'submodule-b': { by: 1 } } }).meta.placed, undefined);
});

test('repoKey: an origin on this machine is no remote', () => {
  for (const u of ['/srv/git/app.git', 'file:///srv/git/app.git', '../app.git', './app', '~/git/app', 'C:\\git\\app', 'app']) assert.ok(localRemote(u), u);
  for (const u of ['git@github.com:acme/app.git', 'https://github.com/acme/app', 'ssh://git@host/acme/app', 'github-work:acme/app.git']) assert.ok(!localRemote(u), u);
  assert.equal(repoKey({ origin: '/srv/git/app', rootCommit: 'abc123abc123' }), 'root:abc123abc123');
  assert.equal(repoKey({ origin: 'github.com/acme/app', rootCommit: 'abc123abc123' }), 'github.com/acme/app');
});
