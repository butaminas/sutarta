// A decision or convention for several repos is one rule in the shared space, given to every repo it
// covers by sutarta itself (session start, helper agents, after a compaction, first call from outside):
// no lines in each repo's instruction files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { session, ctxOf, hook, judged, nudgeOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace, roomFiles, sh } from '../../lib/workspace.mjs';

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const FLOW = 'Wait for the review bot comments, fix them, and repeat until there are none, the limit is hit or it is unavailable; only then mark the PR ready. Never merge unless asked.';
const place = (s, text, ...more) => s.sutarta('place', '--kind', 'convention', '--text', text, '--who', 'me', '--why', 'none', ...more);
const unlistedFolder = () => { const d = tmpdir(); fs.writeFileSync(path.join(d, 'notes.md'), 'x\n'); return d; };
const sub = (s, agent_type = 'general-purpose') => ctxOf(hook('SubagentStart', { ...s.base, agent_type }, s.env));
const compacted = (s) => ctxOf(hook('SessionStart', { ...s.base, source: 'compact' }, s.env));
const instructions = (w) => [w.a, w.b, w.c, w.backend, w.main].map((d) => fs.readFileSync(path.join(d, 'CLAUDE.md'), 'utf8')).join('');

test('shared rules: --repos all stores one rule, prints no file edit, and every covered repo gets it in full at start, after compaction and in a helper', () => {
  const w = workspace();
  const data = tmpdir();
  const before = instructions(w);
  const m = session(w.main, data, w.env);
  const out = ok(place(m, FLOW, '--repos', 'all'));
  assert.doesNotMatch(out, /CLAUDE\.md:\n|places it|\bAdd this line\b|^- /m, out);
  assert.match(out, /don't write it into CLAUDE\.md, a rule file/);
  assert.match(out, /Applies in: every repo shared lists/);
  const files = roomFiles(w.shared);
  assert.equal(files.length, 1);
  assert.match(files[0].text, /repos: \["\*"\]/);
  assert.doesNotMatch(files[0].text, /pending:/);
  assert.equal(instructions(w), before);
  const id = files[0].file.replace(/\.md$/, '');
  for (const dir of [w.a, w.b, w.backend, w.main]) {
    const s = session(dir, data, w.env);
    for (const [where, text] of [['start', ctxOf(s.first)], ['compact', compacted(s)], ['helper', sub(s)], ['explore helper', sub(s, 'Explore')]]) {
      assert.ok(text.includes(FLOW), `${path.basename(dir)} ${where}: ${text}`);
      assert.ok(text.includes(id), `${where}: the id`);
      assert.doesNotMatch(text, /place --from|not yet in/, where);
      assert.equal(text.split(FLOW).length, 2, `${where}: once`);
    }
  }
  // Not a repo of that space.
  assert.ok(!ctxOf(session(w.c, data, w.env).first).includes(FLOW), 'submodule-c is in another space only');
});

test('shared rules: a rule for named repos reaches those only, also the one it was said in, without a file edit', () => {
  const w = workspace();
  const data = tmpdir();
  const a = session(w.a, data, w.env);
  const out = ok(place(a, 'Money amounts are integers in cents', '--repos', 'submodule-a,submodule-c'));
  assert.doesNotMatch(out, /^- /m);
  assert.match(ctxOf(session(w.a, data, w.env).first), /Money amounts are integers in cents/);
  assert.match(ctxOf(session(w.c, data, w.env).first), /Money amounts are integers in cents/);
  assert.doesNotMatch(ctxOf(session(w.backend, data, w.env).first), /Money amounts/);
});

test('shared rules: a session that reaches a covered repo from outside gets them at its first call there, once per agent', () => {
  const w = workspace();
  const data = tmpdir();
  ok(place(session(w.a, data, w.env), 'Money amounts are integers in cents', '--repos', 'backend'));
  const o = session(w.orchestrator, data, w.env);
  assert.doesNotMatch(ctxOf(o.first), /integers in cents/, 'for backend, not for the orchestrator');
  o.prompt('Run the agents.');
  const first = ctxOf(o.pre('Bash', { command: 'cd backend && npm test' }));
  assert.match(first, /backend has rules from the shared space.*\n- Money amounts are integers in cents — /);
  assert.doesNotMatch(ctxOf(o.pre('Bash', { command: 'cd backend && npm test' })), /integers in cents/, 'once');
  // A helper agent has its own context: its first call there brings them too.
  const helper = hook('PreToolUse', { ...o.base, agent_id: 'helper-1', tool_name: 'Read', tool_use_id: 't1', tool_input: { file_path: path.join(w.backend, 'src/config.js') } }, o.env);
  const edited = hook('PreToolUse', { ...o.base, agent_id: 'helper-2', tool_name: 'Edit', tool_use_id: 't2', tool_input: { file_path: path.join(w.backend, 'src/config.js'), old_string: 'a', new_string: 'b' } }, o.env);
  assert.ok(helper === null || /integers in cents/.test(ctxOf(helper)));
  assert.match(ctxOf(edited), /integers in cents/);
});

test('shared rules: said for all repos in an orchestrator folder no space lists, or one with no history at all', () => {
  const w = workspace();
  // The orchestrator's space has to be the only one, or the one named.
  const one = { SUTARTA_SHARED: w.shared };
  for (const dir of [unlistedFolder(), w.orchestrator]) {
    const data = tmpdir();
    const rule = `Mark a PR ready only after review (${path.basename(dir)})`;
    const out = ok(place(session(dir, data, one), rule, '--repos', 'all'));
    assert.match(out, /Applies in: every repo shared lists/);
    assert.match(ctxOf(session(w.backend, data, one).first), /Mark a PR ready only after review/);
  }
  // Two readable spaces and none lists this folder: which one is asked; --room settles it.
  const data = tmpdir();
  const s = session(unlistedFolder(), data, w.env);
  const tie = place(s, 'Use UTC', '--repos', 'all');
  assert.equal(tie.status, 2);
  assert.match(tie.stderr, /shared and restricted.*--room/);
  assert.match(ok(place(s, 'Use UTC', '--repos', 'all', '--room', 'shared')), /every repo shared lists/);
  // A later session of the orchestrator has the rules for every repo it runs agents in.
  assert.match(ctxOf(session(w.orchestrator, data, w.env).first), /Use UTC/);
  assert.doesNotMatch(ctxOf(session(unlistedFolder(), data, w.env).first), /Use UTC/, 'a folder that reaches no covered repo');
});

test('shared rules: entries an earlier version left pending are given without the ask to place them; declined and already written ones are not', () => {
  const w = workspace();
  const data = tmpdir();
  const old = (id, extra, text) => fs.writeFileSync(path.join(w.shared, 'memories', `${id}.md`), `---\nformat: 1\nid: "${id}"\nstatus: "active"\nkind: "convention"\naudience: "team"\nrecorded_at: "2026-12-01T10:00:00.000Z"\nrecorded_by: "Ana"\ndecided_by: ["Ana"]\nsaid_at: "2026-12-01"\nrepo: "main"\n${extra}---\n\n${text}\n`);
  old('20261201-aaaaaaaa', 'pending: ["submodule-b","backend"]\n', 'Say member, not user');
  old('20261201-bbbbbbbb', 'pending: ["submodule-b"]\n', 'Prices are in cents');
  old('20261201-cccccccc', 'pending: ["submodule-b"]\ndeclined: {"submodule-b":{"by":"Bo","date":"2026-12-02","words":"no"}}\n', 'Dates are ISO strings');
  fs.appendFileSync(path.join(w.b, 'CLAUDE.md'), '- Prices are in cents — Ana, 2026-12-01: rounding\n');
  const start = ctxOf(session(w.b, data, w.env).first);
  assert.match(start, /Say member, not user — Ana, 2026-12-01 \[20261201-aaaaaaaa\]/);
  assert.doesNotMatch(start, /Prices are in cents|Dates are ISO|place --from|not yet in/);
  assert.doesNotMatch(ctxOf(session(w.main, data, w.env).first), /Say member/, 'main said it and has it in its files');
});

test('shared rules: task and moment rules for several repos get one line each at the start, this repo\'s own none', () => {
  const w = workspace();
  const data = tmpdir();
  const a = session(w.a, data, w.env);
  ok(a.sutarta('remember', '--kind', 'task', '--text', FLOW, '--who', 'me', '--why', 'none', '--task', 'mark the pr ready', '--trigger', 'gh pr ready', '--repos', 'all'));
  ok(a.sutarta('remember', '--kind', 'moment', '--text', 'Run the tests before a commit', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'npm test', '--repos', 'all'));
  const own = ok(a.sutarta('remember', '--kind', 'moment', '--text', 'Only here before a push', '--who', 'me', '--why', 'none', '--before', 'git push', '--run', 'npm test'));
  assert.match(own, /this repo only.*--repos all/);
  const s = session(w.backend, data, w.env);
  const start = ctxOf(s.first);
  assert.ok(start.includes(`- for mark the pr ready: ${FLOW}`), start);
  assert.match(start, /- before `git commit`: Run the tests before a commit/);
  assert.doesNotMatch(ctxOf(session(w.a, data, w.env).first), /Only here before a push/);
  const again = compacted(s);
  assert.equal(again.split('Run the tests before a commit').length, 2, `once after compaction: ${again}`);
});

test('shared rules: a long list is cut at a whole rule, and says how many are left out', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  for (let i = 0; i < 12; i++) ok(place(m, `Rule number ${i}: ${'keep the wording of the public API stable, '.repeat(6)}end${i}`, '--repos', 'all'));
  const start = ctxOf(session(w.backend, data, w.env).first);
  const shown = start.split('\n').filter((l) => l.startsWith('- Rule number'));
  assert.ok(shown.length >= 3 && shown.length < 12, start);
  for (const l of shown) assert.match(l, /end\d+ — /, 'never cut mid-rule');
  assert.ok(shown.join('\n').length <= 2000);
  assert.ok(start.includes(`(${12 - shown.length} more not shown: sutarta list)`), start);
});

