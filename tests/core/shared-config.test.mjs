// The "Shared space" setting: one or more locations, each a folder or a git URL.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import '../helpers.mjs';
import { parseLocations, splitLocations, teamConfig } from '../../core/team.js';

const HOME = '/home/ana';
const one = (x, opts = {}) => parseLocations(x, { home: HOME, ...opts });
const kinds = (x) => one(x).locations.map((l) => l.kind);

test('shared setting: folders, git URLs, and what is left out', () => {
  assert.equal(parseLocations(''), null);
  assert.equal(parseLocations('   '), null);
  assert.equal(parseLocations(undefined), null);

  assert.deepEqual(one('/srv/memory').locations[0], { kind: 'folder', location: '/srv/memory', path: '/srv/memory', id: one('/srv/memory').locations[0].id, url: '/srv/memory' });
  assert.equal(one('~/sutarta-memory').locations[0].path, path.join(HOME, 'sutarta-memory'));
  assert.equal(one('/srv/a/../memory/').locations[0].path, '/srv/memory');
  assert.equal(one('"~/My Drive/memory"').locations[0].path, path.join(HOME, 'My Drive/memory'));
  assert.deepEqual(splitLocations('"~/My Drive/m" git@h.invalid:a/m.git  /x'), ['~/My Drive/m', 'git@h.invalid:a/m.git', '/x']);

  for (const url of ['git@example.invalid:acme/memory.git', 'example.invalid:acme/memory', 'ssh://git@example.invalid/acme/memory.git', 'git+ssh://example.invalid/acme/m', 'https://example.invalid/acme/memory.git', 'http://example.invalid/m.git', 'git://example.invalid/m.git', 'file:///srv/memory.git']) {
    assert.deepEqual(kinds(url), ['git'], url);
    assert.equal(one(url).locations[0].url, url);
  }

  const left = {
    'memory': /neither a folder/, './memory': /neither a folder/, '~': /neither a folder/, '~bob/memory': /neither a folder/,
    'C:/memory': /neither a folder/, 'C:\\memory': /neither a folder/, 's3://bucket/memory': /"s3:\/\/" .* not a kind of location/,
    '~/': /home folder/, '/': /root folder/,
  };
  for (const [x, why] of Object.entries(left)) {
    const r = one(x);
    assert.equal(r.locations.length, 0, x);
    assert.match(r.warnings[0], why, x);
  }
});

test('shared setting: a password or token is never kept; the data folder is refused; duplicates go', () => {
  const token = ['https://ana', 'pw' + 'Q9x7Z2k1'].join(':') + '@example.invalid/acme/memory.git';
  const r = one(`${token} git@example.invalid:acme/memory.git`);
  assert.deepEqual(kinds(`${token} git@example.invalid:acme/memory.git`), ['git']);
  assert.match(r.warnings[0], /password or token/);
  assert.doesNotMatch(r.warnings.join(' '), /Q9x7Z2k1/, 'the warning never repeats the secret');
  for (const u of ['https://abc123@example.invalid/t.git', 'https://example.invalid/t.git?t=abc', 'https://example.invalid/t.git#x']) assert.equal(one(u).locations.length, 0, u);

  const data = '/home/ana/.claude/plugins/data/sutarta-sutarta';
  assert.match(one(`${data}/shared`, { dataRoot: data }).warnings[0], /inside the plugin's data folder/);
  assert.equal(one(`${data}-other`, { dataRoot: data }).locations.length, 1, 'a sibling folder is fine');

  assert.equal(one('git@example.invalid:acme/m.git https://example.invalid/acme/m').locations.length, 1, 'one repo, two spellings');
  assert.equal(one('/srv/m /srv/m/').locations.length, 1);
  assert.equal(one('/srv/m,/srv/n').locations.length, 1, 'a comma does not separate');
});

test('shared setting: teamConfig gives the usable locations, quoted for the hand-off, and why others were left out', () => {
  assert.equal(teamConfig({}), null);
  assert.equal(teamConfig({ SUTARTA_SHARED: '' }), null);
  const home = os.homedir();
  const c = teamConfig({ SUTARTA_SHARED: '"~/My Memory" s3://b/m git@example.invalid:acme/m.git' });
  assert.deepEqual(c.teams.map((t) => t.kind), ['folder', 'git']);
  assert.equal(c.teams[0].path, path.join(home, 'My Memory'));
  assert.equal(c.url, '"~/My Memory" git@example.invalid:acme/m.git');
  assert.match(c.warning, /s3:\/\//);
  assert.match(teamConfig({ SUTARTA_SHARED: 'memory' }).error, /^no shared space can be used: "memory"/);
});
