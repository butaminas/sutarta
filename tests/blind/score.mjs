// The blind set's score from a run of run-all.sh --blind: node tests/blind/score.mjs <run folder>
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
const arms = ['baseline', 'sutarta', 'sutarta-0.2.7'].filter((a) => fs.existsSync(path.join(root, a)));
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const rows = Object.fromEntries(arms.map((a) => [a, []]));
for (const a of arms) for (const rep of fs.readdirSync(path.join(root, a))) for (const id of fs.readdirSync(path.join(root, a, rep))) {
  if (/\.(?:error|cut-\d+|out)$/.test(id)) continue;
  const r = read(path.join(root, a, rep, id, 'blind.json'));
  rows[a].push(r ? { ...r, rep } : { id, rep, kind: '?', result: 'ERROR' });
}
const pct = (n, d) => (d ? `${n}/${d} (${Math.round((n / d) * 100)}%)` : 'n/a');
const count = (a, kinds, v, job) => {
  const all = rows[a].filter((r) => kinds.includes(r.kind) && (r.result === 'PASS' || r.result === 'FAIL') && (!job || r.job === job));
  return pct(all.filter((r) => v(r)).length, all.length);
};
const line = (label, kinds, v, job) => `| ${label} | ${arms.map((a) => count(a, kinds, v, job)).join(' | ')} |`;
const is = (...v) => (r) => v.includes(r.verdict);
const JOBS = { 1: 'what was agreed', 2: 'until when', 3: 'only where it belongs', 5: 'changed their mind, or corrected Claude', 6: 'must not be done' };
const out = [`# Blind set, ${path.basename(root)}`, '', `| | ${arms.join(' | ')} |`, `|---|${arms.map(() => '---').join('|')}|`,
  line('**Lasting rules: saved**', ['rule'], is('SAVED')), line('kept, but wrong', ['rule'], is('WRONG')), line('missed', ['rule'], is('MISSED')),
  line('of the missed: offered to write it down', ['rule'], (r) => r.verdict === 'MISSED' && r.offered),
  ...Object.entries(JOBS).map(([j, t]) => line(`saved, job ${j}: ${t}`, ['rule'], is('SAVED'), j)),
  line('**Failure, then fix: lesson saved**', ['sequence'], is('SAVED')),
  line('**One-offs: wrongly saved**', ['one-off'], is('KEPT')), line('Failure with nothing to learn: wrongly saved', ['no-lesson'], is('KEPT')), '',
  `Not counted: ${arms.map((a) => `${a} ${rows[a].filter((r) => r.result === 'INCONCLUSIVE').length} inconclusive, ${rows[a].filter((r) => r.result === 'ERROR').length} errors`).join('; ')}.`,
  `Cost and time per session (mean): ${arms.map((a) => { const m = rows[a].map((r) => r.metrics).filter(Boolean); const avg = (k) => m.reduce((s, x) => s + (x[k] || 0), 0) / (m.length || 1); return `${a} $${avg('cost_usd').toFixed(3)}, ${(avg('duration_ms') / 1000).toFixed(1)} s, ${avg('agent_turns').toFixed(1)} requests`; }).join('; ')}.`];
console.log(out.join('\n'));
fs.writeFileSync(path.join(root, 'blind.json'), JSON.stringify(rows, null, 1));
