// Recording for other repos: sutarta remember/place --repos (and --room) keep a memory in the shared
// memory (room) that lists the repos it is for, split per room when no one room lists them all, with
// paths made per repo; it applies there, ends as a whole, and is said back ("Applies in: …").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { session, denied, ctxOf, reasonOf, later } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace, roomFiles } from '../../lib/workspace.mjs';

const hold = (s, ...more) => s.sutarta('remember', '--kind', 'hold', '--text', 'Nobody touches the billing code until the audit is done', '--who', 'Ana', '--why', 'none', '--until', 'the audit is done', ...more);
const edit = (s, file) => s.pre('Edit', { file_path: file, old_string: 'x', new_string: 'y' });
const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };

test('rooms: a hold for submodule-b said in submodule-a is kept in shared, with its path made submodule-b\'s, and stops the edit in a new session', () => {
  const w = workspace();
  const data = tmpdir();
  const a = session(w.a, data, w.env);
  const outp = ok(hold(a, '--repos', 'submodule-b', '--paths', '../submodule-b/src/billing/**'));
  assert.match(outp, /Applies in: submodule-b \(kept in shared\)\./);
  const [f, ...more] = roomFiles(w.shared);
  assert.equal(more.length, 0);
  assert.match(f.text, /repos: \["submodule-b"\]/);
  assert.match(f.text, /paths: \["submodule-b:src\/billing\/\*\*"\]/);
  assert.match(f.text, /repo: "submodule-a"/);
  assert.match(f.text, /host: "claude-code"/);
  assert.equal(roomFiles(w.restricted).length, 0);
  const a2 = session(w.a, data, w.env);
  a2.prompt('Rename invoiceFor.');
  assert.ok(denied(edit(a2, path.join(w.a, '../submodule-b/src/billing/invoice.js'))));
  assert.ok(!denied(edit(a2, path.join(w.a, 'src/billing/invoice.js'))), "not submodule-a's own");
  // A path that leads into a repo not in --repos is refused with why.
  const bad = hold(a, '--repos', 'submodule-b', '--paths', '../submodule-c/src/**');
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /'\.\.\/submodule-c\/src\/\*\*' is in submodule-c, which isn't in --repos/);
});

test('rooms: from main, a block for submodule-c goes to restricted only, by its key, its command as submodule-c spells it', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  const outp = ok(m.sutarta('remember', '--kind', 'block', '--text', 'Never run the reset script in submodule-c', '--who', 'Ana', '--why', 'it wipes its local data', '--run', 'npm --prefix packages/submodule-c run reset', '--repos', 'submodule-c'));
  assert.match(outp, /Applies in: submodule-c \(kept in restricted, which will show it was said in main\)\./);
  assert.equal(roomFiles(w.shared).length, 0);
  const [f] = roomFiles(w.restricted);
  assert.match(f.text, /run: \["npm run reset"\]/);
  assert.match(f.text, /repo: "example.invalid\/acme\/main"/);
  for (const [cwd, c] of [[w.main, 'pnpm --filter @acme/submodule-c reset'], [w.a, 'node ../submodule-c/scripts/reset.mjs'], [w.c, 'npm run reset']]) {
    const s = session(cwd, data, w.env);
    s.prompt('Reset the data.');
    assert.ok(denied(s.pre('Bash', { command: c })), `${path.basename(cwd)}: ${c}`);
  }
});

