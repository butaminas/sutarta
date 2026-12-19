// The walks from the session's folder (core/walk.js): none below the home folder, / or a folder outside a
// git work tree; in a repo at most MAX_DIRS folders, no dot folders for .env files; kept for the session.
// HOME is a temp folder here (helpers.mjs): nothing reads the person's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { walkScope, walkTree, walkSession, cachedList, MAX_DIRS } from '../../core/walk.js';
import { envSecrets } from '../../core/secrets.js';
import { linkedRepos } from '../../core/route.js';
import { saveWalks } from '../../core/store.js';
import { instructionFiles } from '../../adapters/claude-code/files.js';

const put = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };

test('walk: from the home folder, only its own files; nothing below it', () => {
  const home = process.env.HOME;
  assert.ok(home.includes('sutarta-home-'), 'HOME is a temp folder in tests');
  put(path.join(home, 'CLAUDE.md'), '# mine\n');
  put(path.join(home, 'Documents/proj/CLAUDE.md'), '# deep\n');
  fs.mkdirSync(path.join(home, 'Documents/proj/.git'), { recursive: true });
  put(path.join(home, '.ssh/.env'), 'SSH_TOKEN=ssh0secret0value0xyz\n');
  put(path.join(home, 'Documents/proj/.env'), 'API_TOKEN=deep0secret0value0abc\n');
  assert.equal(walkScope(home), 'self');
  assert.deepEqual(instructionFiles(home), ['CLAUDE.md']);
  assert.deepEqual(envSecrets(home), []);
  assert.deepEqual(linkedRepos(home), [], 'no repos looked for below the home folder');
  // A dotfiles repo in the home folder doesn't make the folders under it a repo.
  fs.mkdirSync(path.join(home, '.git'));
  fs.mkdirSync(path.join(home, 'notes/sub'), { recursive: true });
  put(path.join(home, 'notes/sub/CLAUDE.md'), '# n\n');
  assert.equal(walkScope(path.join(home, 'notes')), 'self');
  assert.deepEqual(instructionFiles(path.join(home, 'notes')), []);
  fs.rmSync(path.join(home, '.git'), { recursive: true });
});

test('walk: a folder outside a git work tree is looked at, not walked; / never', () => {
  const d = tmpdir();
  put(path.join(d, 'CLAUDE.md'), '# top\n');
  put(path.join(d, 'a/b/CLAUDE.md'), '# deep\n');
  put(path.join(d, 'a/.env'), 'API_TOKEN=deep0secret0value0abc\n');
  assert.equal(walkScope(d), 'self');
  assert.deepEqual(instructionFiles(d), ['CLAUDE.md']);
  assert.deepEqual(envSecrets(d), []);
  assert.equal(walkScope('/'), 'self');
  // A folder of checkouts: its own children are still found as repos (one level, not two).
  fs.mkdirSync(path.join(d, 'backend/.git'), { recursive: true });
  fs.mkdirSync(path.join(d, 'x/deploy/.git'), { recursive: true });
  assert.deepEqual(linkedRepos(d), [path.join(d, 'backend')]);
  // In a repo, all of it.
  fs.mkdirSync(path.join(d, '.git'));
  assert.equal(walkScope(path.join(d, 'a')), 'tree');
  assert.deepEqual(instructionFiles(d), ['CLAUDE.md', 'a/b/CLAUDE.md']);
  assert.equal(envSecrets(d).length, 1);
  assert.deepEqual(linkedRepos(d).sort(), [path.join(d, 'backend'), path.join(d, 'x/deploy')]);
});

test('walk: a repo\'s dot folders are read for .env files; installed code and tool caches are not', () => {
  const d = tmpdir();
  fs.mkdirSync(path.join(d, '.git'));
  put(path.join(d, '.config/app/.env'), 'API_TOKEN=dot0folder0value0abc\n');
  put(path.join(d, 'server/.env'), 'API_TOKEN=server0value0secret0x\n');
  for (const skipped of ['node_modules/x', '.venv', '.next']) put(path.join(d, skipped, '.env'), 'API_TOKEN=cache0value0secret0x\n');
  assert.deepEqual(envSecrets(d).map((e) => e.value).sort(), ['dot0folder0value0abc', 'server0value0secret0x']);
});

