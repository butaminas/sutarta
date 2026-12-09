import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
// The plugin lives at the repo root; these are the folders it ships.
export const PLUGIN = REPO;
export const PLUGIN_PARTS = ['.claude-plugin', 'hooks', 'lib', 'scripts', 'skills', 'package.json'];
export const LIB = path.join(PLUGIN, 'lib');

export function tmpdir(prefix = 'sutarta-unit-') {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
}

export function gitRepo(dir, { commitDate = '2026-12-01T10:00:00Z' } = {}) {
  const env = { ...process.env, GIT_AUTHOR_DATE: commitDate, GIT_COMMITTER_DATE: commitDate,
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.invalid' };
  const g = (...a) => execFileSync('git', a, { cwd: dir, env, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  g('init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(dir, 'README.md'), '# x\n');
  g('add', '.');
  g('commit', '-q', '-m', 'init');
  return g;
}