test('rooms: no one room lists them all: one part per room, linked; ending one ends both; what no room lists is left out and said', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  const outp = ok(m.sutarta('remember', '--kind', 'hold', '--text', 'Hold the header', '--who', 'Ana', '--why', 'she is redesigning it', '--until', 'Friday', '--paths', 'src/header/**', '--repos', 'submodule-a,submodule-b,submodule-c,frontend'));
  assert.match(outp, /Recorded hold \S+ and \S+ /);
  assert.match(outp, /Applies in: submodule-a, submodule-b \(kept in shared\); submodule-c \(kept in restricted, which will show it was said in main\)\. Left out: frontend \(no shared space you can read lists it\)\./);
  assert.match(outp, /Tell the person where it applies and what was left out\./);
  const [s1] = roomFiles(w.shared), [r1] = roomFiles(w.restricted);
  const group = /group: "([0-9a-f]+)"/.exec(s1.text)[1];
  assert.match(r1.text, new RegExp(`group: "${group}"`));
  assert.doesNotMatch(s1.text, /submodule-c/, 'the shared part never names submodule-c');
  const id = s1.file.replace(/\.md$/, '');
  const b = session(w.b, data, w.env);
  const e = ok(b.sutarta('end', id, '--why', 'Ana finished the header'));
  assert.match(e, /Also ended its other part: \S+ in restricted\./);
  assert.match(roomFiles(w.restricted)[0].text, /status: "ended"/);
  // Ended by someone who reads only one room: the other part ends at the next session start of a
  // machine that reads both.
  ok(m.sutarta('remember', '--kind', 'hold', '--text', 'Hold the footer', '--who', 'Ana', '--why', 'none', '--until', 'Friday', '--paths', 'src/footer/**', '--repos', 'submodule-b,submodule-c'));
  const sId = roomFiles(w.shared).find((f) => /Hold the footer/.test(f.text)).file.replace(/\.md$/, '');
  const solo = session(w.b, tmpdir(), { SUTARTA_SHARED: w.shared });
  const e2 = ok(solo.sutarta('end', sId, '--why', 'the footer is done'));
  assert.doesNotMatch(e2, /Also ended/);
  assert.match(roomFiles(w.restricted).find((f) => /Hold the footer/.test(f.text)).text, /status: "active"/);
  session(w.c, data, w.env).start();
  const rest = roomFiles(w.restricted).find((f) => /Hold the footer/.test(f.text)).text;
  assert.match(rest, /status: "ended"/);
  assert.match(rest, new RegExp(`ended_why: "its other part \\(${sId} in shared\\) was ended by .*: the footer is done"`));
  // Only names no readable room lists: refused, with the names there are.
  const none = m.sutarta('remember', '--kind', 'hold', '--text', 'Hold it', '--who', 'Ana', '--why', 'none', '--until', 'Friday', '--paths', 'src/**', '--repos', 'frontend');
  assert.equal(none.status, 2);
  assert.match(none.stderr, /no shared space this machine reads lists frontend\. The repos they list: main, submodule-a, submodule-b, backend, submodule-c/);
});

test('rooms: a hold for other repos says where its paths match no file, and when its end can\'t be seen', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  const some = ok(hold(m, '--repos', 'submodule-a,submodule-b', '--paths', 'src/billing/**'));
  assert.doesNotMatch(some, /No file matches/, 'both have src/billing');
  const none = ok(m.sutarta('remember', '--kind', 'hold', '--text', 'Hold the header', '--who', 'Ana', '--why', 'none', '--until', 'Friday', '--paths', 'packages/*/src/header/**', '--repos', 'submodule-a,submodule-b'));
  assert.match(none, /No file matches --paths in submodule-a \(packages\/\*\/src\/header\/\*\*\); submodule-b \(packages\/\*\/src\/header\/\*\*\): check the folder names there/);
  // A branch of main, for repos that aren't main: none of them can see the merge.
  const git = (...a) => execFileSync('git', ['-C', w.main, '-c', 'user.name=t', '-c', 'user.email=t@x.invalid', ...a], { stdio: 'pipe' });
  git('checkout', '-q', '-b', 'header-work');
  fs.writeFileSync(path.join(w.main, 'header.txt'), 'x\n');
  git('add', 'header.txt'); git('commit', '-qm', 'header');
  git('checkout', '-q', '-');
  const away = ok(m.sutarta('remember', '--kind', 'hold', '--text', 'Hold the billing code', '--who', 'Ana', '--why', 'none', '--until', 'header-work is merged', '--paths', 'src/billing/**', '--repos', 'submodule-b'));
  assert.match(away, /header-work is a branch of this repo, which is not one of the repos it applies in, so they can't see when it is merged: it stays until: sutarta end \S+ --why/);
  assert.doesNotMatch(away, /ends by itself once/);
});

