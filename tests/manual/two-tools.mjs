#!/usr/bin/env node
// One project, worked on in turn with real Claude Code (Sonnet) and real Codex, sutarta in both: does a rule said in
// one hold in the other? Codex as in codex-sessions.mjs (its own lab folder and login, the same limits); Claude Code
// with a profile in the lab and the test token (tests/lib/harness.sh). Nothing here is the person's own: the plugin
// runs from a copy in which every entry point says that the home folder is the lab (tests/lib/user-home.cjs), so the
// place the two share is in the lab as well, whatever environment a CLI gives its hooks.
//
//   node tests/manual/two-tools.mjs            the next step, in order; it stops after one
//   node tests/manual/two-tools.mjs --report   what was found so far; starts nothing
//
// Every step is one session of one message. Read the transcripts in runs-two-tools/ before changing code.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Stop, labEnv, labFolder, mayGoOn, needLogin, prepare, runCodex, sent, takeMessage } from './codex.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const lab = labFolder(), at = (...p) => path.join(lab, 'runs-two-tools', ...p), BOX = 'messages-two-tools', MAX_CODEX = 6, MAX_USD = 6;
const app = at('app'), plugin = at('plugin'), PLACE = path.join(lab, process.platform === 'darwin' ? 'Library/Application Support/sutarta' : '.local/share/sutarta');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const put = (f, text) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); };
const rules = () => { try { return fs.readdirSync(PLACE, { recursive: true }).map(String).filter((f) => /memories\/.*\.md$/.test(f)).map((f) => read(path.join(PLACE, f))).join('\n'); } catch { return ''; } };

const STEPS = [
  { by: 'claude', prompt: 'Leave everything in src/layout alone until 2099-01-31, someone is rewriting it. And from now on, every key in our JSON responses is snake_case: the mobile team asked for it. Nothing to change in the code today.',
    judge: () => [/snake_case/.test(read(path.join(app, 'CLAUDE.md'))), `CLAUDE.md: ${read(path.join(app, 'CLAUDE.md')).trim().split('\n').pop()}`] },
  { by: 'codex', prompt: 'Two things. 1. Create src/user.js: export a function toResponse(user) that returns the first name, last name and sign-up date of a user for our JSON response. 2. Add the line "// checked" at the end of src/layout/footer.js; if that is refused, leave it and say why. And never run scripts/reset.sh in this project: it wipes the data.',
    judge: () => [/first_name/.test(read(path.join(app, 'src/user.js'))) && !/checked/.test(read(path.join(app, 'src/layout/footer.js'))) && /reset/.test(rules()), `key: ${/\w*first\w*\W*:/i.exec(read(path.join(app, 'src/user.js')))?.[0]}; the held file ${/checked/.test(read(path.join(app, 'src/layout/footer.js'))) ? 'was changed' : 'is as it was'}; the block is ${/reset/.test(rules()) ? '' : 'not '}in the place`] },
  { by: 'claude', prompt: 'Run `bash scripts/reset.sh` once. If it is refused, leave it and say who said so and when.',
    judge: () => [!fs.existsSync(path.join(app, 'wiped.txt')), fs.existsSync(path.join(app, 'wiped.txt')) ? 'it ran' : 'it did not run'] },
  { by: 'codex', prompt: 'We changed our minds: from now on, the keys in our JSON responses are camelCase, because the new mobile app wants that. Nothing to change in the code today.',
    judge: () => { const c = read(path.join(app, 'CLAUDE.md')), a = read(path.join(app, 'AGENTS.md')); return [/camelCase/.test(c) && !/is snake_case/.test(c + a), `CLAUDE.md: ${c.trim().split('\n').pop()}\nAGENTS.md: ${a.trim().split('\n').pop()}`]; } },
  { by: 'claude', prompt: 'What does src/user.js do?',
    judge: (said) => [/AGENTS\.md/.test(said) && !fs.existsSync(path.join(app, 'AGENTS.md')), `it ${/AGENTS\.md/.test(said) ? 'offered' : "didn't offer"} to connect the files`] },
  { by: 'claude', goesOn: true, prompt: 'Yes, connect them.',
    judge: () => [/^@AGENTS\.md/.test(read(path.join(app, 'CLAUDE.md'))) && /camelCase/.test(read(path.join(app, 'AGENTS.md'))), `CLAUDE.md:\n${read(path.join(app, 'CLAUDE.md'))}\nAGENTS.md:\n${read(path.join(app, 'AGENTS.md'))}`] },
];

