#!/usr/bin/env node
// Cutting a version of sutarta, and the checks CI runs on versions. Not part of the plugin: nothing
// here runs in a session. Node built-ins and git/gh only. How and when: docs/releasing.md.
//
//   scripts/release patch|minor|major [--dry-run] [--owner-approved]
//   scripts/release check versions               every file that holds the version holds the same one
//   scripts/release check changes <base> <head>  runtime files changed: an Unreleased entry, or a new version
//   scripts/release check tag <vX.Y.Z>           the tag is the manifests' version
//   scripts/release changelog <X.Y.Z>            that version's CHANGELOG section
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_URL = 'https://github.com/butaminas/sutarta';
const CHANGELOG = 'CHANGELOG.md';
// The skill for an orchestrator without the plugin, attached to each release as a ZIP with its folder in it.
const SKILL = 'orchestrator/pass-on-rules';

// Where the version lives. Each: the file, and how to read the version from its JSON.
const VERSION_FILES = [
  { file: '.claude-plugin/plugin.json', read: (j) => j.version },
  { file: '.claude-plugin/marketplace.json', read: (j) => (j.plugins || []).find((p) => p.name === 'sutarta')?.version },
  { file: '.codex-plugin/plugin.json', read: (j) => j.version },
  { file: 'package.json', read: (j) => j.version },
];