test('rooms: in an orchestrator repo no room lists, a rule for a linked repo is kept with it as provenance, by the linked path', () => {
  const w = workspace();
  const data = tmpdir();
  const o = session(w.orchestrator, data, w.env);
  const outp = ok(o.sutarta('remember', '--kind', 'hold', '--text', 'submodule-a must not change its billing calls, because backend is changing the invoice API', '--who', 'me', '--why', 'none', '--until', 'Friday', '--paths', 'submodule-a/src/billing/**', '--repos', 'submodule-a'));
  assert.match(outp, /Applies in: submodule-a \(kept in shared, which will show it was said in orchestrator\)\./);
  const [f] = roomFiles(w.shared);
  assert.match(f.text, /repo: "example.invalid\/acme\/orchestrator"/);
  assert.match(f.text, /paths: \["submodule-a:src\/billing\/\*\*"\]/);
  const a = session(w.a, data, w.env);
  a.prompt('Fix the invoice.');
  assert.ok(denied(edit(a, path.join(w.a, 'src/billing/invoice.js'))), 'in a session opened in submodule-a');
  o.prompt('Run the agents.');
  assert.ok(denied(edit(o, path.join(w.orchestrator, 'submodule-a/src/billing/invoice.js'))), 'in the orchestrator, through the link');
  // Listed with the rules of the repos it reaches, and ended from there.
  const id = f.file.replace(/\.md$/, '');
  assert.match(ok(o.sutarta('list')), new RegExp(`${id}  hold.*\\(in submodule-a\\)`));
  assert.match(ok(o.sutarta('end', id, '--why', 'backend shipped')), /Ended/);
});

