// The person's two CLIs with different versions of sutarta: in one of them 0.5.0, 0.6.0, 0.7.0 or 0.8.0, which know nothing of the
// place they share. It never works on silently without the rules it had. 0.9.0 knows the place: with it in one, they share.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PLUGIN, cliData, tmpdir } from '../helpers.mjs';
import { unpackBaseline } from '../lib/differential.mjs';
import { parse } from '../../core/frontmatter.js';
import { project } from './drivers.mjs';

const OLD = ['v0.5.0', 'v0.6.0', 'v0.7.0', 'v0.8.0'].map((tag) => ({ tag, ...unpackBaseline(tag) }));
const SHARES = ['v0.9.0', 'v0.9.1', 'v0.9.2', 'v0.10.0', 'v0.10.1', 'v0.11.0', 'v0.12.0', 'v0.13.0', 'v0.14.0', 'v0.14.1', 'v0.15.0', 'v0.16.0', 'v0.16.1', 'v0.16.2'].map((tag) => ({ tag, ...unpackBaseline(tag) }));
test.after(() => { for (const o of [...OLD, ...SHARES]) o.remove(); });

/** A session of one CLI, with the sutarta in this folder. */
function open(cli, plugin, root, data) {
  const id = crypto.randomUUID(), turn = crypto.randomUUID(), home = tmpdir(), claude = cli === 'claude-code';
  const env = { ...process.env, CODEX_HOME: home, CLAUDE_ENV_FILE: path.join(home, 'env'), CLAUDE_PLUGIN_DATA: data, ...(claude ? { CLAUDE_PROJECT_DIR: root } : { PLUGIN_DATA: data, PLUGIN_ROOT: plugin }) };
  const hook = (event, more) => {
    const r = spawnSync('sh', [path.join(plugin, 'adapters', cli, 'run.sh'), event], { cwd: root, env, encoding: 'utf8', input: JSON.stringify({ session_id: id, cwd: root, transcript_path: path.join(home, `${id}.jsonl`), hook_event_name: event, permission_mode: 'default', turn_id: turn, prompt_id: turn, ...more }) });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout ? JSON.parse(r.stdout) : {};
  };
  const first = hook('SessionStart', { source: 'startup' });
  hook('UserPromptSubmit', { prompt: 'go on' });
  return {
    notice: first.systemMessage || '',
    context: first.hookSpecificOutput?.additionalContext || '',
    stops: (command) => { const o = hook('PreToolUse', { tool_name: 'Bash', tool_input: { command }, tool_use_id: 'x' }).hookSpecificOutput; return o?.permissionDecision === 'deny' ? o.permissionDecisionReason : ''; },
    run: (...args) => spawnSync(path.join(plugin, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...env, SUTARTA_HOST: cli, SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root } }),
  };
}
const block = (s, text, run) => { const r = s.run('remember', '--kind', 'hold', '--text', text, '--who', 'Ana', '--why', 'none', '--until', 'the audit is over', '--paths', run); assert.equal(r.status, 0, r.stderr); return /\d{8}-[0-9a-f]{8}/.exec(r.stdout)[0]; };
const OLDER = /this version of sutarta is older than [^\n]* are missing here\. Update it\./; // whole: a session's start cuts a rule at 200 characters
const TOUCH = (dir) => `echo x > ${dir}/x.js`;

