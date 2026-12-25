import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import '../helpers.mjs';
import { matches, matchesAny } from '../../core/glob.js';

const ROOT = path.resolve('/nowhere');

test('globs', () => {
  assert.ok(matches('ui/**', 'ui/src/a.js', ROOT));
  assert.ok(matches('ui/**', 'ui', ROOT));
  assert.ok(!matches('ui/**', 'uix/a.js', ROOT));
  assert.ok(matches('server/api/**/*.js', 'server/api/checks.js', ROOT));
  assert.ok(matches('server/api/**/*.js', 'server/api/v2/x.js', ROOT));
  assert.ok(!matches('server/api/*.js', 'server/api/v2/x.js', ROOT));
  assert.ok(matches('server/api', 'server/api/checks.js', ROOT));
  assert.ok(matches('server/api/', 'server/api/checks.js', ROOT));
  assert.ok(matches('**/*.test.js', 'a/b/c.test.js', ROOT));
  assert.ok(matches('**/*.test.js', 'c.test.js', ROOT));
  assert.ok(matches('package.json', 'package.json', ROOT));
  assert.ok(!matches('package.json', 'ui/package.json', ROOT));
  assert.ok(matches('*.{js,mjs}', 'x.mjs', ROOT));
  assert.ok(matches('data/app.sqlite', 'data/app.sqlite', ROOT));
  assert.ok(matchesAny(['a/**', 'b/**'], 'b/x', ROOT));
});

test('globPrefix: the fixed folder a glob starts with', async () => {
  const { globPrefix } = await import('../../core/glob.js');
  assert.equal(globPrefix('docs/legal/**'), 'docs/legal');
  assert.equal(globPrefix('src/{a,b}/x.js'), 'src');
  assert.equal(globPrefix('**/*.md'), '');
  assert.equal(globPrefix('README.md'), '');
  assert.equal(globPrefix('src/billing/invoice.js'), 'src/billing');
  assert.equal(globPrefix('docs/legal'), 'docs/legal');
  assert.equal(globPrefix('./ui/*'), 'ui');
});