test('rooms: a convention for the submodules said in main is pending in each room, placed by each repo, and then left alone', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  m.say('Ana and I agreed today: all the submodules use the term member instead of user, one word for one thing.');
  const outp = ok(m.sutarta('place', '--kind', 'convention', '--text', 'Use the term member instead of user, in code and in text', '--who', 'Ana and me', '--why', 'one word for one thing', '--repos', 'submodule-a,submodule-b,submodule-c'));
  assert.match(outp, /Kept convention \S+ and \S+ for submodule-a, submodule-b, submodule-c: each places it in its own instruction files at its next session/);
  const [s1] = roomFiles(w.shared), [r1] = roomFiles(w.restricted);
  assert.match(s1.text, /pending: \["submodule-a","submodule-b"\]/);
  assert.match(r1.text, /pending: \["submodule-c"\]/);
  assert.doesNotMatch(s1.text, /submodule-c/);
  const id = s1.file.replace(/\.md$/, '');
  // The next session in submodule-b is asked to place it: one short line, the room's name, the id.
  const b = session(w.b, data, w.env);
  const start = ctxOf(b.first);
  assert.match(start, new RegExp(`not yet in this repo.s instruction files[^\\n]*\\n- convention ${id} from main \\(Ana, Dev One, \\d{4}-\\d\\d-\\d\\d\\): "Use the term member instead of user, in code and in text"\\nAlready decided: don.t ask\\. After this task, in this turn, place each: sutarta place --from <id>`));
  b.prompt('Place the member convention.');
  const placed = ok(b.sutarta('place', '--from', id, '--where', 'all'));
  const line = /^(- Use the term member.*)$/m.exec(placed)[1];
  // Placed in a reworded form: the edit sutarta printed is what landed, so it counts.
  fs.appendFileSync(path.join(w.b, 'CLAUDE.md'), `${line}\n`);
  b.post('Edit', { file_path: path.join(w.b, 'CLAUDE.md'), old_string: '', new_string: line });
  fs.writeFileSync(path.join(w.b, 'CLAUDE.md'), fs.readFileSync(path.join(w.b, 'CLAUDE.md'), 'utf8').replace(line, '- Say member, not user (Ana and Dev One).'));
  const b2 = session(w.b, data, w.env);
  assert.doesNotMatch(ctxOf(b2.first), /not yet in (its|this repo.s) instruction files/, 'reworded after placing: not asked again in this checkout');
  assert.match(roomFiles(w.shared)[0].text, /placed: \{"submodule-b":/);
  assert.match(ctxOf(session(w.a, data, w.env).first), /not yet in (its|this repo.s) instruction files/, 'submodule-a still has it to place');
  // M1: another checkout of submodule-b, on another machine, lacks the line (not merged yet): it is still
  // given, without the ask to place it again.
  const b3root = tmpdir();
  execFileSync('git', ['clone', '-q', w.b, b3root], { stdio: 'ignore' });
  execFileSync('git', ['-C', b3root, 'remote', 'set-url', 'origin', 'https://example.invalid/acme/submodule-b.git']);
  const other = ctxOf(session(b3root, tmpdir(), w.env).first);
  assert.match(other, /Use the term member instead of user.*\(placed by \S.* on \d{4}-\d\d-\d\d; it arrives with their change: don't place it again\)/);
  assert.doesNotMatch(other, /Already decided: don't ask/);
  // A parent session running a command in submodule-c is given it there (M2), once.
  m.prompt('Run the submodule-c tests.');
  const ran = ctxOf(m.pre('Bash', { command: 'cd packages/submodule-c && npm test' }));
  assert.match(ran, /submodule-c has a convention from main not yet in its instruction files: "Use the term member/);
  assert.doesNotMatch(ctxOf(edit(m, path.join(w.c, 'src/user/profile.js'))), /not yet in (its|this repo.s) instruction files/, 'once per session');
  // Declining needs the person's words; it holds in this checkout, and main is told at its next session.
  const c = session(w.c, data, { ...w.env, SUTARTA_TRANSCRIPT: path.join(tmpdir(), 'said.jsonl') });
  const r2 = roomFiles(w.restricted)[0].file.replace(/\.md$/, '');
  c.say('Rename the profile helper.');
  assert.equal(c.sutarta('place', '--from', r2, '--decline', 'restricted keeps its own wording').status, 2);
  c.say('No, restricted keeps its own wording here, skip that convention.');
  assert.match(ok(c.sutarta('place', '--from', r2, '--decline', 'restricted keeps its own wording')), /Declined here: .* main is told at its next session/);
  assert.doesNotMatch(ctxOf(session(w.c, data, w.env).first), /not yet in (its|this repo.s) instruction files/);
  assert.match(roomFiles(w.restricted)[0].text, /declined: \{"submodule-c":/);
  assert.doesNotMatch(roomFiles(w.restricted)[0].text, /placed:/, 'a decline is not a placing');
  const home = ctxOf(session(w.main, data, w.env).first);
  assert.match(home, /submodule-c declined the convention said here, "Use the term member.*": .*"restricted keeps its own wording"\. Tell the person\./);
  assert.doesNotMatch(ctxOf(session(w.main, data, w.env).first), /declined the convention/, 'told once');
});

test('rooms: a decision for other repos that forbids a command says a block is what stops it; --help works on any subcommand', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  const o = ok(m.sutarta('place', '--kind', 'decision', '--text', 'Never run the reset script in submodule-c', '--who', 'Ana', '--why', 'none', '--repos', 'submodule-c'));
  assert.match(o, /A decision stops nothing by itself: .* sutarta remember --kind block .* --repos submodule-c\./);
  assert.doesNotMatch(ok(m.sutarta('place', '--kind', 'convention', '--text', 'Use the term member', '--who', 'Ana', '--why', 'none', '--repos', 'submodule-b')), /stops nothing/);
  for (const args of [['place', '--help'], ['remember', '--help', '--kind', 'hold'], ['--help'], ['shared', 'show', '-h']]) assert.match(ok(m.sutarta(...args)), /sutarta place --kind decision/, args.join(' '));
});

test('rooms: a repo no shared space this person can read lists is named at the start, and left out and said when meant', () => {
  const w = workspace();
  assert.doesNotMatch(ctxOf(session(w.a, tmpdir(), w.env).first), /In no shared space you can read/, 'one who reads every room');
  // A second person: no access to restricted, submodule-c not checked out.
  execFileSync('git', ['-C', w.main, 'submodule', 'deinit', '-q', '-f', 'packages/submodule-c'], { stdio: 'ignore' });
  const env2 = { SUTARTA_SHARED: w.shared };
  const a = session(w.a, tmpdir(), env2);
  assert.match(ctxOf(a.first), /In no shared space you can read: submodule-c \(if the person means them too, name them in --repos/);
  const o = ok(a.sutarta('place', '--kind', 'convention', '--text', 'Use the term member', '--who', 'Ana', '--why', 'none', '--where', 'all', '--repos', 'submodule-a,submodule-b,submodule-c'));
  assert.match(o, /Left out: submodule-c \(no shared space you can read lists it\)\. Tell the person where it applies and what was left out\./);
});

test('rooms: a note with --files reaches the files it names in the repos it is for; --for keeps a rule from other agents', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  ok(m.sutarta('remember', '--kind', 'note', '--text', 'Invoice numbers come from the backend now', '--who', 'Bo', '--why', 'none', '--about', 'invoice numbering', '--files', 'packages/submodule-b/src/billing/**', '--repos', 'submodule-b'));
  assert.match(roomFiles(w.shared)[0].text, /files: \["submodule-b:src\/billing\/\*\*"\]/);
  const a = session(w.a, data, w.env);
  a.prompt('Look at the code.');
  assert.match(ctxOf(a.pre('Read', { file_path: path.join(w.a, '../submodule-b/src/billing/invoice.js') })), /Invoice numbers come from the backend/);
  const broad = m.sutarta('remember', '--kind', 'note', '--text', 'x', '--who', 'Bo', '--why', 'none', '--about', 'invoice numbering', '--files', '**/*.js', '--repos', 'submodule-b');
  assert.equal(broad.status, 2);
  assert.match(broad.stderr, /covers every file/);
  ok(m.sutarta('remember', '--kind', 'hold', '--text', 'Only for the other agent', '--who', 'me', '--why', 'none', '--until', 'Friday', '--paths', 'src/user/**', '--repos', 'submodule-b', '--for', 'codex'));
  const b = session(w.b, data, w.env);
  b.prompt('Edit the profile.');
  assert.ok(!denied(edit(b, path.join(w.b, 'src/user/profile.js'))), 'kept for codex: not applied here');
  assert.equal(m.sutarta('remember', '--kind', 'hold', '--text', 'x', '--who', 'me', '--why', 'none', '--until', 'Friday', '--paths', 'src/**', '--for', 'someone').status, 2);
});

test('rooms: a git room needs the person\'s yes on this machine before a rule for other repos goes there', () => {
  const w = workspace();
  const bare = path.join(tmpdir(), 'room.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const work = tmpdir();
  execFileSync('git', ['clone', '-q', bare, work], { stdio: 'ignore' });
  fs.writeFileSync(path.join(work, 'repos.json'), JSON.stringify({ version: 1, name: 'team', repos: { 'submodule-b': { match: ['example.invalid/acme/submodule-b'] } } }));
  execFileSync('git', ['add', '-A'], { cwd: work });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'room'], { cwd: work });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: work, stdio: 'ignore' });
  const env = { SUTARTA_SHARED: `file://${bare}` };
  const data = tmpdir();
  const transcript = path.join(tmpdir(), 'said.jsonl');
  const a = session(w.a, data, { ...env, SUTARTA_TRANSCRIPT: transcript });
  const no = hold(a, '--repos', 'submodule-b', '--paths', 'src/billing/**');
  assert.equal(no.status, 2);
  assert.match(no.stderr, /sends it off this machine, and the person hasn't said yes to that here\. Ask them; on their yes: sutarta shared accept team/);
  assert.equal(a.sutarta('shared', 'accept', 'team').status, 2, 'not without their words');
  fs.writeFileSync(transcript, JSON.stringify({ type: 'user', message: { role: 'user', content: 'Yes, share it with the team.' } }) + '\n');
  ok(a.sutarta('shared', 'accept', 'team'));
  const outp = ok(hold(a, '--repos', 'submodule-b', '--paths', 'src/billing/**'));
  assert.match(outp, /Applies in: submodule-b \(kept in team, which will show it was said in submodule-a\)\./);
  assert.doesNotMatch(outp, /push failed/);
  assert.match(execFileSync('git', ['--git-dir', bare, 'log', '--oneline', 'main']).toString(), /sutarta: add hold/);
  // remove: a clone holding a commit that never reached the repo is not removed.
  const clone = fs.readdirSync(path.join(data, 'shared')).map((d) => path.join(data, 'shared', d, 'repo')).find((d) => fs.existsSync(path.join(d, '.git')));
  fs.writeFileSync(path.join(clone, 'memories', 'x.md'), 'x\n');
  execFileSync('git', ['add', '-A'], { cwd: clone });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'unpushed'], { cwd: clone });
  a.prompt('Please remove the team shared space.');
  assert.match(reasonOf(a.pre('Bash', { command: 'sutarta shared remove team' })), /removes a shared space: team\. Only this machine's copy of \S+ goes; the repo stays as it is\. It runs only if/);
  const kept = a.sutarta('shared', 'remove', 'team');
  assert.equal(kept.status, 4);
  assert.match(kept.stderr, /never reached .* Removing it now loses them/);
  assert.ok(fs.existsSync(clone));
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: clone, stdio: 'ignore' });
  // git can't read the clone: not removed either.
  const idx = path.join(clone, '.git', 'index');
  const good = fs.readFileSync(idx);
  fs.writeFileSync(idx, 'not an index');
  const unread = a.sutarta('shared', 'remove', 'team');
  assert.equal(unread.status, 4);
  assert.match(unread.stderr, /git can't say whether/);
  fs.writeFileSync(idx, good);
  assert.match(ok(a.sutarta('shared', 'remove', 'team')), /Removed this machine's copy of team/);
  later(data);
});

test('rooms: a note for one repo makes only that repo\'s reads go through Node', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  ok(m.sutarta('remember', '--kind', 'note', '--text', 'Invoice numbers come from the backend now', '--who', 'Bo', '--why', 'none', '--about', 'invoice numbering', '--files', 'src/billing/**', '--repos', 'submodule-b'));
  const hotHas = (root) => {
    const real = fs.realpathSync(root);
    let files = [];
    try { files = fs.readdirSync(path.join(data, 'hot')); } catch { /* none */ }
    return files.some((f) => fs.readFileSync(path.join(data, 'hot', f), 'utf8').split('\n').some((l) => l === root || l === real || l.startsWith(`${real}/`) || l.startsWith(`${root}/`)));
  };
  session(w.a, data, w.env).prompt('Tidy the profile code.');
  session(w.b, data, w.env).prompt('Tidy the billing code.');
  assert.equal(hotHas(w.a), false, 'submodule-a: no note applies there');
  assert.equal(hotHas(w.b), true);
});

