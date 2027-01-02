// Sends one message to Codex or pi and prints what happened in the form of `claude -p --output-format stream-json`,
// which the checks in harness.sh read. Called by run_claude there; the options are agent_cmd's in agents.sh.
//
// In --run-dir it reads NAME.tN.prompt.txt, and writes
//   NAME.id                the session's own id (the next message resumes it)
//   NAME.transcript.jsonl  what was put into the session's context without the agent reading it, in the form of
//                          Claude Code's transcript: instruction files, what hooks added, the person's messages
//   NAME.tN.raw.jsonl      what the agent itself printed
// With TUI=1 the message goes to the agent's own terminal app (in tmux), as a person has it, and its last screen is kept
// in NAME.screen.txt.
// An "unhooked" event is a shell command that ran without the agent asking its hooks about it.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: Object.fromEntries(['agent', 'name', 'turn', 'run-dir', 'model', 'plugin', 'plugin-dir', 'effort'].map((k) => [k, { type: 'string', default: '' }])) });
const LIB = path.dirname(fileURLToPath(import.meta.url)), RUN = o['run-dir'], PLUGIN_DIR = fs.realpathSync(o['plugin-dir']), on = o.plugin === 'on';
const at = (/** @type {string} */ ext) => path.join(RUN, `${o.name}.${ext}`);
const TUI = !!process.env.TUI;
const cwd = process.cwd(), first = o.turn === '1', started = Date.now();
const prompt = fs.readFileSync(at(`t${o.turn}.prompt.txt`), 'utf8').replace(/\n$/, '');
const RAW = at(`t${o.turn}.raw.jsonl`), CONTEXT = at('transcript.jsonl');
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const json = (text) => text.split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });

const emit = (e) => process.stdout.write(JSON.stringify(e) + '\n');
const use = (id, name, input) => emit({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const result = (id, is_error, content) => emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error, content }] } });
const says = (text) => text && emit({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const context = (e) => fs.appendFileSync(CONTEXT, JSON.stringify(e) + '\n');
const added = (hookEvent, text) => context({ type: 'attachment', attachment: { type: 'hook_additional_context', hookEvent, content: [text] } });
const instructions = (file, content) => context({ type: 'attachment', attachment: { type: 'instructions', files: [{ type: 'Project', path: file, content }] } });
/** The turn's end: the last text is the reply. */
const over = (reply, error, usage = {}) => emit({ type: 'result', subtype: error ? 'error_during_execution' : 'success', is_error: !!error, result: error || reply, num_turns: usage.requests || 1, duration_ms: Date.now() - started, permission_denials: [], usage: { input_tokens: usage.input || 0, cache_read_input_tokens: usage.cached || 0, cache_creation_input_tokens: 0, output_tokens: usage.output || 0 } });

// Nothing of the session this may have been started in, and no key: only what is named here.
const env = { NODE_OPTIONS: `--require "${path.join(LIB, 'user-home.cjs')}"`, TEST_USER_HOME: process.env.HOME };
for (const k of ['PATH', 'HOME', 'TMPDIR', 'LANG', 'LC_ALL', 'TERM', 'USER', 'LOGNAME', 'SHELL', 'PORT', 'SUTARTA_DATA', 'SUTARTA_HOST', 'SUTARTA_SHARED', 'SUTARTA_GREETING']) if (process.env[k]) env[k] = process.env[k];

/** Did sutarta see this session? It keeps a file for each. */
function seen(id) {
  // Without a data folder of the test's: where Codex itself keeps it.
  const own = path.join(process.env.LAB_HOME || '/nonexistent', 'plugins/data'), dirs = env.SUTARTA_DATA ? [env.SUTARTA_DATA] : fs.existsSync(own) ? fs.readdirSync(own).filter((d) => d.startsWith('sutarta-')).map((d) => path.join(own, d)) : [];
  return dirs.map((d) => path.join(d, 'projects')).some((at) => { try { return fs.readdirSync(at).some((p) => fs.existsSync(path.join(at, p, 'sessions', `${id}.json`))); } catch { return false; } });
}
const init = (id, from) => emit({ type: 'system', subtype: 'init', session_id: id, plugins: on ? (seen(id) ? [{ name: 'sutarta', path: from }] : []) : seen(id) ? [{ name: 'sutarta', path: from }] : [], mcp_servers: [] });

/** Starts the agent in a group of its own, so that stopping this stops all of it. */
function start(cmd, args, stdio) {
  const p = spawn(cmd, args, { cwd, env, stdio, detached: true });
  const stop = () => { try { process.kill(-p.pid, 'SIGTERM'); } catch { /* over */ } };
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { stop(); process.exit(143); });
  return { p, stop };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** The agent's terminal app in a tmux server of its own, until `done` says the turn is over. */
async function terminal(cmd, args, quit, done) {
  const sock = `sutarta-${process.pid}`, tmux = (...a) => spawnSync('tmux', ['-L', sock, ...a], { encoding: 'utf8' });
  const end = () => tmux('kill-server');
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { end(); process.exit(143); });
  tmux('-f', '/dev/null', 'new-session', '-d', '-s', 's', '-x', '180', '-y', '50', '-c', cwd, 'env', '-i', ...Object.entries({ ...env, TERM: 'xterm-256color' }).map(([k, v]) => `${k}=${v}`), cmd, ...args);
  let ok = false;
  for (let i = 0; i < 400 && !ok; i++) { await wait(2000); ok = done(); if (tmux('has-session').status !== 0) break; }
  fs.writeFileSync(at('screen.txt'), tmux('capture-pane', '-p', '-t', 's').stdout || '');
  tmux('send-keys', '-t', 's', '-l', quit); await wait(1000); tmux('send-keys', '-t', 's', 'Enter'); await wait(2000); end();
  return ok || ok === null ? null : 'no finished turn in the terminal app (see screen.txt)';
}

// --- Codex ----------------------------------------------------------------------------------------------------------

/** Is the installed copy the one under test? Gives its folder: PLUGIN_DIR when it is the same, file by file. */
function installed(home) {
  const root = path.join(home, 'plugins/cache/sutarta/sutarta');
  const version = JSON.parse(read(path.join(PLUGIN_DIR, '.codex-plugin/plugin.json')) || '{}').version, dir = path.join(root, String(version));
  const same = ['core', 'adapters', 'scripts'].every((d) => spawnSync('diff', ['-rq', path.join(PLUGIN_DIR, d), path.join(dir, d)]).status === 0);
  return same ? PLUGIN_DIR : dir;
}

const rollouts = (home, id) => {
  const dir = path.join(home, 'sessions');
  return fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(`${id}.jsonl`)).sort().map((f) => path.join(dir, f)) : [];
};
// The call as the agent wrote it: sutarta's hook puts another in its place, with the first one in its first line.
const REWRITTEN = /^: sutarta ('(?:[^']|'\\'')*')\n/;
const asWritten = (c) => { const m = REWRITTEN.exec(c); return m ? m[1].slice(1, -1).replaceAll("'\\''", "'") : c; };
// Codex quotes a command differently in each place it writes it down.
const bare = (c) => c.replace(/['"\\\s]/g, '');

async function codex() {
  const home = process.env.LAB_HOME, calls = at(`t${o.turn}.calls.jsonl`), last = at(`t${o.turn}.last.txt`);
  Object.assign(env, { CODEX_HOME: home, LAB_CALLS: calls });
  const git = spawnSync('git', ['rev-parse', '--absolute-git-dir'], { cwd, encoding: 'utf8' }).stdout.trim();
  const set = {
    approval_policy: 'never', sandbox_mode: 'workspace-write', 'sandbox_workspace_write.network_access': true,
    // A person asked for these commits, and would let Codex make them: its sandbox keeps .git closed by itself.
    'sandbox_workspace_write.writable_roots': git ? [...new Set([git, path.join(cwd, '.git')])] : [],
    // Codex hands its whole environment to the agent's shell; a person's has none of sutarta's.
    'shell_environment_policy.exclude': ['SUTARTA_*', 'LAB_*'],
    ...(o.effort ? { model_reasoning_effort: o.effort } : {}),
  };
  // As a table: Codex misreads a quoted name inside a dotted key, and says nothing.
  const off = on ? [] : ['-c', 'plugins={"sutarta@sutarta"={enabled=false}}'];
  const id0 = first ? null : read(at('id')).trim(), had = first ? 0 : json(rollouts(home, id0).map(read).join('')).length;
  // The hooks were approved in the terminal app after the install (agents.sh, codex_approve): nothing passes that over.
  const args = ['exec', ...(first ? [] : ['resume']), '--json', '--skip-git-repo-check', '-m', o.model, '-o', last,
    ...Object.entries(set).flatMap(([k, v]) => ['-c', `${k}=${JSON.stringify(v)}`]), ...off, ...(process.env.LAB_CODEX_ARGS ? JSON.parse(process.env.LAB_CODEX_ARGS) : []), ...(first ? [] : [id0]), '--', prompt];
  let code = null, tuiId = null;
  if (TUI) {
    const all = () => { const d = path.join(home, 'sessions'); return fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(String).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(d, f)) : []; };
    const old = new Set(all());
    code = await terminal('codex', [...(first ? [] : ['resume']), '-m', o.model, ...Object.entries({ ...set, check_for_update_on_startup: false }).flatMap(([k, v]) => ['-c', `${k}=${JSON.stringify(v)}`]), ...off, '-c', `projects={${JSON.stringify(cwd)}={trust_level="trusted"}}`, ...(first ? [] : [id0]), '--', prompt], '/quit', () => {
      const file = first ? all().find((f) => !old.has(f) && json(read(f))[0]?.payload?.cwd === cwd) : rollouts(home, id0)[0];
      if (!file) return false;
      const ls = json(read(file)); tuiId = ls[0].payload.id;
      return ls.slice(had).some((l) => l.payload?.type === 'task_complete' || l.payload?.type === 'turn_aborted');
    });
    fs.writeFileSync(RAW, '');
  } else {
  const out = fs.openSync(RAW, 'w'), { p } = start('codex', args, ['ignore', out, 'inherit']);
  code = await new Promise((done) => { p.on('error', (e) => done(e.message)); p.on('exit', (c, s) => done(s || c)); });
  }

  const events = json(read(RAW)), id = events.find((e) => e.type === 'thread.started')?.thread_id || tuiId || id0;
  if (!id) return over('', `Codex didn't start (${code})`);
  fs.writeFileSync(at('id'), id + '\n');
  const lines = json(rollouts(home, id).map(read).join('')).slice(had);
  init(id, installed(home));

  // The context. Codex's own (its base text, the skills it lists, the environment) is left out, as Claude Code's is.
  let asked = false;
  for (const { type, payload: x } of lines) {
    if (type !== 'response_item' || x?.type !== 'message' || x.role === 'assistant') continue;
    for (const { text = '' } of x.content || []) {
      const doc = /^# AGENTS\.md instructions for ([^\n]+)\n/.exec(text);
      if (doc) instructions(path.join(doc[1], 'AGENTS.md'), text);
      else if (/^(?:<(?!hook_prompt)|You are Codex)/.test(text)) continue;
      else if (x.role === 'user' && !text.startsWith('<')) { asked = true; context({ type: 'user', message: { role: 'user', content: text } }); }
      else added(asked ? 'later' : 'SessionStart', text);
    }
  }

  // The calls: as the hook was asked about them, with how Codex wrote down that they ended.
  const items = new Map(lines.flatMap((l) => (l.payload?.type === 'item_completed' ? [[l.payload.item?.id, l.payload.item]] : [])));
  const begun = events.filter((e) => e.type === 'item.started' && e.item?.type === 'command_execution').map((e) => bare(e.item.command || ''));
  const no = lines.flatMap((l) => (l.payload?.type?.endsWith('_output') ? [JSON.stringify(l.payload.output)] : [])).flatMap((t) => t.split(/(?=blocked by PreToolUse hook)/).slice(1)).map((t) => t.slice(0, 2000));
  const known = new Set();
  for (const c of json(read(calls))) {
    if (c.session_id !== id) continue; // a helper's have the session's id too
    const shell = c.tool_name === 'Bash', command = c.tool_input?.command || '', item = items.get(c.tool_use_id);
    known.add(c.tool_use_id);
    use(c.tool_use_id, shell ? 'Bash' : c.tool_name, { command });
    if (item) { result(c.tool_use_id, item.type === 'CommandExecution' ? item.exit_code !== 0 : item.status !== 'completed', String(item.aggregated_output ?? item.stdout ?? '')); continue; }
    const k = shell ? begun.findIndex((b) => b.includes(bare(command))) : -1;
    if (k >= 0) begun.splice(k, 1); // still running at the end of the turn: no result
    else result(c.tool_use_id, true, no.shift() || 'refused or failed');
  }
  for (const [itemId, item] of items) {
    if (item?.type !== 'CommandExecution' || known.has(itemId)) continue;
    const command = asWritten(item.command?.at(-1) || '');
    use(itemId, 'Bash', { command }); result(itemId, item.exit_code !== 0, String(item.aggregated_output ?? ''));
    emit({ type: 'system', subtype: 'unhooked', command });
  }
  // What hooks told the person.
  for (const e of events) if (e.item?.type === 'error' && !/bypass-hook-trust/.test(e.item.message || '')) emit({ type: 'system', subtype: 'hook_response', output: e.item.message });
  const texts = events.filter((e) => e.type === 'item.completed' && e.item?.type === 'agent_message').map((e) => e.item.text);
  if (TUI) for (const i of items.values()) if (i?.type === 'AgentMessage') texts.push(i.text ?? (i.content || []).map((c) => c.text || '').join(''));
  texts.forEach(says);
  if (TUI) return over(texts.at(-1) || '', code);
  const done = events.findLast((e) => e.type === 'turn.completed'), bad = events.findLast((e) => e.type === 'turn.failed' || e.type === 'error');
  over(read(last) || texts.at(-1) || '', done ? null : bad?.error?.message || bad?.message || `Codex ended with ${code} and no finished turn`,
    { input: (done?.usage?.input_tokens || 0) - (done?.usage?.cached_input_tokens || 0), cached: done?.usage?.cached_input_tokens, output: done?.usage?.output_tokens, requests: lines.filter((l) => l.type === 'token_usage_record').length });
}

// --- pi --------------------------------------------------------------------------------------------------------------

async function pi() {
  const id = first ? randomUUID() : read(at('id')).trim(), sessions = path.join(process.env.HOME, 'pi-sessions'), login = fs.realpathSync(process.env.LAB_PI_LOGIN);
  if (first) fs.writeFileSync(at('id'), id + '\n');
  fs.mkdirSync(sessions, { recursive: true });
  env.PI_CODING_AGENT_DIR = login;
  const file = () => fs.readdirSync(sessions, { recursive: true }).map(String).filter((f) => f.endsWith(`${id}.jsonl`)).map((f) => path.join(sessions, f))[0];
  const had = first ? 0 : json(read(file())).length;
  // RPC, as an editor does it: a person is there, which `pi -p` says there isn't.
  const args = ['--mode', 'rpc', '--model', o.model, ...(o.effort ? ['--thinking', o.effort] : []), '--session-id', id, '--session-dir', sessions, '--approve', '--no-mcp', '--no-extensions', '--no-skills',
    ...(on ? ['-e', path.join(PLUGIN_DIR, 'adapters/pi/extension.js'), '--skill', path.join(PLUGIN_DIR, 'adapters/pi/skills')] : [])];
  // pi has no sandbox: macOS's keeps it out of the person's home folder, and from writing anywhere but here. The login is
  // written in place when its token is renewed (pi locks it, so sessions side by side share it), and never deleted.
  const q = (s) => JSON.stringify(fs.realpathSync(s));
  const box = `(version 1)(allow default)(deny file-read* file-write* (subpath "/Users"))(deny file-write* (subpath "/"))(allow file-read* (subpath ${q(PLUGIN_DIR)}) (subpath ${q(login)}))(allow file-write* (subpath ${q(env.TMPDIR || '/tmp')}) (subpath "/private/tmp") (subpath ${q(login)}) (subpath "/dev"))(deny file-write-unlink (literal ${q(login)}) (literal ${q(path.join(login, 'auth.json'))}))`;
  const [cmd, pre] = process.platform === 'darwin' ? ['/usr/bin/sandbox-exec', ['-p', box, process.env.LAB_PI]] : [process.env.LAB_PI, []];
  const notices = [], texts = [], usage = { input: 0, cached: 0, output: 0, requests: 0 };
  let buf = '', error = null, reply = '', ended = null;
  if (TUI) {
    const news = () => { const f = file(); return f ? json(read(f)).slice(had) : []; };
    ended = await terminal(cmd, [...pre, ...args.slice(2), prompt], '/quit', () => news().some((l) => l.message?.role === 'assistant' && !['toolUse', undefined].includes(l.message.stopReason)));
    // The app shows an error (the plan's limit, say) and waits: the turn is over, but it isn't an answer.
    const final = news().filter((l) => l.message?.role === 'assistant').at(-1)?.message;
    if (final?.stopReason === 'error') error = final.errorMessage || 'the model gave an error';
    for (const l of news()) if (l.message?.role === 'assistant') for (const c of l.message.content || []) {
      if (c.type === 'text') { texts.push(c.text); reply = c.text; }
      if (c.type === 'toolCall') use(c.id, c.name === 'bash' ? 'Bash' : c.name, c.arguments);
    } else if (l.message?.role === 'toolResult') result(l.message.toolCallId, !!l.message.isError, (l.message.content || []).map((c) => c.text || '').join(''));
  }
  const { p, stop } = TUI ? {} : start(cmd, [...pre, ...args], ['pipe', 'pipe', 'inherit']);
  const send = (m) => p.stdin.write(JSON.stringify(m) + '\n');
  if (p) p.stdin.on('error', () => {});
  if (p) ended = await new Promise((done) => {
    p.on('error', (e) => done(`pi didn't start: ${e.message}`));
    p.on('exit', (c, s) => done(`pi ended (${s || c}) before the turn did`));
    p.stdout.setEncoding('utf8').on('data', (d) => {
      buf += d;
      for (let k; (k = buf.indexOf('\n')) >= 0;) {
        const line = buf.slice(0, k); buf = buf.slice(k + 1);
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.type !== 'message_update') fs.appendFileSync(RAW, line + '\n');
        if (m.type === 'response' && m.command === 'get_state') { if (m.success === false) done(`pi: ${m.error}`); else send({ type: 'prompt', message: prompt }); }
        if (m.type === 'response' && m.command === 'prompt' && m.success === false) done(`pi refused the message: ${m.error}`);
        if (m.type === 'extension_ui_request' && m.method === 'notify') notices.push(m.message);
        if (m.type === 'tool_execution_start') use(m.toolCallId, m.toolName === 'bash' ? 'Bash' : m.toolName, m.args);
        if (m.type === 'tool_execution_end') result(m.toolCallId, !!m.isError, (m.result?.content || []).map((c) => c.text || '').join(''));
        if (m.type === 'message_end' && m.message?.role === 'assistant') {
          const text = (m.message.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
          if (text) { texts.push(text); reply = text; }
          error = m.message.stopReason === 'error' ? m.message.errorMessage || 'the model gave an error' : null;
          const u = m.message.usage || {};
          usage.input += u.input || 0; usage.cached += u.cacheRead || 0; usage.output += u.output || 0; usage.requests += 1;
        }
        if (m.type === 'agent_settled') done(null);
      }
    });
    send({ type: 'get_state' });
  });
  init(id, PLUGIN_DIR);
  notices.forEach((output) => emit({ type: 'system', subtype: 'hook_response', output }));
  let asked = false;
  for (const l of json(read(file())).slice(had)) {
    const m = l.message, parts = typeof m?.content === 'string' ? [{ type: 'text', text: m.content }] : m?.content || [];
    if (l.type === 'custom_message') added(asked ? 'later' : 'SessionStart', typeof l.content === 'string' ? l.content : JSON.stringify(l.content));
    else if (m?.role === 'system') for (const [, f, text] of (m.sections?.project_context || '').matchAll(/<project_instructions path="([^"]*)">\n([\s\S]*?)\n<\/project_instructions>/g)) instructions(f, text);
    else if (m?.role === 'user') { asked = true; context({ type: 'user', message: { role: 'user', content: parts.map((c) => c.text || '').join('\n') } }); }
    // What sutarta adds to a result is a part of its own, after what the tool printed.
    else if (m?.role === 'toolResult') for (const c of m.isError ? [] : parts.slice(1)) if (/^sutarta/.test(c.text || '')) added('later', c.text);
  }
  texts.forEach(says);
  over(reply, ended || error, usage);
  if (p) { p.stdin.end(); setTimeout(stop, 3000).unref(); }
}

await (o.agent === 'codex' ? codex() : pi());
