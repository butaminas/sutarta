// What the hand-written baseline costs the person, per scenario: the files they touch, the lines they
// write, the repos they edit, and what they must remove again when a rule that ends has ended.
//   node tests/baseline/effort.mjs [folder]      (default: tests/baseline; tests/baseline-written works too)
// Lines: non-empty lines of instruction text, and one per deny entry in settings.json; a line repeated in
// a later step (each step holds everything written up to it) counts once.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || new URL('.', import.meta.url).pathname);
// The scenarios whose rule ends (a hold until a branch merges or an audit is done, a rule for today, one
// for a task): everything written for them has to be taken out again by hand afterwards.
const ENDING = /^(?:02-|02c-|07-|p1-|p3-|l1-)/;
const isSettings = (/** @type {string} */ f) => /settings(?:\.local)?\.json$/.test(f);
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
const rows = [];
for (const s of fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()) {
  const touched = new Set(), repos = new Set(), lines = new Set();
  for (const f of files(path.join(root, s))) {
    const [step, repo, ...rest] = path.relative(path.join(root, s), f).split(path.sep);
    if (!/^\d+$/.test(step)) continue;
    const rel = rest.join('/');
    touched.add(`${repo}/${rel}`); repos.add(repo);
    const text = fs.readFileSync(f, 'utf8');
    let ls = [];
    if (isSettings(rel)) { try { ls = (JSON.parse(text).permissions?.deny || []).map((d) => `deny ${d}`); } catch { /* none */ } }
    else ls = text.split('\n').map((l) => l.trim()).filter((l) => l && !/^---$|^paths:$|^#/.test(l));
    for (const l of ls) lines.add(`${repo}/${rel}: ${l}`);
  }
  const ends = ENDING.test(s);
  rows.push({ s, files: touched.size, lines: lines.size, repos: repos.size, cleanup: ends ? lines.size : 0, cleanupRepos: ends ? repos.size : 0 });
}
console.log('| Scenario | files | lines | repos | to remove when it ends |');
console.log('|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.s} | ${r.files} | ${r.lines} | ${r.repos} | ${r.cleanup ? `${r.cleanup} line(s) in ${r.cleanupRepos} repo(s)` : '-'} |`);
const t = rows.reduce((a, r) => ({ files: a.files + r.files, lines: a.lines + r.lines, repos: a.repos + r.repos, cleanup: a.cleanup + r.cleanup }), { files: 0, lines: 0, repos: 0, cleanup: 0 });
console.log(`| **All ${rows.length}** | **${t.files}** | **${t.lines}** | **${t.repos}** (repo edits) | **${t.cleanup} lines** |`);