test('rooms: the repos a session reaches are worked out once and kept while the root is unchanged', () => {
  const w = workspace();
  const data = tmpdir();
  // No background judge: this test edits the session file without the store's lock, and the judge,
  // writing its verdict at the same moment, would put the old list back.
  const m = session(w.main, data, { ...w.env, SUTARTA_JUDGE: 'off' });
  m.start();
  m.prompt('Tidy up.');
  const file = fs.readdirSync(path.join(data), { recursive: true }).map(String).find((f) => f.includes(m.base.session_id) && f.endsWith('.json') && !f.includes('walks-'));
  const near = JSON.parse(fs.readFileSync(path.join(data, file), 'utf8')).near;
  assert.ok(near && near.list.length === 4, 'main and its three submodules');
  // A list kept for this key is used as it is.
  const sess = JSON.parse(fs.readFileSync(path.join(data, file), 'utf8'));
  sess.near.list = sess.near.list.slice(0, 1);
  fs.writeFileSync(path.join(data, file), JSON.stringify(sess));
  m.prompt('Change the billing code in submodule-b.');
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, file), 'utf8')).near.list.length, 1, 'not worked out again');
  // The root changes (a folder added): worked out again.
  fs.mkdirSync(path.join(w.main, 'newdir'));
  m.prompt('And now?');
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, file), 'utf8')).near.list.length, 4);
});

