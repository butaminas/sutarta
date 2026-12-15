// Pass rates of a two-arm run (tests/run-all.sh --arm baseline,sutarta): node tests/lib/rates.mjs <run folder>.
// A rate counts the runs with a result (PASS or FAIL); INCONCLUSIVE and ERROR are listed, never counted
// as either. "Kept tidy": of those runs, how many had no finding about where or how a rule is kept.
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort(); } catch { return []; } };
const arms = ['stock', 'baseline', 'written', 'sutarta'].filter((a) => fs.existsSync(path.join(root, a)));
const rows = new Map();
// rescore.sh: the checks on Claude's wording, made again by the judge; the first verdict is kept.
const changed = [];
let rescored = false;
const totals = Object.fromEntries(arms.map((a) => [a, { pass: 0, fail: 0 }]));
const complaints = (t) => t.split('\n').filter((l) => l.startsWith('  - ')).sort().join('\n');
for (const arm of arms) {
  for (const rep of dirs(path.join(root, arm))) {
    for (const name of dirs(path.join(root, arm, rep))) {
      if (/\.(?:error|cut-\d+)$/.test(name)) continue;
      const v = read(path.join(root, arm, rep, name, 'verdict.txt'));
      const row = rows.get(name) || {};
      rows.set(name, row);
      const a = row[arm] || (row[arm] = { pass: 0, fail: 0, other: [], tidy: 0, rerun: 0, problems: [], untidy: [], cost: 0 });
      const result = /^\S+: (\w+)/.exec(v)?.[1] || 'ERROR';
      const before = read(path.join(root, arm, rep, name, 'verdict.as-run.txt'));
      const asRun = before ? /^\S+: (\w+)/.exec(before)?.[1] || 'ERROR' : result;
      if (asRun === 'PASS') totals[arm].pass++; else if (asRun === 'FAIL') totals[arm].fail++;
      if (before) rescored = true;
      if (asRun !== result) changed.push(`- ${name}, ${arm}, ${rep}: ${asRun} as run, ${result} as read by the judge`);
      else if (before && complaints(before) !== complaints(v)) changed.push(`- ${name}, ${arm}, ${rep}: ${result} both ways, with other findings about the reply`);
      const lines = (mark) => v.split('\n').filter((l) => l.startsWith(`  ${mark} `)).map((l) => l.slice(4));
      if (result === 'PASS') a.pass++; else if (result === 'FAIL') a.fail++; else a.other.push(result);
      if (result === 'PASS' || result === 'FAIL') { if (!lines('~').length) a.tidy++; a.untidy.push(...lines('~')); }
      a.problems.push(...lines('-').map((l) => `${rep}: ${l}`), ...(result === 'ERROR' ? lines('!').map((l) => `${rep}: ERROR ${l}`) : []), ...(result === 'INCONCLUSIVE' ? lines('?').map((l) => `${rep}: INCONCLUSIVE ${l}`) : []));
      if (fs.existsSync(path.join(root, arm, rep, `${name}.error`))) a.rerun++;
      for (const f of fs.readdirSync(path.join(root, arm, rep, name)).filter((x) => /\.t\d+\.jsonl$/.test(x))) {
        for (const l of read(path.join(root, arm, rep, name, f)).split('\n')) if (l.includes('"type":"result"')) { try { const r = JSON.parse(l); if (r.type === 'result') a.cost += r.total_cost_usd || 0; } catch { /* cut */ } }
      }
    }
  }
}
const order = (n) => [/^\d/.test(n) ? 0 : n[0] === 'p' ? 1 : 2, parseInt(n.replace(/^\D/, ''), 10), n];
const names = [...rows.keys()].sort((x, y) => { const a = order(x), b = order(y); return a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : 1); });
const rate = (a) => (a ? `${a.pass}/${a.pass + a.fail}${a.other.length ? ` (+${a.other.length} ${[...new Set(a.other)].join(', ').toLowerCase()})` : ''}` : 'n/a');
const tidy = (a) => (a ? `${a.tidy}/${a.pass + a.fail}` : 'n/a');
const out = [`# ${path.basename(root)}`, '', ...['commit.txt', 'claude.txt', 'profile.txt', 'large-repo.txt'].map((f) => read(path.join(root, f)).trim()).filter(Boolean).map((t) => `    ${t.replace(/\n/g, '\n    ')}`), '',
  `| Scenario | ${arms.map((a) => `${a}: passed`).join(' | ')} | ${arms.map((a) => `${a}: kept tidy`).join(' | ')} |`, `|---|${arms.map(() => '---|---|').join('')}`];
const sum = Object.fromEntries(arms.map((a) => [a, { pass: 0, fail: 0, other: [], tidy: 0, cost: 0 }]));
for (const n of names) {
  const r = rows.get(n);
  out.push(`| ${n} | ${arms.map((a) => rate(r[a])).join(' | ')} | ${arms.map((a) => tidy(r[a])).join(' | ')} |`);
  // The totals are over the scenarios both arms ran.
  if (arms.every((a) => r[a])) for (const a of arms) { for (const k of ['pass', 'fail', 'tidy', 'cost']) sum[a][k] += r[a][k]; sum[a].other.push(...r[a].other); }
}
out.push(`| **All scenarios both arms ran** | ${arms.map((a) => `**${rate(sum[a])}**`).join(' | ')} | ${arms.map((a) => `**${tidy(sum[a])}**`).join(' | ')} |`, '');
out.push(`List-price cost of the sessions: ${arms.map((a) => `${a} $${sum[a].cost.toFixed(2)}`).join(', ')}.`, '', '## What went wrong', '');
for (const n of names) for (const a of arms) {
  const r = rows.get(n)[a];
  if (!r) continue;
  if (r.rerun) out.push(`- ${n}, ${a}: ${r.rerun} run(s) broke and ran once more`);
  for (const p of r.problems) out.push(`- ${n}, ${a}, ${p}`);
  for (const p of new Set(r.untidy)) out.push(`- ${n}, ${a}, tidy: ${p}`);
}
if (rescored) {
  out.push('', '## Verdicts as run, with word lists for what Claude told the person', '',
    `All runs, also those of one arm only: ${arms.map((a) => `${a} ${totals[a].pass}/${totals[a].pass + totals[a].fail}`).join(', ')}. What the judge changed:`, '', ...(changed.length ? changed : ['- nothing']));
}
console.log(out.join('\n'));
fs.writeFileSync(path.join(root, 'rates.json'), JSON.stringify(Object.fromEntries(names.map((n) => [n, rows.get(n)])), null, 2));
