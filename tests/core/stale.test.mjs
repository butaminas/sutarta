// core/stale.js: which instruction lines and command outputs say that something is gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, tmpdir, gitRepo } from '../helpers.mjs';
import { scan } from '../../core/stale.js';
import { instructionFiles } from '../../adapters/claude-code/files.js';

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
