// `sutarta shared cover`: the pattern as written, and the owner as the person named it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { coverPattern, ownerSaid, repoMatch, manifest } from '../../core/team.js';
import { tmpdir } from '../helpers.mjs';

test('coverPattern: one owner, in any spelling of it, becomes <host>/<owner>/*', () => {
  for (const x of ['github.com/acme/*', 'github.com/acme', 'github.com/acme/', 'https://github.com/acme', 'git@github.com:acme/*', 'GitHub.com/Acme/*', 'github.com/acme/**']) {
    assert.deepEqual(coverPattern(x), { pattern: 'github.com/acme/*', owner: 'acme' }, x);
  }
  assert.deepEqual(coverPattern('gitlab.com/acme/web/*'), { pattern: 'gitlab.com/acme/web/*', owner: 'web' });
  for (const x of ['', '*', 'acme', 'acme/*', 'github.com/*', 'github.com/*/*', 'github.com/ac*me/*', 'https://user:secret@github.com/acme', 'github.com/acme/*/x']) {
    assert.ok(coverPattern(x).error, `refused: ${x}`);
  }
});

test('ownerSaid: the owner as a word in the person\'s own messages, and not taken back', () => {
  assert.ok(ownerSaid(['Cover all our repos in acme.'], 'acme'));
  assert.ok(ownerSaid(['every repo in github.com/acme please'], 'acme'));
  assert.ok(ownerSaid(['Share rules across ACME repos'], 'acme'));
  assert.ok(!ownerSaid(['Cover all my repos.'], 'acme'), 'not named');
  assert.ok(!ownerSaid(['Cover the acmetools repos.'], 'acme'), 'part of another word');
  assert.ok(!ownerSaid(['Cover the repos in globex, not acme.'], 'acme'), 'taken back');
  assert.ok(ownerSaid(['Not acme.', 'Actually, yes: cover acme.'], 'acme'), 'the latest mention decides');
  assert.ok(!ownerSaid(null, 'acme'), 'unreadable: no');
});

test('repoMatch: an exact entry wins over a pattern, and each keeps its own line', () => {
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, 'repos.json'), JSON.stringify({ version: 1, repos: {
    api: { match: ['github.com/acme/api'], about: 'Billing API' },
    'acme-all': { match: ['github.com/acme/*'], abouts: { 'github.com/acme/web': 'Shop front end', 'github.com/acme/bad': 42 } },
  } }));
  assert.deepEqual(repoMatch(dir, 'github.com/acme/api'), { name: 'api', score: 10000, exact: true, entry: 'api', about: 'Billing API' });
  assert.deepEqual(repoMatch(dir, 'github.com/acme/web'), { name: 'github.com/acme/web', score: 2, exact: false, entry: 'acme-all', about: 'Shop front end' });
  assert.equal(repoMatch(dir, 'github.com/acme/deploy').about, '');
  assert.deepEqual(manifest(dir).repos['acme-all'].abouts, { 'github.com/acme/web': 'Shop front end' }, 'a line that is no text is left out');
});
