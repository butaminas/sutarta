// Replays a SUTARTA_TRACE file through run.sh, as Claude Code calls it, and prints the time per hook
// (wall time of `sh run.sh <event>`, Node start included) by event and tool, with what the trace
// itself recorded (time in the engine, context characters).
//   node tests/bench/replay.mjs <trace.jsonl> [--data <plugin data folder>] [--times N] [--json]
// The data folder is copied first, so a replay never changes the run it measures. Without it, a
// fresh one is used (nothing kept: every hook sees an empty store).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RUN = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../adapters/claude-code/run.sh');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const file = args[0];
if (!file || !fs.existsSync(file)) { console.error('usage: replay.mjs <trace.jsonl> [--data DIR] [--times N] [--json]'); process.exit(2); }
const times = Number(opt('--times', 1));
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'sutarta-replay-'));
if (opt('--data')) fs.cpSync(opt('--data'), data, { recursive: true });

// A copied folder is "just changed" for two seconds, when every listing re-checks each file: real
// warm starts don't look like that, so wait it out.
if (opt('--data')) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2500);
const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const groups = new Map();
const add = (k, v) => { if (!groups.has(k)) groups.set(k, { wall: [], engine: [], ctx: 0, n: 0 }); const g = groups.get(k); g.n++; if (v.wall != null) g.wall.push(v.wall); if (v.engine != null) g.engine.push(v.engine); g.ctx += v.ctx || 0; };
const inputOf = (l) => JSON.stringify({ ...l.input, ...(l.transcript ? { transcript_path: l.transcript } : {}), ...(l.tool_use_id ? { tool_use_id: l.tool_use_id } : {}) });
const runOne = (l, traceFile = '') => spawnSync('sh', [RUN, l.event], { input: inputOf(l), encoding: 'utf8', env: { ...process.env, SUTARTA_DATA: data, SUTARTA_TRACE: traceFile } });
// One pass that isn't measured: a first listing builds each index (a real session has them).
for (const l of lines) if (l.input) runOne(l);
for (const l of lines) {
  // A synthetic line (added by a scenario, not from the run): whether Node ran is what run.sh traces now.
  let fast = l.fast;
  if (l.synthetic && l.input) {
    const t = path.join(data, 'synthetic-trace.jsonl');
    fs.rmSync(t, { force: true });
    runOne(l, t);
    try { fast = JSON.parse(fs.readFileSync(t, 'utf8').trim().split('\n').pop()).fast === true; } catch { fast = false; }
  }
  const key = `${l.event}${l.tool ? ` ${l.tool}` : ''}${fast ? ' (no Node)' : ''}${l.source ? ` (${l.source})` : ''}`;
  if (!l.input) { add(key, { engine: l.fast ? 0 : l.ms, ctx: l.ctx }); continue; }
  for (let i = 0; i < times; i++) {
    const a = process.hrtime.bigint();
    runOne(l);
    add(key, { wall: Number(process.hrtime.bigint() - a) / 1e6, engine: i === 0 ? l.ms : null, ctx: i === 0 ? l.ctx : 0 });
  }
}
const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] * 10) / 10; };
// wall total: what the hooks of this kind took in the run (every sample, divided by --times).
const rows = [...groups.entries()].map(([k, g]) => ({ hook: k, calls: g.n / (g.wall.length ? times : 1), 'wall p50 ms': pct(g.wall, 50), 'wall p95 ms': pct(g.wall, 95),
  'wall total ms': g.wall.length ? Math.round(g.wall.reduce((a, b) => a + b, 0) / times) : null, 'engine p95 ms': pct(g.engine, 95), 'ctx chars': g.ctx }));
if (args.includes('--json')) console.log(JSON.stringify(rows)); else console.table(rows);
fs.rmSync(data, { recursive: true, force: true });
