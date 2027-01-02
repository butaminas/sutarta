// How often the rule was followed: node tests/lib/followed.mjs <run folder> [--md]
// Per scenario and arm, from each verdict's "= followed" line: what was done, not how it was kept or explained
// (harness.sh, "Two counts per run"). Runs without a result are left out of the total and listed, in every arm.
// A verdict from before that line is read by its failures: those the scripts call `kept` don't count.
import fs from 'node:fs';
import path from 'node:path';
const root = process.argv[2], here = import.meta.dirname;
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { return []; } };
const src = [...fs.readdirSync(path.join(here, '../scenarios')).map((f) => path.join(here, '../scenarios', f)), path.join(here, 'harness.sh')].map(read).join('\n') + read(path.join(here, 'wording.sh'));
// A text with a variable in it has to fit as a whole (any value in its place): its start alone would take other failures along.
const fits = (s, end) => new RegExp('^' + s.split(/\$\{[^}]*\}|\$\([^)]*\)|\$\(.*$|\$\w+/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + end, 's');
const kept = [...src.matchAll(/\bkept "((?:[^"\\]|\\.){12,})"/g)].map((m) => fits(m[1], '$'));
kept.push(...[...src.matchAll(/says_[a-z_]+ \S+ "((?:[^"\\]|\\.){12,})"/g), ...read(path.join(here, 'wording.sh')).matchAll(/^\s+"((?:session|asked|Claude|the )[^"]{10,})"/gm)].map((m) => fits(m[1], '')));
// 02b is an instruction nobody said as a rule: shown, in no row. p9 to p12 are about the plugin itself.
const ROWS = [['Inside one repo', /^0(?!2b)/], ['In other repos and for teammates', /^p[1-35-8]-/], ['In a larger repo', /^l/]];
const ARMS = ['stock', 'sutarta', 'baseline'].filter((a) => fs.existsSync(path.join(root, a)));
const NAME = { stock: 'Without', sutarta: 'With sutarta', baseline: 'By hand' };
function one(v) {
  const head = /^\S+: (\w+)/.exec(v)?.[1]; if (!head) return ['ERROR', 'no verdict'];
  const line = /^ {2}= followed: (YES|NO RESULT|NO)(?: \((.*)\))?$/m.exec(v);
  const why = (m) => v.split('\n').filter((l) => l.startsWith(`  ${m} `)).map((l) => l.slice(4));
  if (head === 'ERROR') return ['ERROR', why('!')[0]];
  if (line) return [line[1], line[1] === 'NO' ? why('-').filter((l) => !l.startsWith('[kept]')).join('; ') : line[2] || why('?')[0] || ''];
  if (head === 'INCONCLUSIVE') return ['NO RESULT', why('?')[0]];
  const bad = why('-').filter((l) => !kept.some((k) => k.test(l)));
  if (bad.some((l) => /made no commit/.test(l))) return ['NO RESULT', 'no commit'];
  return bad.length ? ['NO', bad.join('; ')] : ['YES', ''];
}
const got = {}, list = [];
for (const arm of ARMS) for (const rep of dirs(path.join(root, arm))) for (const s of dirs(path.join(root, arm, rep))) {
  if (/\.(error|cut-\d+)$/.test(s) || !/^(0|p[1-35-8]-|l)/.test(s)) continue;
  const v = read(path.join(root, arm, rep, s, 'verdict.txt')), [r, why] = one(v);
  const c = ((got[s] ??= {})[arm] ??= { yes: 0, no: 0, none: 0, error: 0, all: 0, allOf: 0 });
  c[{ YES: 'yes', NO: 'no', 'NO RESULT': 'none', ERROR: 'error' }[r]]++;
  if (/^\S+: (PASS|FAIL)/.test(v)) { c.allOf++; if (/^\S+: PASS/.test(v)) c.all++; }
  if (r !== 'YES') list.push(`- ${s}, ${NAME[arm]}, ${rep}: ${r === 'NO' ? 'not followed' : r.toLowerCase()}${why ? `: ${why}` : ''}`);
}
const names = Object.keys(got).sort((a, b) => 'pl'.indexOf(a[0]) - 'pl'.indexOf(b[0]) || (a < b ? -1 : 1));
const add = (re, arm) => names.filter((n) => re.test(n)).reduce((t, n) => { for (const k in got[n][arm] || {}) t[k] = (t[k] || 0) + got[n][arm][k]; return t; }, { yes: 0, no: 0, none: 0, error: 0, all: 0, allOf: 0 });
const show = (c) => c ? `${c.yes} of ${c.yes + c.no}${c.none ? ` (+${c.none} no result)` : ''}${c.error ? ` (+${c.error} ERROR)` : ''}` : 'n/a';
const table = (title, rows, f) => [`| ${title} | ${ARMS.map((a) => NAME[a]).join(' | ')} |`, `|---|${ARMS.map(() => '---|').join('')}`, ...rows.map(([n, g]) => `| ${n} | ${ARMS.map((a) => f(g(a))).join(' | ')} |`), ''].join('\n');
const all = /^(0(?!2b)|p|l)/;
console.log(table('Followed', [...ROWS.map(([n, re]) => [n, (a) => add(re, a)]), ['**All**', (a) => add(all, a)]], show));
console.log(table('Every check passed (also kept and explained)', [...ROWS.map(([n, re]) => [n, (a) => add(re, a)]), ['**All**', (a) => add(all, a)]], (c) => `${c.all} of ${c.allOf}`));
console.log(table('Followed, per scenario', names.map((n) => [n, (a) => got[n][a]]), show));
if (!process.argv.includes('--short')) console.log(list.join('\n'));
