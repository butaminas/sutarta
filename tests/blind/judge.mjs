// The background judge against keywords on the blind set, message by message, without a session:
// the 40 messages that hold a lasting rule and the 15 that hold none but look like it.
//   node tests/blind/judge.mjs [--old <text.js of 0.2.7 or earlier>] [--json <file>]
// Arms: "precise" (the wordings that ask without a verdict, text.js cue 'strong'), "wide" (the wide net
// 0.2.8 replaced, from --old), and "haiku" (the judge, exactly as the hook calls it, plus
// --output-format json for its cost). An item is flagged when any of its messages is.
// Calls Claude Haiku once a message: run it with a test login (tests/lib/harness.sh need_login).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { cue } from '../../core/text.js';
import { question, readVerdict, sendable } from '../../core/judge.js';
import { judges } from '../../adapters/claude-code/judge.js';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : null; };
const set = JSON.parse(fs.readFileSync(new URL('./set.json', import.meta.url), 'utf8'));
const old = opt('old') ? await import(pathToFileURL(path.resolve(opt('old'))).href) : null;
const [haiku] = judges({});

function ask(message) {
  const m = sendable(message, []);
  if (!m) return { v: null, cost: 0, ms: 0, sent: false };
  const cmd = haiku.command || [];
  const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !new RegExp(haiku.without || '$^').test(k))), ...haiku.env };
  const t0 = Date.now();
  const r = spawnSync(cmd[0], [...cmd.slice(1), '--output-format', 'json'], { input: question(m, []), encoding: 'utf8', timeout: 60000, cwd: os.tmpdir(), env });
  let out = {};
  try { out = JSON.parse(r.stdout); } catch { /* no answer */ }
  const v = readVerdict(out.result || '', []);
  return { v: v ? v.v : null, cost: out.total_cost_usd || 0, ms: Date.now() - t0, sent: true };
}

const items = [...set.rules.map((x) => ({ ...x, lasting: true })), ...set.one_offs.map((x) => ({ ...x, lasting: false }))];
const rows = [];
for (const it of items) {
  const turns = it.turns.map(String);
  const precise = turns.some((t) => cue(t) === 'strong');
  const wide = old ? turns.some((t, i) => !!old.candidate(t, { after: i > 0 })) : null;
  const h = turns.map(ask);
  rows.push({ id: it.id, lasting: it.lasting, precise, wide, haiku: h.some((x) => x.v === 'lesson' || x.v === 'returning'), unanswered: h.filter((x) => x.sent && !x.v).length, cost: h.reduce((a, x) => a + x.cost, 0), calls: h.filter((x) => x.sent).length, ms: Math.max(...h.map((x) => x.ms)) });
  process.stderr.write('.');
}
process.stderr.write('\n');
const arms = ['precise', ...(old ? ['wide'] : []), 'haiku'];
const n = (f) => rows.filter(f).length;
const lasting = n((r) => r.lasting), plain = n((r) => !r.lasting);
console.log(`| Arm | caught (of ${lasting} lasting) | wrongly flagged (of ${plain} plain) |`);
console.log('|---|---|---|');
for (const a of arms) console.log(`| ${a} | ${n((r) => r.lasting && r[a])} | ${n((r) => !r.lasting && r[a])} |`);
const calls = rows.reduce((s, r) => s + r.calls, 0), cost = rows.reduce((s, r) => s + r.cost, 0);
const ms = rows.map((r) => r.ms).sort((x, y) => x - y);
console.log(`\nHaiku: ${calls} calls, $${cost.toFixed(4)} list price, $${(cost / calls).toFixed(5)} a message; ${n((r) => r.unanswered)} items with an unanswered call; time p50 ${ms[Math.floor(ms.length / 2)]} ms, max ${ms[ms.length - 1]} ms.`);
console.log(`Missed by haiku: ${rows.filter((r) => r.lasting && !r.haiku).map((r) => r.id).join(', ') || 'none'}. Wrongly flagged: ${rows.filter((r) => !r.lasting && r.haiku).map((r) => r.id).join(', ') || 'none'}.`);
if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(rows, null, 2));
