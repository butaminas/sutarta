// sutarta stats and sutarta report: what sutarta did, counted on this machine, only when the person
// turned usage stats on ("Keep usage stats", off by default).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { project, session, fakeClaude, asked, nudgeOf, judged } from './flow.mjs';
import { PLUGIN, REPO, tmpdir } from '../../helpers.mjs';
import { REPEAT } from '../../../core/text.js';
import { purgeStats } from '../../../core/stats.js';

const ON = { CLAUDE_PLUGIN_OPTION_USAGE_STATS: 'true' };
const edit = (root) => ({ file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });
const statsFiles = (data) => {
  const dir = path.join(data, 'projects');
  const found = fs.existsSync(path.join(data, 'timings.log')) ? ['timings.log'] : [];
  for (const k of fs.existsSync(dir) ? fs.readdirSync(dir) : []) if (fs.existsSync(path.join(dir, k, 'state', 'stats.json'))) found.push(`${k}/stats.json`);
  return found;
};
const OFF_LINE = /^Usage stats are off, so nothing is counted\. To keep them \(numbers only, on this machine\): tell Claude "turn on sutarta usage stats", or \/config → sutarta → Keep usage stats\.\n$/;

test('stats on: rules saved, decisions asked and skipped, blocks hit, holds ended, asks waved off', () => {
  const root = project();
  const s = session(root, undefined, ON);
  assert.match(s.sutarta('stats').stdout, /rules saved\s+0/);
  // Asked, and skipped.
  s.prompt('The export has to stay under two seconds, finance runs it live.');
  s.post('Edit', edit(root));
  assert.ok(asked(s.stop()));
  s.stop(true, 'Not saved: it was about this change only.');
  // A block, held back once, then hit.
  const b = s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the local database', '--who', 'me', '--why', 'test data', '--run', 'npm run db:fresh');
  assert.equal(b.status, 0, b.stderr);
  s.prompt('Run db:fresh.');
  s.pre('Bash', { command: 'npm run db:fresh' });
  s.post('Bash', { command: 'npm run db:fresh' });
  s.prompt('Again.');
  s.pre('Bash', { command: 'npm run db:fresh' });
  // A hold, then ended.
  const h = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the ui alone', '--who', 'me', '--why', 'freeze', '--until', '2099-01-01', '--paths', 'ui/**');
  assert.equal(h.status, 0, h.stderr);
  const id = /Recorded hold (\S+)/.exec(h.stdout)?.[1] || '';
  assert.equal(s.sutarta('end', id, '--why', 'freeze over').status, 0);
  const out = s.sutarta('stats').stdout;
  assert.match(out, /counted on this machine, never sent/);
  assert.match(out, /^ {2}repeats \(you said you had said it before\)\s+0\n {2}sessions\s+1\n/m, 'repeats first, then sessions');
  assert.match(out, /rules saved\s+2 \((?:block 1, hold 1|hold 1, block 1)\)\n/);
  assert.match(out, /asked to save or skip\s+1 \(saved 0, skipped 1\)/);
  assert.match(out, /background check\s+.*lesson [1-9]/);
  assert.match(out, /blocks hit\s+1 \(and held back once: 1\)/);
  assert.match(out, /holds started\s+1\n/);
  assert.match(out, /holds ended\s+1 \(ended by the person 1\)\n/);
  assert.match(out, /asks you waved off\s+0/);
  assert.ok(fs.existsSync(path.join(s.data, 'timings.log')), 'hook times kept');
});

test('stats on: a repeat is counted from typed messages only; "run it again" is not one', () => {
  const root = project();
  const s = session(root, undefined, ON);
  s.prompt('Run it again.');
  s.prompt('I told you, tests sit next to the code.');
  s.prompt('As I said yesterday, no deploys on Friday.');
  assert.match(s.sutarta('stats').stdout, /repeats \(you said you had said it before\)\s+2\n/);
});

test('the repeat signal: what counts and what does not', () => {
  for (const t of ['I told you, tests sit next to the code.', 'As I said yesterday, no deploys on Friday.', 'Like I said, cents.', 'How many times do I have to say this?',
    'You keep forgetting the port.', 'I said this before: use pnpm.', 'Again, the tests go next to the code.', 'I already told you to keep it short.']) assert.ok(REPEAT.test(t), t);
  for (const t of ['Again.', 'Run it again.', 'Try again with the other flag.', 'Again please', 'Tell me what you said about the tests.', 'Said and done.']) assert.ok(!REPEAT.test(t), t);
});

test('a rule placed and then written counts once', () => {
  const root = project();
  const s = session(root, undefined, ON);
  s.prompt('We agreed: tests sit next to the code, they get forgotten otherwise.');
  const out = s.sutarta('place', '--kind', 'convention', '--text', 'Tests sit next to the code', '--who', 'me', '--why', 'they get forgotten otherwise', '--where', 'all').stdout;
  const line = /^- Tests sit next to the code.*$/m.exec(out)?.[0];
  assert.ok(line, out);
  const file = path.join(root, 'CLAUDE.md');
  fs.appendFileSync(file, `\n${line}\n`);
  s.post('Edit', { file_path: file, old_string: '', new_string: line });
  assert.match(s.sutarta('stats').stdout, /rules saved\s+1 \(convention 1\)\n/);
});

test('a placed rule written through the shell counts too', () => {
  const root = project();
  const s = session(root, undefined, ON);
  s.prompt('We agreed: prices are kept in cents everywhere, rounding broke the totals.');
  const out = s.sutarta('place', '--kind', 'convention', '--text', 'Prices are kept in cents everywhere', '--who', 'me', '--why', 'rounding broke the totals', '--where', 'all').stdout;
  const line = /^- Prices are kept in cents.*$/m.exec(out)?.[0];
  assert.ok(line, out);
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), `\n${line}\n`);
  s.post('Bash', { command: `printf '%s\\n' '${line}' >> CLAUDE.md` });
  assert.match(s.sutarta('stats').stdout, /rules saved\s+1 \(convention 1\)\n/);
});

test('stats on: --since and --all', () => {
  const a = project(), b = project(), data = tmpdir();
  const s = session(a, data, ON);
  session(b, data, ON);
  s.prompt('I told you, tests sit next to the code.');
  assert.match(s.sutarta('stats', '--since', '7d').stdout, /since \d{4}-\d{2}-\d{2},[^\n]*\n {2}repeats[^\n]*1\n/);
  assert.match(s.sutarta('stats', '--since', '2099-01-01').stdout, /repeats[^\n]*\s0\n {2}sessions\s+0\n/);
  const bad = s.sutarta('stats', '--since', 'last tuesday');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /sutarta stats: /);
  const all = s.sutarta('stats', '--all').stdout;
  assert.equal(all.match(/^\S.*counted on this machine, never sent/gm)?.length, 2, all);
  assert.match(all, new RegExp(`^${path.basename(a)} `, 'm'));
  assert.match(all, new RegExp(`^${path.basename(b)} `, 'm'));
});

test('report: projects by number unless --names; no names, paths or rule text; the notes at the end', () => {
  const a = project(), b = project(), data = tmpdir();
  const s = session(a, data, ON);
  session(b, data, ON).prompt('Rename the column.');
  s.prompt('I told you: the export has to stay under two seconds.');
  s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the local database', '--who', 'me', '--why', 'test data', '--run', 'npm run db:fresh');
  const r = s.sutarta('report', '--since', '7d');
  assert.equal(r.status, 0, r.stderr);
  const out = r.stdout;
  assert.match(out, /^# sutarta report \(\d+\.\d+\.\d+\)\n/);
  assert.match(out, /## All projects \(2\)/);
  assert.match(out, /## Project 1\n[\s\S]*## Project 2\n/);
  assert.match(out, /\| repeats \(you said you had said it before\) \| 1 \|/);
  assert.match(out, /Hook time on this machine: median \d+ ms, p95 \d+ ms/);
  assert.match(out, /## Your notes\n\n1\. [^\n]+\n2\. [^\n]+\n3\. [^\n]+\n4\. [^\n]+\n5\. [^\n]+\n$/);
  for (const secret of [path.basename(a), path.basename(b), a, data, 'wipe', 'db:fresh', 'export', 'CLAUDE.md']) assert.ok(!out.includes(secret), secret);
  const named = s.sutarta('report', '--names').stdout;
  assert.match(named, new RegExp(`## ${path.basename(a)}\\n`));
  assert.ok(!named.includes(a), 'a name, never a path');
});

test('stats off (the default): nothing kept, the 0.2.8 counts removed, the commands say how to turn them on', () => {
  const root = project(), data = tmpdir();
  // Counts an earlier version kept.
  const first = session(root, data, ON);
  first.prompt('I told you, tests sit next to the code.');
  assert.ok(statsFiles(data).length >= 2, statsFiles(data).join());
  assert.ok(judged(first), 'the background judge of the first session has answered before stats go off');
  // Off: the next session start removes them, and nothing is written again.
  const s = session(root, data);
  assert.deepEqual(statsFiles(data), []);
  s.prompt('I told you, tests sit next to the code.');
  s.prompt('The export has to stay under two seconds, finance runs it live.');
  s.post('Edit', edit(root));
  assert.ok(asked(s.stop()), 'what other features need is still kept');
  s.stop(true, 'Not saved: it was about this change only.');
  assert.deepEqual(statsFiles(data), []);
  for (const cmd of [['stats'], ['stats', '--all'], ['report'], ['report', '--names']]) {
    const r = s.sutarta(...cmd);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, OFF_LINE, cmd.join(' '));
  }
  // The skip is still remembered: the same remark isn't asked about as if new.
  const again = session(root, data);
  again.prompt('The export has to stay under two seconds, finance runs it live.');
  again.post('Edit', edit(root));
  assert.match(nudgeOf(again.stop()), /first time|earlier|before/i);
  assert.deepEqual(statsFiles(data), []);
});

// A session whose person said `texts`, with a `claude` that saves options as Claude Code does.
function talk(texts, { cfg = tmpdir(), data = tmpdir(), root = project(), env = {} } = {}) {
  const probe = session(root, data, { CLAUDE_CONFIG_DIR: cfg, ...env });
  fs.mkdirSync(path.dirname(probe.base.transcript_path), { recursive: true });
  fs.writeFileSync(probe.base.transcript_path, texts.map((t) => JSON.stringify({ type: 'user', message: { role: 'user', content: t } })).join('\n') + '\n');
  const run = (...args) => spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env, CLAUDE_CONFIG_DIR: cfg, SUTARTA_TRANSCRIPT: probe.base.transcript_path, PATH: `${fakeClaude()}:${process.env.PATH}`, SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: probe.base.session_id } });
  const setting = () => { try { return JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8')).pluginConfigs['sutarta@sutarta'].options.usage_stats; } catch { return undefined; } };
  return { probe, run, setting, root, data, cfg };
}

test('stats on|off: only on the person\'s word; on is saved and counts at once; off deletes what was kept', () => {
  const quiet = talk(['Rename the column.']);
  const no = quiet.run('stats', 'on');
  assert.equal(no.status, 4);
  assert.match(no.stderr, /the person's choice/);
  assert.equal(quiet.setting(), undefined);

  const t = talk(['Turn on sutarta usage stats.']);
  const on = t.run('stats', 'on');
  assert.equal(on.status, 0, on.stderr);
  assert.match(on.stdout, /^Usage stats are on/);
  assert.equal(t.setting(), true);
  // Saved setting first: this session counts now, with no option exported.
  t.probe.prompt('I told you, tests sit next to the code.');
  assert.match(t.run('stats').stdout, /repeats[^\n]*1\n/);
  assert.ok(statsFiles(t.data).length >= 1);

  const off = t.run('stats', 'off');
  assert.equal(off.status, 0, off.stderr);
  assert.match(off.stdout, /^Usage stats are off, and the counts kept so far/);
  assert.equal(t.setting(), false);
  assert.deepEqual(statsFiles(t.data), []);
  // What the person saved outranks an exported option.
  const later = session(t.root, t.data, { CLAUDE_CONFIG_DIR: t.cfg, ...ON });
  later.prompt('I told you, tests sit next to the code.');
  assert.deepEqual(statsFiles(t.data), [], 'off outranks an exported on');
  assert.match(t.run('stats').stdout, OFF_LINE);
});

test('stats turned off while a background judge is still running: its late count is not written', () => {
  const root = project(), data = tmpdir(), cfg = tmpdir();
  const save = (usage_stats) => fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { usage_stats } } } }));
  const kept = () => fs.readdirSync(path.join(data, 'projects')).filter((k) => fs.existsSync(path.join(data, 'projects', k, 'state', 'stats.json')));
  save(true);
  // A judge that answers a second after the message (a real one takes about that long).
  const first = session(root, data, { CLAUDE_CONFIG_DIR: cfg, SUTARTA_JUDGE: `sleep 1; node '${path.join(REPO, 'tests/fake-judge.mjs')}'` });
  first.prompt('I told you, tests sit next to the code.');
  assert.equal(kept().length, 1);
  // What turning them off does: the choice is saved and the counts are deleted.
  save(false);
  purgeStats(data);
  assert.deepEqual(kept(), []);
  assert.ok(judged(first), 'the slow judge answered');
  assert.deepEqual(kept(), [], 'and its count did not bring the file back');
});