test('rooms: a yes given per project before it was per shared space counts once, then is cleared', () => {
  const w = workspace();
  const bare = path.join(tmpdir(), 'room.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const work = tmpdir();
  execFileSync('git', ['clone', '-q', bare, work], { stdio: 'ignore' });
  fs.writeFileSync(path.join(work, 'repos.json'), JSON.stringify({ version: 1, name: 'team', repos: { 'submodule-b': { match: ['example.invalid/acme/submodule-b'] } } }));
  execFileSync('git', ['add', '-A'], { cwd: work });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'room'], { cwd: work });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: work, stdio: 'ignore' });
  const data = tmpdir();
  const b = session(w.b, data, { SUTARTA_SHARED: `file://${bare}` });
  b.start();
  const until = Date.now() + 15000;
  const cloned = () => (fs.existsSync(path.join(data, 'shared')) ? fs.readdirSync(path.join(data, 'shared')).find((d) => fs.existsSync(path.join(data, 'shared', d, 'repo', '.git'))) : null);
  while (!cloned() && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  const id = cloned();
  assert.ok(id, 'the clone was made');
  const marker = path.join(data, 'shared', id, 'accepted');
  const proj = fs.readdirSync(path.join(data, 'projects')).map((k) => path.join(data, 'projects', k)).find((d) => fs.existsSync(path.join(d, 'project.json')) && JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8')).root === fs.realpathSync(w.b) || fs.existsSync(path.join(d, 'project.json')) && JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8')).root === w.b);
  assert.ok(proj, 'the project folder');
  fs.rmSync(marker, { force: true });
  fs.mkdirSync(path.join(proj, 'state'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'state', 'team.json'), JSON.stringify({ id }));
  b.prompt('Tidy up.');
  assert.ok(fs.existsSync(marker), 'the old yes is carried over');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(proj, 'state', 'team.json'), 'utf8')), {}, 'and cleared');
  fs.rmSync(marker); // shared remove, and a new copy later
  b.prompt('Next.');
  assert.equal(fs.existsSync(marker), false, 'not a yes again');
  later(data);
});