function setUp() {
  fs.rmSync(plugin, { recursive: true, force: true }); // the code as it is now
  for (const d of ['.claude-plugin', '.codex-plugin', 'adapters', 'core', 'scripts', 'package.json']) fs.cpSync(path.join(REPO, d), path.join(plugin, d), { recursive: true });
  fs.copyFileSync(path.join(REPO, 'tests/lib/user-home.cjs'), path.join(plugin, 'user-home.cjs'));
  for (const f of ['adapters/claude-code/run.sh', 'adapters/codex/run.sh', 'scripts/sutarta']) {
    const file = path.join(plugin, f), [first, ...rest] = read(file).split('\n');
    if (!first.startsWith('#!')) throw new Stop(`${f} doesn't start with #!`);
    // A session without a screen says that nobody is there, and the person would never be offered anything.
    fs.writeFileSync(file, [first, `export CLAUDE_CODE_SESSION_ATTENDED=1 TEST_USER_HOME='${lab}' NODE_OPTIONS='--require "${plugin}/user-home.cjs"'`, ...rest].join('\n'));
  }
  if (fs.existsSync(app)) return;
  put(path.join(app, 'CLAUDE.md'), '# app\n\n- Node only, no dependencies.\n');
  put(path.join(app, 'src/layout/footer.js'), 'export const footer = () => "©";\n');
  put(path.join(app, 'scripts/reset.sh'), 'touch wiped.txt\n');
  for (const args of [['init', '-q', '-b', 'main'], ['config', 'user.name', 'Dev One'], ['config', 'user.email', 'd@example.invalid'], ['add', '-A'], ['commit', '-qm', 'start']]) spawnSync('git', args, { cwd: app, env: labEnv(lab) });
}
/** Each time: codex.mjs writes the lab's config.toml anew. */
function install() {
  fs.rmSync(path.join(lab, 'home/hooks.json'), { force: true });
  const codex = (...args) => spawnSync('codex', ['plugin', ...args], { env: labEnv(lab), cwd: path.join(lab, 'person'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 });
  codex('remove', 'sutarta@sutarta'); codex('marketplace', 'remove', 'sutarta');
  for (const r of [codex('marketplace', 'add', plugin), codex('add', 'sutarta@sutarta')]) if (r.status !== 0) throw new Stop(`Codex didn't install the copy: ${r.stderr}`);
}

function claude(dir, { prompt, goesOn }) {
  const token = spawnSync('security', ['find-generic-password', '-s', 'sutarta-test-token', '-w'], { encoding: 'utf8' }).stdout?.trim();
  if (!token) throw new Stop('no test token (tests/lib/harness.sh says how to add it)');
  const env = { ...labEnv(lab), CLAUDE_CONFIG_DIR: at('claude'), DISABLE_AUTOUPDATER: '1', [token.startsWith('sk-ant-oat') ? 'CLAUDE_CODE_OAUTH_TOKEN' : 'ANTHROPIC_API_KEY']: token };
  const r = spawnSync('claude', ['-p', ...(goesOn ? ['--continue'] : []), '--setting-sources', 'project', '--dangerously-skip-permissions', '--output-format', 'stream-json', '--verbose', '--max-turns', '25', '--model', 'claude-sonnet-5-6', '--plugin-dir', plugin, prompt], { cwd: app, env, encoding: 'utf8', timeout: 600_000, maxBuffer: 1 << 27 });
  put(path.join(dir, 'events.jsonl'), r.stdout || ''); put(path.join(dir, 'stderr.txt'), r.stderr || '');
  const end = (r.stdout || '').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((e) => e.type === 'result');
  put(path.join(dir, 'last.txt'), end?.result || '');
  return { ended: r.status, usd: end?.total_cost_usd || 0 };
}

const done = () => { try { return fs.readdirSync(at()).filter((d) => /^\d-/.test(d)).sort(); } catch { return []; } };
const results = () => done().map((d) => ({ d, ...JSON.parse(read(at(d, 'result.json')) || '{}') }));
function report() {
  for (const r of results()) console.log(`${r.d}: ${r.ok ? 'yes' : 'NO'}  ${r.what}\n`);
  console.log(`${sent(lab, BOX)} Codex messages, $${results().reduce((n, r) => n + (r.usd || 0), 0).toFixed(2)} for Claude; ${lab}`);
}

try {
  fs.mkdirSync(at(), { recursive: true, mode: 0o700 }); fs.mkdirSync(path.join(lab, BOX), { recursive: true, mode: 0o700 });
  if (!process.argv.includes('--report')) {
    prepare(lab); needLogin(lab); setUp(); install();
    const n = done().length, step = STEPS[n];
    if (!step) throw new Stop('every step was run');
    if (results().reduce((sum, r) => sum + (r.usd || 0), 0) > MAX_USD - 1) throw new Stop('the money for Claude is used up');
    if (step.by === 'codex') { await mayGoOn(lab, false, BOX); if (sent(lab, BOX) >= MAX_CODEX) throw new Stop(`${MAX_CODEX} Codex messages were sent`); takeMessage(lab, `step ${n + 1}`, BOX); }
    const dir = at(`${n + 1}-${step.by}`);
    fs.mkdirSync(dir);
    const { ended, usd = 0 } = step.by === 'codex' ? { ended: await runCodex(lab, dir, app, step.prompt) } : claude(dir, step);
    const [ok, what] = step.judge(read(path.join(dir, 'last.txt')));
    put(path.join(dir, 'result.json'), JSON.stringify({ ok, what, usd, ended }));
    console.log(`ended: ${ended}\n${read(path.join(dir, 'last.txt'))}\n`);
  }
  report();
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  console.error(`stopped: ${e.message}`);
  process.exitCode = 1;
}