test('shared rules: listed with where they apply; ending one stops it everywhere and says written lines stay', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  ok(place(m, 'Use the term member', '--repos', 'all'));
  const id = roomFiles(w.shared)[0].file.replace(/\.md$/, '');
  const b = session(w.backend, data, w.env);
  assert.match(ok(b.sutarta('list')), new RegExp(`${id}  convention.*\\n  Use the term member`));
  assert.match(ok(b.sutarta('end', id, '--why', 'we say user again')), /written in an instruction file stays there/);
  assert.doesNotMatch(ctxOf(session(w.a, data, w.env).first), /Use the term member/);
});

test('shared rules: the start line says when more repos are linked than it lists', () => {
  const w = workspace();
  const data = tmpdir();
  for (let i = 0; i < 14; i++) {
    const d = path.join(w.base, `extra-${i}`);
    fs.mkdirSync(d);
    sh(d, 'init', '-q', '-b', 'main');
    sh(d, 'remote', 'add', 'origin', `https://example.invalid/acme/extra-${i}.git`);
    fs.symlinkSync(d, path.join(w.orchestrator, `extra-${i}`));
  }
  assert.match(ctxOf(session(w.orchestrator, data, w.env).first), /only the first 12 repos reached from here are listed/);
  assert.doesNotMatch(ctxOf(session(w.a, data, w.env).first), /only the first 12/);
});

test('shared rules: a write to the agent\'s own memory alone does not settle a remark that reads like a rule', () => {
  const data = tmpdir();
  const root = unlistedFolder();
  const s = session(root, data, {});
  s.prompt('From now on, always squash before merging.');
  judged(s);
  const own = path.join(path.dirname(s.base.transcript_path), 'memory', 'feedback.md');
  fs.mkdirSync(path.dirname(own), { recursive: true });
  fs.writeFileSync(own, 'squash before merging\n');
  s.post('Write', { file_path: own, content: 'squash before merging\n' });
  assert.match(nudgeOf(s.stop()), /save or skip/);
});
