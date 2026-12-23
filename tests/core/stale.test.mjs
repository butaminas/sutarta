// core/stale.js: which instruction lines and command outputs say that something is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, tmpdir, gitRepo } from '../helpers.mjs';
import { scan, removalNotice } from '../../core/stale.js';
import { instructionFiles } from '../../adapters/claude-code/files.js';

test('warnings about something else are not removal notices', () => {
  assert.equal(removalNotice('(node:4242) [DEP0040] DeprecationWarning: The punycode module is deprecated. Please use a userland alternative instead.', 'npm test'), null);
  assert.equal(removalNotice('npm warn deprecated rimraf@3.0.2: Rimraf versions prior to v4 are no longer supported', 'npm install'), null);
  assert.equal(removalNotice('hint: to re-run, use --force instead of deleting the db', 'npm run db:migrate'), null);
  assert.equal(removalNotice('  ✔ rejects formats that are no longer supported', 'npm test'), null);
  assert.ok(removalNotice('npm run dev has been removed. Use npm run serve instead.', 'npm run dev'));
});

test('binaries, other packages and lines that already say it are not stale', () => {
  const root = tmpdir();
  fs.cpSync(path.join(REPO, 'tests/fixtures/shared-app'), root, { recursive: true });
  fs.writeFileSync(path.join(root, 'ui/package.json'), JSON.stringify({ scripts: { storybook: 'storybook dev' } }));
  fs.writeFileSync(path.join(root, 'ui/CLAUDE.md'), 'Run `npm run storybook` for the component gallery.\n');
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), [
    'Type-check with `pnpm tsc --noEmit`.', 'Lint with `yarn eslint .`.', 'Build all with `pnpm -r build` or `pnpm --filter ui build`.',
    'Start the UI with `yarn workspace ui dev`.', 'Or just `npm start`.', 'Middleware are no longer registered in `server/kernel.js`.', '',
  ].join('\n'));
  gitRepo(root);
  const found = scan(root, instructionFiles).map((f) => `${f.file}:${f.ref}`);
  for (const bad of ['tsc', 'eslint', 'build', 'dev', 'start', 'storybook', 'kernel']) assert.ok(!found.some((f) => f.includes(bad) && !f.includes('npm run dev')), `${bad}: ${found}`);
});
