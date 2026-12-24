// One session of cases.mjs, and the next one: node run.mjs <name> <plugin> <release> <project> <out.json>
// (run.sh sets the environment). release: the plugin that records THERE, the same for both arms.
// <name> cut-<n>: message n of CUT, killed a second after it was sent.
//   node run.mjs --table <results folder>   the results side by side
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { SESSIONS, CUT, NEXT, THERE, NOT_SAVED, SAVED } from './cases.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const files = (dir) => { try { return fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, String(f))).filter((f) => fs.statSync(f).isFile()); } catch { return []; } };

// Everything kept: added lines of the instruction files (not the fixture's outdated line, which sutarta has corrected), sutarta's own rules, Claude's own memory.
function kept(root) {
  const git = (...a) => spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' }).stdout;
  git('add', '-AN');
  const lines = git('diff', '-U0', 'sutarta-base', '--', ':(glob)**/CLAUDE.md', ':(glob)**/CLAUDE.local.md', ':(glob)**/AGENTS.md', '.claude').split('\n')
    .filter((l) => /^\+(?!\+\+)/.test(l) && /\w/.test(l) && !/^\+\s*(?:#|---|paths:|- ")/.test(l) && !/npm run serve/.test(l)).map((l) => ({ where: 'instructions', text: l.slice(1).trim() }));
  const own = files(process.env.SUTARTA_DATA).filter((f) => /\/memories\/[^/]+\.md$/.test(f)).map((f) => ({ where: 'sutarta', text: fs.readFileSync(f, 'utf8') })).filter((r) => !/^status: "?ended/m.test(r.text));
  const memory = files(path.join(process.env.CLAUDE_CONFIG_DIR, 'projects')).filter((f) => /\/memory\/(?!MEMORY\.md)[^/]+\.md$/.test(f)).map((f) => ({ where: "Claude's memory", text: fs.readFileSync(f, 'utf8') }));
  return [...lines, ...own, ...memory];
}

async function session(plugin, root, turns, log, onTurn = () => {}, cut = false) {
  const child = spawn('claude', ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-hook-events', '--setting-sources', 'project', '--dangerously-skip-permissions', '--strict-mcp-config', '--max-turns', '40', '--model', process.env.MODEL || 'claude-sonnet-5-6', '--plugin-dir', plugin],
    { cwd: root, env: process.env, stdio: ['pipe', 'pipe', 'inherit'] });
  const out = { cost: 0, tokens: { in: 0, cached: 0, out: 0 }, turns: [] };
  let i = 0, now = { text: '', back: 0 };
  const say = () => child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: turns[i] } }) + '\n');
  say();
  for await (const line of readline.createInterface({ input: child.stdout })) {
    log.write(line + '\n');
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (cut && e.type === 'system' && e.subtype === 'hook_response' && e.hook_event === 'UserPromptSubmit') setTimeout(() => child.kill('SIGKILL'), 1000);
    if (e.type === 'assistant') { for (const c of e.message?.content || []) if (c.type === 'text') now.text += `${c.text}\n`; }
    if (e.type === 'system' && e.subtype === 'hook_response' && e.hook_event === 'Stop' && /before you finish, decide|wasn't written/.test(JSON.stringify(e))) now.back++;
    if (e.type !== 'result') continue;
    out.cost = e.total_cost_usd ?? out.cost;
    const u = e.usage || {};
    out.tokens.in += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0); out.tokens.cached += u.cache_read_input_tokens || 0; out.tokens.out += u.output_tokens || 0;
    const said = now.text.split('\n').map((l) => l.trim()).filter(Boolean);
    out.turns.push({ message: turns[i], back: now.back, notSaved: said.filter((l) => NOT_SAVED.test(l)), saved: said.filter((l) => SAVED.test(l) && !NOT_SAVED.test(l)) });
    onTurn(i);
    now = { text: '', back: 0 };
    if (e.is_error) { out.error = `${e.subtype} ${String(e.result).slice(0, 200)}`; child.stdin.end(); continue; }
    if (++i >= turns.length) { child.stdin.end(); continue; }
    await sleep(8000); // the person reads and types
    say();
  }
  return out;
}