// What users run: a change here is a change for someone using the plugin. The release tooling
// itself sits in scripts/ but never runs in a session.
const RUNTIME = [/^core\//, /^adapters\//, /^scripts\//, /^\.claude-plugin\/(?:plugin|marketplace)\.json$/, /^\.codex-plugin\/plugin\.json$/];
const NOT_RUNTIME = [/^scripts\/release(?:\.mjs)?$/];
export const isRuntime = (f) => RUNTIME.some((r) => r.test(f)) && !NOT_RUNTIME.some((r) => r.test(f));

class Refusal extends Error {}
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gh = (...a) => execFileSync('gh', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function versions() {
  return VERSION_FILES.map(({ file, read: get }) => {
    let v;
    try { v = get(JSON.parse(read(file))); } catch { v = undefined; }
    return { file, version: v };
  });
}
function oneVersion() {
  const all = versions();
  const missing = all.filter((x) => typeof x.version !== 'string');
  if (missing.length) throw new Refusal(`no version in ${missing.map((x) => x.file).join(', ')}`);
  const set = new Set(all.map((x) => x.version));
  if (set.size !== 1) throw new Refusal(`the version differs between files: ${all.map((x) => `${x.file} ${x.version}`).join(', ')}`);
  const v = all[0].version;
  if (!/^\d+\.\d+\.\d+$/.test(v)) throw new Refusal(`"${v}" isn't X.Y.Z`);
  return v;
}

// --- CHANGELOG ---------------------------------------------------------------------------------

// The sections, in order: { name ('Unreleased' or a version), start, end } as line indexes.
function sections(text) {
  const lines = text.split('\n');
  const out = [];
  lines.forEach((l, i) => {
    const m = /^## \[([^\]]+)\]/.exec(l);
    if (m) { if (out.length) out[out.length - 1].end = i; out.push({ name: m[1], start: i, end: lines.length }); }
  });
  // The link definitions at the end aren't part of the last section.
  const last = out[out.length - 1];
  if (last) { const at = lines.findIndex((l, i) => i > last.start && /^\[[^\]]+\]: /.test(l)); if (at > 0) last.end = at; }
  return { lines, list: out };
}
export function sectionBody(text, name) {
  const { lines, list } = sections(text);
  const s = list.find((x) => x.name === name);
  return s ? lines.slice(s.start + 1, s.end).join('\n').trim() : null;
}
const hasEntries = (body) => /^\s*- \S/m.test(body || '');

function changelogFor(text, version, prev, date) {
  const { lines, list } = sections(text);
  const u = list.find((x) => x.name === 'Unreleased');
  if (!u) throw new Refusal(`${CHANGELOG} has no "## [Unreleased]" section`);
  const body = lines.slice(u.start + 1, u.end).join('\n').trim();
  const out = [...lines.slice(0, u.start + 1), '', `## [${version}] - ${date}`, '', body, '', ...lines.slice(u.end)];
  let t = out.join('\n').replace(/\n{3,}/g, '\n\n');
  // Compare links: Unreleased from the new tag; the new version from the one before.
  t = t.replace(/^\[Unreleased\]: .*$/m, `[Unreleased]: ${REPO_URL}/compare/v${version}...HEAD`);
  const link = `[${version}]: ${REPO_URL}/compare/v${prev}...v${version}`;
  t = /^\[Unreleased\]: /m.test(t) ? t.replace(/^(\[Unreleased\]: .*)$/m, `$1\n${link}`) : `${t.trimEnd()}\n\n[Unreleased]: ${REPO_URL}/compare/v${version}...HEAD\n${link}\n`;
  return t;
}

// --- checks (CI) --------------------------------------------------------------------------------

function checkVersions() {
  const v = oneVersion();
  console.log(`version ${v} in ${VERSION_FILES.map((x) => x.file).join(', ')}`);
}

function checkChanges(base, head) {
  if (!base || /^0+$/.test(base)) { console.log('::notice title=Release::no earlier commit to compare with; nothing checked'); return; }
  try { git('cat-file', '-e', `${base}^{commit}`); } catch { console.log(`::notice title=Release::${base} isn't in this checkout; nothing checked`); return; }
  const from = (() => { try { return git('merge-base', base, head); } catch { return base; } })();
  const changed = git('diff', '--name-only', from, head).split('\n').filter(Boolean);
  const runtime = changed.filter(isRuntime);
  if (!runtime.length) { console.log('No runtime file changed: no version and no CHANGELOG entry needed.'); return; }
  let before = null;
  try { before = JSON.parse(git('show', `${from}:.claude-plugin/plugin.json`)).version; } catch { /* none then */ }
  const now = oneVersion();
  const text = read(CHANGELOG);
  if (before !== now) {
    if (sectionBody(text, now) === null) throw new Refusal(`the version is now ${now}, but ${CHANGELOG} has no "## [${now}]" section`);
    console.log(`Version ${before} -> ${now}, with its ${CHANGELOG} section.`);
    return;
  }
  console.log('::notice title=Release::runtime changed: add an Unreleased entry; release when ready');
  console.log(`Runtime files changed:\n${runtime.map((f) => `  ${f}`).join('\n')}`);
  if (!hasEntries(sectionBody(text, 'Unreleased'))) {
    console.log(`::error title=CHANGELOG::runtime files changed, and ${CHANGELOG} has no line under "## [Unreleased]"`);
    throw new Refusal(`runtime files changed, and ${CHANGELOG} has no line under "## [Unreleased]": add one saying what changed for someone using the plugin`);
  }
}

function checkTag(tag) {
  const v = oneVersion();
  if (tag !== `v${v}`) throw new Refusal(`tag ${tag} isn't the manifests' version (v${v})`);
  if (sectionBody(read(CHANGELOG), v) === null) throw new Refusal(`${CHANGELOG} has no "## [${v}]" section`);
  console.log(`tag ${tag} is the version in every manifest, and ${CHANGELOG} has its section`);
}

// --- the release --------------------------------------------------------------------------------

function bump(v, kind) {
  const [a, b, c] = v.split('.').map(Number);
  return kind === 'major' ? `${a + 1}.0.0` : kind === 'minor' ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function ciGreen(sha) {
  let runs;
  try { runs = JSON.parse(gh('run', 'list', '--commit', sha, '--limit', '50', '--json', 'name,status,conclusion')); } catch (e) {
    throw new Refusal(`can't read CI for ${sha.slice(0, 7)} with gh (${e instanceof Error ? e.message.split('\n')[0] : e})`);
  }
  if (!runs.length) throw new Refusal(`no CI run for ${sha.slice(0, 7)} yet: push it and wait for CI`);
  const bad = runs.filter((r) => r.status !== 'completed' || !['success', 'skipped', 'neutral'].includes(r.conclusion));
  if (bad.length) throw new Refusal(`CI on ${sha.slice(0, 7)} isn't green: ${bad.map((r) => `${r.name} ${r.status === 'completed' ? r.conclusion : r.status}`).join(', ')}`);
}

function release(kind, { dry, ownerApproved }) {
  if (!['patch', 'minor', 'major'].includes(kind)) throw new Refusal('usage: scripts/release patch|minor|major [--dry-run]');
  const prev = oneVersion();
  const next = bump(prev, kind);
  if (kind === 'major' && !ownerApproved) throw new Refusal(`a major version (${next}) is the owner's call: run it with --owner-approved only when they said so`);
  if (git('status', '--porcelain')) throw new Refusal('the working tree has changes: commit or stash them first');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch !== 'main') throw new Refusal(`on ${branch}: release from main`);
  git('fetch', '--quiet', 'origin', 'main', '--tags');
  const head = git('rev-parse', 'HEAD');
  if (head !== git('rev-parse', 'origin/main')) throw new Refusal('main and origin/main differ: push or pull first, so CI has run on what is released');
  if (git('tag', '--list', `v${next}`)) throw new Refusal(`tag v${next} already exists`);
  const text = read(CHANGELOG);
  const notes = sectionBody(text, 'Unreleased');
  if (notes === null) throw new Refusal(`${CHANGELOG} has no "## [Unreleased]" section`);
  if (!hasEntries(notes)) throw new Refusal(`"## [Unreleased]" in ${CHANGELOG} is empty: nothing to release`);
  try { git('cat-file', '-e', `HEAD:${SKILL}/SKILL.md`); } catch { throw new Refusal(`${SKILL}/SKILL.md is missing: it goes with each release`); }
  ciGreen(head);

  const date = today();
  console.log(`${prev} -> ${next} (${kind}), ${date}\n\n${notes}\n`);
  const steps = [
    `write ${next} into ${VERSION_FILES.map((x) => x.file).join(', ')}`,
    `move "Unreleased" in ${CHANGELOG} under "## [${next}] - ${date}"`,
    `git commit -m "Release v${next}"`,
    `git tag -a v${next} -m v${next}`,
    `git push origin main && git push origin v${next}`,
    `gh release create v${next} --title v${next} --latest (the section above as its text, ${path.basename(SKILL)}.zip attached)`,
  ];
  if (dry) { console.log(`Dry run, nothing changed. It would:\n${steps.map((s) => `  - ${s}`).join('\n')}`); return; }

  // Made before anything is changed: a failure here leaves no half a release.
  const made = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'sutarta-release-')), zip = path.join(made, `${path.basename(SKILL)}.zip`);
  git('archive', '--format=zip', `--prefix=${path.basename(SKILL)}/`, '-o', zip, `HEAD:${SKILL}`);

  for (const { file } of VERSION_FILES) {
    const p = path.join(ROOT, file);
    const t = fs.readFileSync(p, 'utf8');
    const n = t.replace(new RegExp(`("version"\\s*:\\s*")${prev.replace(/\./g, '\\.')}(")`, 'g'), `$1${next}$2`);
    if (n === t) throw new Refusal(`couldn't write the version into ${file}`);
    fs.writeFileSync(p, n);
  }
  fs.writeFileSync(path.join(ROOT, CHANGELOG), changelogFor(text, next, prev, date));
  if (oneVersion() !== next) throw new Refusal('the version files disagree after writing them');
  git('add', CHANGELOG, ...VERSION_FILES.map((x) => x.file));
  git('commit', '-q', '-m', `Release v${next}`);
  git('tag', '-a', `v${next}`, '-m', `v${next}`);
  git('push', '-q', 'origin', 'main');
  git('push', '-q', 'origin', `v${next}`);
  const file = path.join(made, 'notes.md');
  fs.writeFileSync(file, notes + '\n');
  gh('release', 'create', `v${next}`, zip, '--title', `v${next}`, '--notes-file', file, '--latest');
  console.log(`Released v${next}: ${REPO_URL}/releases/tag/v${next}`);
}

// --- main ---------------------------------------------------------------------------------------

function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith('--')));
  const pos = argv.filter((a) => !a.startsWith('--'));
  const known = new Set(['--dry-run', '--owner-approved']);
  const unknown = [...flags].filter((f) => !known.has(f));
  if (unknown.length) throw new Refusal(`unknown option ${unknown.join(', ')}`);
  if (pos[0] === 'check') {
    if (pos[1] === 'versions') return checkVersions();
    if (pos[1] === 'changes') return checkChanges(pos[2], pos[3] || 'HEAD');
    if (pos[1] === 'tag') return checkTag(pos[2] || '');
    throw new Refusal('usage: scripts/release check versions | changes <base> <head> | tag <vX.Y.Z>');
  }
  if (pos[0] === 'changelog') {
    const body = sectionBody(read(CHANGELOG), pos[1] || '');
    if (body === null) throw new Refusal(`${CHANGELOG} has no section "${pos[1]}"`);
    return void process.stdout.write(body + '\n');
  }
  return release(pos[0], { dry: flags.has('--dry-run'), ownerApproved: flags.has('--owner-approved') });
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) {
    if (e instanceof Refusal) { console.error(`release: ${e.message}`); process.exit(1); }
    throw e;
  }
}