for (const old of OLD) for (const [back, other] of [['codex', 'claude-code'], ['claude-code', 'codex']]) {
  test(`${back} never had more than ${old.tag}: nothing is shared, and both keep their rules`, () => {
    const root = project('CLAUDE.md'), dataA = cliData(), dataB = cliData();
    block(open(back, old.dir, root, dataA), 'Leave the server alone', 'server/**');
    const b = open(other, PLUGIN, root, dataB);
    assert.doesNotMatch(b.notice, /share/);
    block(b, 'Leave the ui alone', 'ui/**');
    const a = open(back, old.dir, root, dataA);
    assert.doesNotMatch(a.context, OLDER);
    assert.match(a.stops(TOUCH('server')), /Leave the server alone/);
    assert.equal(b.stops(TOUCH('server')), '');
  });

  test(`${back} is set back to ${old.tag} after they shared: it says so, holds to the rules it had, and keeps new ones; updated again it has all`, () => {
    const root = project('CLAUDE.md'), dataA = cliData(), dataB = cliData();
    block(open(back, PLUGIN, root, dataA), 'Leave the server alone', 'server/**');
    const over = block(open(back, PLUGIN, root, dataA), 'Leave the docs alone', 'docs/**');
    const b = open(other, PLUGIN, root, dataB);
    block(b, 'Leave the ui alone', 'ui/**');
    const a = open(back, old.dir, root, dataA);
    assert.match(a.context, OLDER);
    const e = a.run('end', over, '--why', 'the audit is over');
    assert.equal(e.status, 0, e.stderr);
    assert.match(a.stops(TOUCH('server')), /Leave the server alone/);
    const r = a.run('remember', '--kind', 'task', '--task', 'release', '--text', 'Tag first', '--who', 'Ana', '--why', 'none');
    assert.equal(r.status, 0, r.stderr);
    const again = open(back, PLUGIN, root, dataA);
    assert.doesNotMatch(again.context, OLDER);
    assert.match(again.notice, new RegExp(`it holds again: "Leave the docs alone" \\(${over}\\)`));
    for (const s of [again, open(other, PLUGIN, root, dataB)]) {
      const list = s.run('list', '--all').stdout;
      assert.match(list, /Tag first/);
      assert.doesNotMatch(list, OLDER);
    }
    for (const [dir, text] of [['server', /Leave the server alone/], ['ui', /Leave the ui alone/]]) assert.match(again.stops(TOUCH(dir)), text);
  });

  test(`${back} was joined from the other side and had no rules yet: set back to ${old.tag}, it says so too`, () => {
    const root = project('CLAUDE.md'), dataA = cliData(), dataB = cliData();
    open(back, PLUGIN, root, dataA);
    open(other, PLUGIN, root, dataB);
    assert.match(open(back, old.dir, root, dataA).context, OLDER);
  });
}

for (const old of SHARES) for (const [back, other] of [['codex', 'claude-code'], ['claude-code', 'codex']]) {
  test(`${back} has ${old.tag}, the other this version: they share, also set back and updated again, and no rule is lost`, () => {
    const root = project('CLAUDE.md'), dataA = cliData(), dataB = cliData();
    block(open(back, old.dir, root, dataA), 'Leave the server alone', 'server/**');
    block(open(other, PLUGIN, root, dataB), 'Leave the ui alone', 'ui/**');
    for (const [i, plugin] of [old.dir, PLUGIN, old.dir, PLUGIN].entries()) {
      fs.mkdirSync(path.join(root, `part${i}`)); fs.writeFileSync(path.join(root, `part${i}/a.js`), 'a\n');
      const a = open(back, plugin, root, dataA), b = open(other, PLUGIN, root, dataB);
      const id = block(a, `Leave part ${i} alone`, `part${i}/**`), dirs = ['server', 'ui', ...Array.from({ length: i + 1 }, (_, k) => `part${k}`)];
      for (const s of [a, b]) {
        assert.doesNotMatch(s.context + s.notice, OLDER);
        for (const dir of dirs) assert.match(s.stops(TOUCH(dir)), /Leave [^"]* alone/, `${dir}, round ${i}`);
        assert.match(s.run('list').stdout, new RegExp(id));
      }
    }
  });
}

test('what sutarta writes itself in a rule is one that sutarta remember takes', () => {
  const root = project('CLAUDE.md'), dataA = cliData(), dataB = cliData();
  open('codex', PLUGIN, root, dataA); open('claude-code', PLUGIN, root, dataB);
  for (const data of [dataA, dataB]) {
    const dir = path.join(data, 'projects', fs.readdirSync(path.join(data, 'projects'))[0], 'memories');
    const { body, meta } = parse(fs.readFileSync(path.join(dir, '20261224-00000000.md'), 'utf8'));
    assert.ok(body.trim().length <= 200, `${body.trim().length} characters`);
    assert.doesNotMatch(body + JSON.stringify(meta), /<!--|\n./);
  }
});

test('a rule an older session still wrote to its own folder after they shared is brought along', () => {
  const root = project('CLAUDE.md'), dataA = cliData(), dataB = cliData();
  block(open('codex', PLUGIN, root, dataA), 'Leave the server alone', 'server/**');
  open('claude-code', PLUGIN, root, dataB);
  const dir = path.join(dataA, 'projects', fs.readdirSync(path.join(dataA, 'projects'))[0], 'memories'), [first] = fs.readdirSync(dir).filter((f) => f.endsWith('.md') && !f.endsWith('-00000000.md'));
  fs.writeFileSync(path.join(dir, '20261224-0a0a0a0a.md'), fs.readFileSync(path.join(dir, first), 'utf8').replaceAll(first.slice(0, -3), '20261224-0a0a0a0a').replace('server alone', 'docs alone').replace('server/**', 'docs/**'));
  open('codex', PLUGIN, root, dataA);
  assert.match(open('claude-code', PLUGIN, root, dataB).stops(TOUCH('docs')), /Leave the docs alone/);
});