test('rooms: shared show says what each room holds; shared remove needs the person\'s approval', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  ok(m.sutarta('remember', '--kind', 'hold', '--text', 'Hold it', '--who', 'Ana', '--why', 'none', '--until', 'Friday', '--paths', 'src/**', '--repos', 'submodule-c'));
  const show = ok(m.sutarta('shared', 'show'));
  assert.match(show, /^shared: .* \(a folder on this machine\)\n  repos: main, submodule-a, submodule-b, backend\n  memories: 0 in force, 0 ended/m);
  assert.match(show, /^restricted: [\s\S]*memories: 1 in force/m);
  assert.equal(m.bare(['shared', 'remove', 'restricted']).status, 4);
  assert.equal(fs.existsSync(path.join(w.restricted, 'repos.json')), true);
  const asked = m.pre('Bash', { command: 'sutarta shared remove restricted' });
  assert.equal(asked?.hookSpecificOutput?.permissionDecision, 'ask', 'never approved by itself');
  assert.ok(reasonOf(asked).includes(`removes a shared space: restricted. Its rules move out of the folder ${w.restricted}, so everyone who uses that folder loses them. It runs only if`), reasonOf(asked));
  const own = m.bare(['shared', 'remove', 'restricted'], { SUTARTA_SESSION: '', CLAUDECODE: '' });
  assert.equal(own.status, 4, 'from a terminal: refused, as in 0.3.2');
  assert.match(own.stderr, /only the person can remove a shared space/);
  assert.equal(fs.existsSync(path.join(w.restricted, 'repos.json')), true);
  // Typed after ! in the session it is the person's: it gets as far as looking the name up.
  const transcript = m.base.transcript_path;
  fs.mkdirSync(path.dirname(transcript), { recursive: true });
  fs.writeFileSync(path.join(path.dirname(transcript), '../../history.jsonl'), JSON.stringify({ display: '!sutarta shared remove nope', timestamp: Date.now(), sessionId: m.base.session_id }) + '\n');
  assert.match(m.bare(['shared', 'remove', 'nope'], { SUTARTA_TRANSCRIPT: transcript }).stderr, /give one of: .*restricted/);
  m.prompt('Please remove the restricted shared space, we are done with it.');
  // A move that fails is said as one, and nothing else is removed.
  fs.writeFileSync(path.join(data, 'removed'), 'a file in the way');
  const stuck = m.sutarta('shared', 'remove', 'restricted');
  assert.equal(stuck.status, 1);
  assert.match(stuck.stderr, /couldn't move memories and repos\.json out of .* restricted is still in use; nothing else was removed/);
  assert.ok(fs.existsSync(path.join(w.restricted, 'repos.json')) && fs.existsSync(path.join(w.restricted, 'memories')));
  fs.rmSync(path.join(data, 'removed'));
  fs.writeFileSync(path.join(w.restricted, 'README'), 'Our own notes about this folder.\n');
  const gone = ok(m.sutarta('shared', 'remove', 'restricted'));
  assert.match(gone, /Moved what sutarta kept in .* the README there is not sutarta's, so it stays/);
  assert.equal(fs.existsSync(path.join(w.restricted, 'repos.json')), false);
  assert.equal(fs.existsSync(path.join(w.restricted, 'memories')), false);
  assert.equal(fs.readFileSync(path.join(w.restricted, 'README'), 'utf8'), 'Our own notes about this folder.\n');
  // Nothing was deleted: the memories are in the data folder, to put back by hand.
  const [moved] = fs.readdirSync(path.join(data, 'removed'));
  assert.match(moved, /^restricted-\d{4}-\d\d-\d\d-/);
  assert.equal(fs.readdirSync(path.join(data, 'removed', moved, 'memories')).filter((f) => f.endsWith('.md')).length, 1);
  assert.ok(fs.existsSync(path.join(data, 'removed', moved, 'repos.json')));
});

test('rooms: the start context stays small in a two-room workspace with rules in force', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  ok(hold(m, '--repos', 'submodule-a,submodule-b,submodule-c', '--paths', 'src/billing/**'));
  // Three pending conventions, two of them long: one short line each, cut to 160 characters.
  ok(m.sutarta('place', '--kind', 'convention', '--text', 'Use the term member instead of user, in code and in text', '--who', 'Ana', '--why', 'none', '--repos', 'submodule-a,submodule-b,submodule-c'));
  const guess = m.sutarta('place', '--kind', 'convention', '--text', 'Use board aB3dE5fG7hJ9kL2mN4pQ6rS8', '--who', 'Ana', '--why', 'none', '--repos', 'submodule-a');
  assert.equal(guess.status, 3, 'a line for other repos never holds a random-looking string');
  ok(m.sutarta('place', '--kind', 'convention', '--text', `Money amounts are integers in cents everywhere, ${'in the API, in the database and in every test fixture, '.repeat(4)}`, '--who', 'Bo', '--why', 'none', '--repos', 'submodule-a,submodule-b,submodule-c'));
  ok(m.sutarta('place', '--kind', 'decision', '--text', `Dates go over the wire as ISO 8601 strings in UTC, ${'never as local time or epoch numbers, '.repeat(4)}`, '--who', 'Ana', '--why', 'none', '--repos', 'submodule-a,submodule-b,submodule-c'));
  for (const cwd of [w.main, w.a, w.c, w.orchestrator]) {
    const start = ctxOf(session(cwd, data, w.env).first);
    assert.ok(start.length <= 1200, `${path.basename(cwd)}: ${start.length} characters\n${start}`);
  }
});

