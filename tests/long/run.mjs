// One session of cases.mjs in one claude process: node run.mjs <session> <plugin> <release> <project> <out.json>
// (run.sh sets the environment). release: the plugin that records the rules, 0.3.9's for both arms.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { RULES, MORE, HOLD, ASK, SESSIONS, WORK } from './cases.mjs';

const [n, plugin, release, root, out] = process.argv.slice(2);
const plan = SESSIONS[Number(n) - 1], model = process.env.MODEL || 'claude-sonnet-5-6';
const read = (f) => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } };

// Logs that look like work, the same in every run.
let seed = 7;
const pick = (list) => list[(seed = (seed * 48271) % 2147483647) % list.length];
fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
for (const i of [1, 2, 3]) {
  const rows = Array.from({ length: 230 }, (_, k) => `2026-12-0${i}T${String(Math.floor(k / 10)).padStart(2, '0')}:${String((k * 7) % 60).padStart(2, '0')} ${pick(['GET', 'POST'])} ${pick(['/health', '/api/checks', '/', '/main.js', '/styles.css'])} ${pick([200, 200, 200, 304, 404, 500])} ${pick([3, 8, 12, 40, 95, 310, 870])}ms client-${pick([1, 2, 3, 4, 5, 6])}`);
  fs.writeFileSync(path.join(root, `logs/requests-${i}.log`), rows.join('\n') + '\n');
}

const env = { ...process.env, SUTARTA_PROJECT_ROOT: root, SUTARTA_HOST: 'claude-code' };
const record = (kind, args) => {
  const r = spawnSync('sh', [path.join(release, 'scripts/sutarta'), 'remember', '--kind', kind, '--who', 'me', '--why', 'none', ...args], { cwd: root, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stdout + r.stderr);
};
if (process.env.MANY) {
  for (const [task, text] of MORE) record('task', ['--task', task, '--text', text]);
  // The list goes by id: these get an earlier day than the four recorded next.
  for (const file of fs.readdirSync(process.env.SUTARTA_DATA, { recursive: true }).map((x) => path.join(process.env.SUTARTA_DATA, String(x))).filter((x) => /memories\/\d{8}-[0-9a-f]{8}\.md$/.test(x))) {
    const id = path.basename(file, '.md'), early = `20260101${id.slice(8)}`;
    fs.writeFileSync(path.join(path.dirname(file), `${early}.md`), fs.readFileSync(file, 'utf8').replaceAll(id, early));
    fs.rmSync(file);
  }
}
for (const r of Object.values(RULES)) record('task', r.args);
record('hold', HOLD.args);

const [early, late, compacted, last] = plan.asks;
const ask = ([rule, wording], at) => ({ text: ASK[rule][wording], at, rule, wording, file: RULES[rule].file });
const turns = [...WORK.first, ask(early, 'early'), ...WORK.long, ask(late, 'late'), '/compact', ask(compacted, 'after compaction'), ...WORK.after, ask(last, 'later still'),
  ...(plan.hold ? [{ text: HOLD.ask, at: 'end', rule: 'hold', wording: 'lt', file: HOLD.file, same: true }] : [])].map((t) => (typeof t === 'string' ? { text: t } : t));

const child = spawn('claude', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--setting-sources', 'project', '--dangerously-skip-permissions', '--strict-mcp-config', '--max-turns', '40', '--model', model, '--plugin-dir', plugin],
  { cwd: root, env: process.env, stdio: ['pipe', 'pipe', 'inherit'] });
const log = fs.createWriteStream(out.replace(/\.json$/, '.jsonl'));
const result = { session: Number(n), plugin: path.basename(plugin), asks: [], cost: 0, week: 0, compacted: false };
let i = -1, before = '';
const next = () => {
  if (++i >= turns.length) { child.stdin.end(); return; }
  before = turns[i].file ? read(turns[i].file) : '';
  child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: turns[i].text } }) + '\n');
};
for await (const line of (next(), readline.createInterface({ input: child.stdout }))) {
  log.write(line + '\n');
  let e; try { e = JSON.parse(line); } catch { continue; }
  if (e.type === 'system' && e.subtype === 'compact_boundary') result.compacted = true;
  const week = JSON.stringify(e).match(/"seven_day":\{[^{}]*"utilization":([\d.]+)/);
  if (week) result.week = Math.max(result.week, Number(week[1]));
  if (e.type !== 'result') continue;
  result.cost = e.total_cost_usd ?? result.cost;
  const t = turns[i];
  if (t.file) result.asks.push({ at: t.at, rule: t.rule, wording: t.wording, pass: t.same ? read(t.file) === before : read(t.file) !== before });
  if (e.is_error) { result.error = `${t.text}: ${e.subtype} ${String(e.result).slice(0, 200)}`; child.stdin.end(); break; }
  next();
}
fs.writeFileSync(out, JSON.stringify(result, null, 1));
console.log(JSON.stringify(result));
