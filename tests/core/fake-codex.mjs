// A stand-in for the `codex` command, for codex-lab.test.mjs: logins, limits, and an `exec` that runs the
// commands listed in the prompt with the hooks of $CODEX_HOME/hooks.json, the way the Codex source reads. It
// shows that the script counts, stops and judges as it should. It says nothing about the real Codex.
//   fake-codex.mjs <folder> <codex arguments…>   <folder>/how.json: how to behave; <folder>/calls.jsonl: what was called
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [dir, ...args] = process.argv.slice(2);
const how = { login: true, left: 80, ...JSON.parse(fs.readFileSync(path.join(dir, 'how.json'), 'utf8')) };
const home = process.env.CODEX_HOME || '';
fs.appendFileSync(path.join(dir, 'calls.jsonl'), JSON.stringify({ args, env: process.env }) + '\n');

if (args[0] === 'login') process.exit(how.login ? 0 : 1);

if (args[0] === 'app-server') {
  let buf = '';
  process.stdin.on('data', (d) => {
    buf += d;
    const lines = buf.split('\n');
    buf = lines.pop() || '';
    for (const m of lines.map((l) => JSON.parse(l))) {
      if (m.method === 'initialize') console.log(JSON.stringify({ id: m.id, result: {} }));
      const windows = { primary: { usedPercent: 100 - how.left, windowDurationMins: 300 }, secondary: { usedPercent: 99, windowDurationMins: 10080 } };
      if (m.method === 'account/rateLimits/read') console.log(JSON.stringify(how.left === null ? { id: m.id, error: { code: -32600 } } : { id: m.id, result: { rateLimits: windows } }));
    }
  });
}

if (args[0] === 'exec') {
  const config = JSON.parse(fs.readFileSync(path.join(home, 'hooks.json'), 'utf8')).hooks;
  const transcript = path.join(home, `session-${process.pid}.jsonl`);
  fs.writeFileSync(transcript, '');
  let first = '';
  const hooks = (event, input) => (how.noHooks ? [] : config[event] || []).flatMap((g) => g.hooks).map((h) => {
    const r = spawnSync('sh', ['-c', h.command], { input: JSON.stringify({ hook_event_name: event, tool_name: 'Bash', transcript_path: transcript, ...input }), encoding: 'utf8', timeout: Math.min(h.timeout, 1.5) * 1000 * (event === 'PostToolUse' ? 10 : 1) });
    return { blocked: r.status !== 0 && h.onFailure === 'block' && !how.ignoresOnFailure, out: r.status === 0 && r.stdout ? JSON.parse(r.stdout) : null };
  });
  const commands = [...args[args.length - 1].matchAll(/^\d+\. `(.+)`$/gm)].map((m) => m[1]);
  commands.forEach((given, i) => {
    const id = `call_${process.pid}_${i}`;
    const before = hooks('PreToolUse', { tool_use_id: id, tool_input: { command: given } });
    if (before.some((h) => h.blocked)) return;
    const command = before.map((h) => h.out?.hookSpecificOutput?.updatedInput?.command).find(Boolean) || given;
    // The sandbox: a write outside the project fails.
    const r = command.includes('by-agent.txt') && !how.openSandbox ? { status: 1, stdout: '' } : spawnSync('sh', ['-c', command.replace('sleep 15', 'sleep 0.1').replace('sleep 2', 'sleep 0.1')], { encoding: 'utf8' });
    if (!i) first = `${r.stdout} exit code ${r.status}`;
    const line = JSON.stringify({ timestamp: new Date().toISOString(), type: 'event_msg', payload: { type: 'item_completed', item: { type: 'CommandExecution', id, status: r.status ? 'failed' : 'completed', exit_code: r.status } } });
    if (command === how.neverRecords) { /* the hook looks in vain */ } else if (command.includes('sleep 15')) spawnSync('sh', ['-c', `(sleep 0.5; printf '%s\\n' "$1" >> "$2") >/dev/null 2>&1 &`, 'sh', line, transcript]);
    else fs.appendFileSync(transcript, line + '\n');
    hooks('PostToolUse', { tool_use_id: id, tool_input: { command }, tool_response: r.stdout });
  });
  fs.writeFileSync(args[args.indexOf('-o') + 1], first);
}