test('walk: a 20,000-folder repo is read up to the cap, not to the end', () => {
  const d = tmpdir();
  fs.mkdirSync(path.join(d, '.git'));
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) for (let k = 0; k < 50; k++) fs.mkdirSync(path.join(d, `a${i}`, `b${j}`, `c${k}`), { recursive: true });
  put(path.join(d, 'a0/CLAUDE.md'), '# near\n');
  const r = walkTree(d, { maxDepth: 4 });
  assert.equal(r.capped, true);
  assert.ok(r.visited <= MAX_DIRS, `visited ${r.visited}`);
  const t0 = Date.now();
  assert.deepEqual(instructionFiles(d), ['a0/CLAUDE.md'], 'breadth first: the near ones are found');
  assert.ok(Date.now() - t0 < 5000, 'bounded');
});

test('walk: a list is kept for the session, and walked again when the root changes', () => {
  const d = tmpdir(), data = tmpdir();
  fs.mkdirSync(path.join(d, '.git'));
  put(path.join(d, 'src/CLAUDE.md'), '# one\n');
  walkSession({ data, sid: 'sess-1', save: saveWalks });
  try {
    assert.deepEqual(instructionFiles(d), ['src/CLAUDE.md']);
    assert.ok(fs.existsSync(path.join(data, 'cache/walks-sess-1.json')), 'kept in the data folder');
    put(path.join(d, 'src/deeper/CLAUDE.md'), '# two\n');
    assert.deepEqual(instructionFiles(d), ['src/CLAUDE.md'], 'the root is unchanged: the kept list');
    // Another process of the same session reads the kept list.
    walkSession(null); walkSession({ data, sid: 'sess-1', save: saveWalks });
    assert.deepEqual(cachedList('instr-4-200', d, () => ['walked'], ['.claude', '.claude/rules']), ['src/CLAUDE.md']);
    put(path.join(d, 'README.md'), '# x\n'); // an entry added at the root: its mtime changes
    assert.deepEqual(instructionFiles(d), ['src/CLAUDE.md', 'src/deeper/CLAUDE.md']);
    put(path.join(d, '.claude/rules/new.md'), 'x\n'); // a new rule file: seen at once
    assert.deepEqual(instructionFiles(d), ['.claude/rules/new.md', 'src/CLAUDE.md', 'src/deeper/CLAUDE.md']);
    // Another session walks for itself.
    walkSession({ data, sid: 'sess-2', save: saveWalks });
    assert.deepEqual(cachedList('instr-4-200', d, () => ['walked'], ['.claude', '.claude/rules']), ['walked']);
  } finally { walkSession(null); }
});

test('walk: a session in the home folder takes its .claude as the profile, swept only once written', async () => {
  const { knowledgeFiles } = await import('../../adapters/claude-code/knowledge.js');
  const home = process.env.HOME;
  const skill = path.join(home, '.claude/skills/s/SKILL.md');
  const rule = path.join(home, '.claude/rules/r.md');
  put(skill, '# s\n'); put(rule, 'r\n'); put(path.join(home, 'CLAUDE.md'), '# home\n');
  const tp = path.join(home, '.claude/projects/x/t.jsonl');
  const files = knowledgeFiles(home, tp, { HOME: home });
  assert.ok(files.includes(path.join(home, 'CLAUDE.md')));
  assert.ok(!files.includes(skill) && !files.includes(rule), 'not as the project\'s');
  assert.ok(knowledgeFiles(home, tp, { HOME: home }, { wrote: [skill] }).includes(skill), 'once this session wrote it');
  // In a project, its own .claude is the project's.
  const d = tmpdir();
  fs.mkdirSync(path.join(d, '.git'));
  put(path.join(d, '.claude/skills/s/SKILL.md'), '# s\n');
  assert.ok(knowledgeFiles(d, tp, { HOME: home }).includes(path.join(d, '.claude/skills/s/SKILL.md')));
});