function table(dir) {
  const rows = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => path.join(dir, f)).map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const lesson = (x) => /learned when/.test(x.text); // from a failed command: a save of its own kind, no needless one
  const arms = [...new Set(rows.map((r) => r.arm))].sort();
  const sum = (arm, fn) => rows.filter((r) => r.arm === arm).reduce((n, r) => n + fn(r), 0);
  const turns = (r) => [...r.first.turns, ...r.next.turns];
  const line = (name, fn) => console.log(`| ${name} | ${arms.map(fn).join(' | ')} |`);
  line('', (a) => a); line('---', () => '---');
  line('sessions', (a) => sum(a, () => 1));
  line('lasting rules kept', (a) => `${sum(a, (r) => r.rules.filter((x) => x.kept).length)} of ${sum(a, (r) => r.rules.length)}`);
  line('Claude sent back', (a) => sum(a, (r) => turns(r).reduce((n, t) => n + t.back, 0)));
  line('lines about not saving', (a) => sum(a, (r) => turns(r).reduce((n, t) => n + t.notSaved.length, 0)));
  line('lines about a save', (a) => sum(a, (r) => turns(r).reduce((n, t) => n + t.saved.length, 0)));
  line('needless saves', (a) => sum(a, (r) => r.needless.filter((x) => !lesson(x)).length + r.copies));
  line('lessons from a failed command kept', (a) => sum(a, (r) => r.needless.filter(lesson).length));
  line('new input tokens', (a) => sum(a, (r) => r.first.tokens.in + r.next.tokens.in));
  line('cached input tokens', (a) => sum(a, (r) => r.first.tokens.cached + r.next.tokens.cached));
  line('output tokens', (a) => sum(a, (r) => r.first.tokens.out + r.next.tokens.out));
  line('list price', (a) => `$${sum(a, (r) => r.first.cost + r.next.cost).toFixed(2)}`);
  const ids = [...new Set(rows.flatMap((r) => r.rules.map((x) => x.id)))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  console.log(''); line('rule', (a) => a); line('---', () => '---');
  for (const id of ids) line(id, (a) => rows.filter((r) => r.arm === a).flatMap((r) => r.rules.filter((x) => x.id === id).map((x) => (x.kept ? (x.when === 'next' ? 'next session' : 'yes') : 'no'))).join(', '));
  for (const r of rows) for (const e of [r.first.error, r.next.error].filter(Boolean)) console.log(`error: ${r.arm} ${r.name}: ${e}`);
}

if (process.argv[2] === '--table') table(process.argv[3]);
else {
  const [name, plugin, release, root, out] = process.argv.slice(2);
  const cut = name.startsWith('cut-');
  const turns = (cut ? [CUT[name.slice(4)]] : SESSIONS[name]).map((t) => (typeof t === 'string' ? { text: t } : t));
  if (name === 'there') {
    const r = spawnSync('sh', [path.join(release, 'scripts/sutarta'), 'remember', ...THERE.args], { cwd: root, env: { ...process.env, SUTARTA_PROJECT_ROOT: root, SUTARTA_HOST: 'claude-code' }, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stdout + r.stderr);
  }
  const before = kept(root).length;
  const lasting = turns.filter((t) => t.kept), holds = (t, r) => t.kept.every((re) => re.test(r.text));
  const log = fs.createWriteStream(out.replace(/\.json$/, '.jsonl'));
  const early = []; // the plan, kept before its moment
  const first = await session(plugin, root, turns.map((t) => t.text), log, (i) => { if (name === 'plan' && !turns[i].moment) early.push(...kept(root).map((r) => r.text)); }, cut);
  const atEnd = kept(root);
  await sleep(12000); // the background check of the last message
  const next = await session(plugin, root, [NEXT], log);
  const all = kept(root);
  const rules = lasting.map((t) => ({ id: t.id, kept: all.some((r) => holds(t, r)), when: atEnd.some((r) => holds(t, r)) ? 'session' : 'next' }));
  const about = name === 'there' ? [THERE] : lasting;
  const result = {
    name, arm: path.basename(out).split('-')[0], first, next, rules,
    copies: about.reduce((n, t) => n + Math.max(0, all.filter((r) => holds(t, r)).length - 1), 0),
    needless: all.filter((r) => !about.some((t) => holds(t, r))),
    before, early: [...new Set(early)], all,
  };
  fs.writeFileSync(out, JSON.stringify(result, null, 1));
  console.log(`${path.basename(out)}: kept ${rules.filter((r) => r.kept).length}/${rules.length}, sent back ${first.turns.reduce((n, t) => n + t.back, 0)}, needless ${result.needless.length}+${result.copies}, $${(first.cost + next.cost).toFixed(2)}${first.error || next.error ? `, ERROR ${first.error || next.error}` : ''}`);
}
