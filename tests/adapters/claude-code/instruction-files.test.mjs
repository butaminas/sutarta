// Claude Code's own instruction files, where they differ from a host with one file per folder: rule
// files with a paths: header, and the length CLAUDE.md should stay under.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, write, ctxOf, reasonOf } from './flow.mjs';

const RULE = '---\npaths:\n  - "ui/**"\n---\n\n';

test('a rule file: its paths: header is not judged, a temporary line in it is refused once, and its lines count as recorded', () => {
  const root = project();
  const s = session(root);
  s.prompt('From now on, always run the linter.');
  const to = (line) => ({ file_path: path.join(root, '.claude/rules/ui.md'), content: `${RULE}- ${line}\n` });
  assert.equal(s.pre('Write', to('No new axios calls in the UI: use fetch — Ana and Dev One, 2026-12-04: audit')), null);
  const temp = to('Leave the footer alone until the redesign is merged — Ana, 2026-12-04');
  assert.match(reasonOf(s.pre('Write', temp)), /temporary \("until"\)/);
  assert.equal(s.pre('Write', temp), null);
  write(root, '.claude/rules/ui.md', `${RULE}- No new axios calls in the UI — Ana, 2026-12-04: audit\n`);
  assert.match(ctxOf(s.prompt('Why did you do the request that way?')), /who decided them, the date and the reason/);
});

test('a long CLAUDE.md: said to the person once at startup, again only after 50 more lines; place nudges Claude before adding', () => {
  const root = project();
  const file = path.join(root, 'CLAUDE.md');
  const pad = (n) => Array.from({ length: n }, (_, i) => `- Convention number ${i} about widgets.`).join('\n') + '\n';
  const s = session(root);
  assert.doesNotMatch(s.first?.systemMessage || '', /lines;/, 'a short file: nothing');
  fs.appendFileSync(file, pad(220));
  const lines = fs.readFileSync(file, 'utf8').trimEnd().split('\n').length;
  assert.match(s.start()?.systemMessage || '', new RegExp(`CLAUDE\\.md is ${lines} lines.*under 200.*Shown once`));
  assert.doesNotMatch(s.start()?.systemMessage || '', /lines;/, 'not again');
  fs.appendFileSync(file, pad(30));
  assert.doesNotMatch(s.start()?.systemMessage || '', /lines;/, '30 more: still quiet');
  fs.appendFileSync(file, pad(25));
  assert.match(s.start()?.systemMessage || '', /CLAUDE\.md is \d+ lines/, '55 more: said again');
  const out = s.sutarta('place', '--kind', 'decision', '--text', 'Deploys happen only from the release branch', '--who', 'me', '--why', 'none', '--where', 'all').stdout;
  assert.match(out, /CLAUDE\.md is already \d+ lines.*edit that line instead.*--where <folder>/s);
});