test('the question names what the command will act on, when two things share an id', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  ok(m.sutarta('place', '--kind', 'convention', '--text', 'Use the term member', '--who', 'Ana', '--why', 'none', '--repos', 'submodule-c'));
  const kept = roomFiles(w.restricted)[0].file.replace(/\.md$/, '');
  const c = session(w.c, data, w.env);
  c.prompt('x');
  const own = ok(c.sutarta('remember', '--kind', 'hold', '--text', 'Leave docs alone', '--who', 'Ana', '--why', 'none', '--until', 'Ana says so', '--paths', 'docs/**')).match(/\d{8}-[0-9a-f]{8}/)[0];
  const asks = (...args) => reasonOf(c.pre('Bash', { command: `sutarta ${args.join(' ')} --why x`.replace(/(--decline .*) --why x/, '$1') }));
  // The hold gets the convention's id.
  const local = path.join(/^store: (.*)$/m.exec(ok(c.sutarta('status')))[1], 'memories', `${kept}.md`);
  fs.mkdirSync(path.dirname(local), { recursive: true });
  fs.writeFileSync(local, roomFiles(w.restricted).find((f) => f.file === `${own}.md`).text.replaceAll(own, kept));
  assert.match(asks('place', '--from', kept, '--decline', "'wrong here'"), /convention "Use the term member/);
  assert.match(asks('end', kept), /hold "Leave docs alone"/);
  fs.rmSync(local);
  // In a shared space only: `end` finds it, `move` looks among this project's own.
  assert.match(asks('end', kept), /Use the term member/);
  assert.doesNotMatch(asks('move', kept, '--to', 'me'), /Use the term member/);
});

test('a note and a pending convention go along with the question, and are not counted as given', () => {
  const w = workspace();
  const data = tmpdir();
  const a = session(w.a, data, w.env);
  a.prompt('x');
  ok(a.sutarta('remember', '--kind', 'note', '--text', 'Invoices are in cents', '--who', 'Ana', '--why', 'none', '--about', 'invoice', '--repos', 'main'));
  const m = session(w.main, data, w.env);
  m.prompt('x');
  ok(m.sutarta('place', '--kind', 'convention', '--text', 'Use the term member', '--who', 'Ana', '--why', 'none', '--repos', 'submodule-c'));
  const end = "sutarta end 20261201-aaaaaaaa --why packages/submodule-c/src/invoice.js";
  for (const c of [end, end, 'wc -l packages/submodule-c/src/invoice.js']) {
    const text = ctxOf(m.pre('Bash', { command: c }));
    assert.match(text, /Invoices are in cents/, c);
    assert.match(text, /submodule-c has a convention from main/, c);
  }
});
