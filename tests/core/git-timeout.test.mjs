import test from 'node:test';
import assert from 'node:assert/strict';
import { git } from '../../core/git.js';
import { tmpdir, gitRepo } from '../helpers.mjs';

test('SUTARTA_TIMEOUT_SCALE multiplies git\'s time limit: a tiny one stops git, the tests\' own lets it finish', () => {
  const d = tmpdir();
  gitRepo(d);
  const was = process.env.SUTARTA_TIMEOUT_SCALE;
  try {
    assert.equal(was, '10', 'the tests allow ten times the limit, so a loaded machine is not read as "not a repo"');
    assert.match(git(d, ['rev-parse', 'HEAD']) || '', /^[0-9a-f]{40}$/);
    process.env.SUTARTA_TIMEOUT_SCALE = '0.0001'; // 0.3 ms: git cannot even start
    assert.equal(git(d, ['rev-parse', 'HEAD']), null);
    delete process.env.SUTARTA_TIMEOUT_SCALE; // unset: the plain 3 s
    assert.match(git(d, ['rev-parse', 'HEAD']) || '', /^[0-9a-f]{40}$/);
  } finally { process.env.SUTARTA_TIMEOUT_SCALE = was; }
});
