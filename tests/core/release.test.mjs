// scripts/release: the version in every file, the CHANGELOG guard CI runs, and the refusals before a
// release. Each release test runs in a throwaway repo with a local "origin" and a stand-in gh.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { REPO, tmpdir } from '../helpers.mjs';
import { isRuntime, sectionBody } from '../../scripts/release.mjs';

// The home folder is a temp one (helpers.mjs): git gets its identity from here.
const ENV = { ...process.env, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const run = (dir, ...args) => spawnSync(path.join(dir, 'scripts/release'), args, { cwd: dir, encoding: 'utf8', env: { ...ENV, TMPDIR: tmpdir(), PATH: `${path.join(dir, '.bin')}:${process.env.PATH}` } });
const git = (dir, ...a) => execFileSync('git', a, { cwd: dir, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const CHANGELOG = (unreleased) => `# Changelog\n\n## [Unreleased]\n\n${unreleased}\n## [1.2.3] - 2026-01-01\n\n### Fixed\n\n- Something.\n\n[Unreleased]: https://github.com/butaminas/sutarta/compare/v1.2.3...HEAD\n[1.2.3]: https://github.com/butaminas/sutarta/releases/tag/v1.2.3\n`;

// A repo holding the release tooling, version 1.2.3, pushed to a bare "origin"; gh answers `ci`.
function sandbox({ unreleased = '', ci = 'success' } = {}) {
  const dir = tmpdir(), origin = tmpdir();
  for (const f of ['scripts/release', 'scripts/release.mjs']) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.copyFileSync(path.join(REPO, f), path.join(dir, f));
    fs.chmodSync(path.join(dir, f), 0o755);
  }
  fs.mkdirSync(path.join(dir, '.claude-plugin'));
  fs.writeFileSync(path.join(dir, '.claude-plugin/plugin.json'), '{\n  "name": "sutarta",\n  "version": "1.2.3"\n}\n');
  fs.writeFileSync(path.join(dir, '.claude-plugin/marketplace.json'), '{\n  "plugins": [\n    { "name": "sutarta", "version": "1.2.3" }\n  ]\n}\n');
  fs.mkdirSync(path.join(dir, '.codex-plugin'));
  fs.writeFileSync(path.join(dir, '.codex-plugin/plugin.json'), '{\n  "name": "sutarta",\n  "version": "1.2.3"\n}\n');
  fs.writeFileSync(path.join(dir, 'package.json'), '{\n  "name": "sutarta",\n  "version": "1.2.3",\n  "type": "module"\n}\n');
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), CHANGELOG(unreleased));
  fs.mkdirSync(path.join(dir, 'orchestrator/pass-on-rules'), { recursive: true });
  fs.copyFileSync(path.join(REPO, 'orchestrator/pass-on-rules/SKILL.md'), path.join(dir, 'orchestrator/pass-on-rules/SKILL.md'));
  fs.mkdirSync(path.join(dir, 'core'));
  fs.writeFileSync(path.join(dir, 'core/a.js'), 'export const a = 1;\n');
  fs.mkdirSync(path.join(dir, '.bin'));
  fs.writeFileSync(path.join(dir, '.bin/gh'), `#!/bin/sh\n[ "$1 $2" = "run list" ] && echo '[{"name":"unit tests","status":"completed","conclusion":"${ci}"}]' && exit 0\nexit 9\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, '.gitignore'), '.bin/\n');
  git(origin, 'init', '-q', '--bare', '-b', 'main');
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  git(dir, 'remote', 'add', 'origin', origin);
  git(dir, 'push', '-q', 'origin', 'main');
  return dir;
}

test('the version is the same in both plugin.json files, marketplace.json and package.json', () => {
  const r = run(REPO, 'check', 'versions');
  assert.equal(r.status, 0, r.stderr);
  const v = JSON.parse(fs.readFileSync(path.join(REPO, '.claude-plugin/plugin.json'), 'utf8')).version;
  assert.ok(sectionBody(fs.readFileSync(path.join(REPO, 'CHANGELOG.md'), 'utf8'), v) !== null, `CHANGELOG.md has a section for ${v}`);
});

test('runtime files: what users run, not the release tooling', () => {
  for (const f of ['core/session.js', 'adapters/claude-code/hooks.json', 'adapters/claude-code/skills/remember/SKILL.md', 'scripts/sutarta', '.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', '.codex-plugin/plugin.json']) assert.ok(isRuntime(f), f);
  for (const f of ['README.md', 'CHANGELOG.md', 'docs/reference.md', 'tests/core/x.test.mjs', '.github/workflows/test.yml', 'scripts/release', 'scripts/release.mjs', 'package.json']) assert.ok(!isRuntime(f), f);
});

test('check versions and check tag refuse a mismatch', () => {
  const dir = sandbox();
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "sutarta", "version": "1.2.4" }\n');
  const r = run(dir, 'check', 'versions');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /differs between files/);
  git(dir, 'checkout', '--', 'package.json');
  assert.equal(run(dir, 'check', 'tag', 'v1.2.3').status, 0);
  assert.match(run(dir, 'check', 'tag', 'v1.2.4').stderr, /isn't the manifests' version \(v1\.2\.3\)/);
});

test('check changes: runtime without an Unreleased line fails; with one, a notice; docs only, nothing', () => {
  const dir = sandbox();
  const base = git(dir, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(dir, 'README.md'), '# docs\n');
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'docs');
  let r = run(dir, 'check', 'changes', base, 'HEAD');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /No runtime file changed/);

  fs.writeFileSync(path.join(dir, 'core/a.js'), 'export const a = 2;\n');
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'code');
  r = run(dir, 'check', 'changes', base, 'HEAD');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /::notice title=Release::runtime changed: add an Unreleased entry; release when ready/);
  assert.match(r.stderr, /no line under "## \[Unreleased\]"/);

  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), CHANGELOG('### Fixed\n\n- A fix.\n'));
  git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'entry');
  r = run(dir, 'check', 'changes', base, 'HEAD');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /runtime changed: add an Unreleased entry; release when ready/);
  assert.match(r.stdout, /core\/a\.js/);
});

test('release refuses a dirty tree, an empty Unreleased, red CI and an unapproved major', () => {
  let dir = sandbox({ unreleased: '' });
  assert.match(run(dir, 'patch', '--dry-run').stderr, /"## \[Unreleased\]" in CHANGELOG\.md is empty/);

  dir = sandbox({ unreleased: '### Fixed\n\n- A fix.\n' });
  fs.writeFileSync(path.join(dir, 'core/a.js'), 'export const a = 3;\n');
  assert.match(run(dir, 'patch', '--dry-run').stderr, /working tree has changes/);

  dir = sandbox({ unreleased: '### Fixed\n\n- A fix.\n', ci: 'failure' });
  assert.match(run(dir, 'patch', '--dry-run').stderr, /CI on [0-9a-f]{7} isn't green: unit tests failure/);

  dir = sandbox({ unreleased: '### Fixed\n\n- A fix.\n' });
  assert.match(run(dir, 'major', '--dry-run').stderr, /the owner's call/);
});

test('release --dry-run says what it would do and changes nothing', () => {
  const dir = sandbox({ unreleased: '### Added\n\n- A feature.\n' });
  const r = run(dir, 'minor', '--dry-run');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^1\.2\.3 -> 1\.3\.0 \(minor\), \d{4}-\d{2}-\d{2}\n\n### Added\n\n- A feature\.\n/);
  assert.match(r.stdout, /Dry run, nothing changed/);
  assert.match(r.stdout, /git tag -a v1\.3\.0/);
  assert.equal(git(dir, 'status', '--porcelain'), '');
  assert.equal(git(dir, 'tag', '--list'), '');
});

test('release: versions bumped everywhere, CHANGELOG moved, committed, tagged and pushed', () => {
  const dir = sandbox({ unreleased: '### Fixed\n\n- A fix.\n' });
  // gh: the CI read answers green; the release itself is only recorded.
  fs.writeFileSync(path.join(dir, '.bin/gh'), `#!/bin/sh\n[ "$1 $2" = "run list" ] && echo '[{"name":"unit tests","status":"completed","conclusion":"success"}]' && exit 0\n[ "$1 $2" = "release create" ] && echo "$@" > "${dir}/.bin/created" && cp "$4" "${dir}/.bin/skill.zip" && exit 0\nexit 9\n`, { mode: 0o755 });
  const r = run(dir, 'patch');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(run(dir, 'check', 'versions').stdout.trim(), 'version 1.2.4 in .claude-plugin/plugin.json, .claude-plugin/marketplace.json, .codex-plugin/plugin.json, package.json');
  const log = fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8');
  assert.match(log, /## \[Unreleased\]\n\n## \[1\.2\.4\] - \d{4}-\d{2}-\d{2}\n\n### Fixed\n\n- A fix\.\n\n## \[1\.2\.3\]/);
  assert.match(log, /\[Unreleased\]: \S+\/compare\/v1\.2\.4\.\.\.HEAD\n\[1\.2\.4\]: \S+\/compare\/v1\.2\.3\.\.\.v1\.2\.4\n/);
  assert.equal(git(dir, 'log', '-1', '--format=%s'), 'Release v1.2.4');
  assert.equal(git(dir, 'ls-remote', '--tags', 'origin').includes('refs/tags/v1.2.4'), true);
  assert.equal(git(dir, 'rev-parse', 'HEAD'), git(dir, 'rev-parse', 'origin/main'));
  assert.match(fs.readFileSync(path.join(dir, '.bin/created'), 'utf8'), /^release create v1\.2\.4 \S+\/pass-on-rules\.zip --title v1\.2\.4 --notes-file \S+ --latest/);
  assert.equal(run(dir, 'check', 'tag', 'v1.2.4').status, 0);
  // The ZIP holds the skill in a folder of its name, as an upload wants it.
  const zip = fs.readFileSync(path.join(dir, '.bin/skill.zip'));
  assert.equal(zip.subarray(0, 2).toString(), 'PK');
  assert.ok(zip.includes('pass-on-rules/SKILL.md'));
});

test('the skill for an orchestrator: named as its folder, and not among what the plugins load', () => {
  const text = fs.readFileSync(path.join(REPO, 'orchestrator/pass-on-rules/SKILL.md'), 'utf8'), [, head] = /^---\n([^]*?)\n---\n/.exec(text);
  assert.match(head, /^name: pass-on-rules$/m);
  const about = /^description: (.*)$/m.exec(head)[1];
  assert.ok(about.length <= 1024 && !/: /.test(about) && !/[<>]/.test(about), about);
  for (const f of ['.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', '.codex-plugin/plugin.json', 'package.json']) assert.ok(!fs.readFileSync(path.join(REPO, f), 'utf8').includes('orchestrator/'), f);
});
