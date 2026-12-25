// Rules that can't be read are not taken for no rules (core/damage.js): the person and the agent are told at the start,
// and every command that would otherwise answer that there is nothing says so.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cliData, tmpdir } from '../helpers.mjs';
import { add, contract, edit, git, idIn, kept, ok, put } from './drivers.mjs';

const FOOTER = 'server/footer.js';
const root000 = process.getuid?.() === 0; // root reads what is closed to everyone
const hold = (s) => idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the footer alone', '--who', 'Ana', '--why', 'none', '--until', 'she says so', '--paths', FOOTER)));
const swap = (p) => { fs.renameSync(p, `${p}.was`); fs.writeFileSync(p, 'x'); return () => { fs.rmSync(p); fs.renameSync(`${p}.was`, p); }; };
const shut = (p) => { fs.chmodSync(p, 0); return () => fs.chmodSync(p, 0o700); };
const memories = (data) => path.dirname(kept(data).find((f) => /memories\/[^/]+\.md$/.test(f.file)).file);
const CANT = /the rules of this project can't be read, so none of them can be checked/;

// The person is spoken to: why, what it means now, what they can do. The agent's instructions aren't for them.
const TOLD = /sutarta can't read the rules of this project: .+\. No hold or block of this project stops anything now\. What you can do: (give your user access to it again|move that file away and put the folder back in its place|connect the disk it leads to, or correct the link)\./;
const toPerson = (text, what) => { assert.match(text, what); assert.doesNotMatch(text, /the person|tell them|don't take it that/); };

const BREAKS = {
  'closed to the person': (data) => shut(data),
  'with a file in its place': (data) => swap(data),
  'with its rules closed': (data) => shut(memories(data)),
  'with its rules closed but for their names': (data) => { const p = memories(data); fs.chmodSync(p, 0o600); return () => fs.chmodSync(p, 0o700); },
  'with a file in place of its rules': (data) => swap(memories(data)),
  'on a disk that is gone': (data) => { fs.renameSync(data, `${data}.was`); fs.symlinkSync(`${data}.gone`, data); return () => { fs.rmSync(data); fs.renameSync(`${data}.was`, data); }; },
};
const LAST = /sutarta can't read the rules of this project: .+\. What was last read of them still holds; a rule saved or ended since then isn't known, nor one with a secret in it \(such as a value from your \.env\)\. What you can do: (give your user access to it again|move that file away and put the folder back in its place)\./;
const LAST_AGENT = /the rules of this project can't be read, so what was last read of them still holds/;
// settled: the folder last changed a while ago, so the index answers without a look at each file (store.js). What is said
// and what holds may not hang on that: under load a test, or a person, is on either side of it.
for (const [how, breaks] of Object.entries(BREAKS)) for (const settled of [false, true]) {
  if (root000 && /closed/.test(how)) continue;
  const known = /its rules/.test(how), [TO_AGENT, TO_PERSON] = known ? [LAST_AGENT, LAST] : [CANT, TOLD];
  contract(`a data folder ${how}${settled ? ', settled before' : ''}: told at the start to both, and by status, list, why and check`, (host) => {
    const data = path.join(cliData(), 'data'), root = host.project();
    fs.mkdirSync(data);
    const id = hold(host.session(root, { data }));
    add(root, FOOTER, 'x\n'); git(root, 'add', '-A');
    if (settled) { fs.utimesSync(memories(data), new Date(Date.now() - 1e6), new Date(Date.now() - 1e6)); host.session(root, { data }); }
    const mend = breaks(data);
    try {
      const s = host.session(root, { data });
      assert.match(s.first.context, TO_AGENT);
      assert.match(s.first.context, /don't take it that there is no rule: tell them so/);
      toPerson(s.first.notice, TO_PERSON);
      const status = s.personRuns('status');
      assert.equal(status.status, 0, status.stderr);
      toPerson(status.stdout, TO_PERSON);
      assert.match(s.sutarta('status').stdout, TO_AGENT, 'the agent asks');
      assert.equal(!!s.tries(edit(FOOTER)).refused, known, 'what is said of it is so');
      for (const args of [['list'], ['why', FOOTER], ['check']]) {
        const r = s.personRuns(...args);
        assert.equal(r.status, known && args[0] === 'check' ? 5 : 0, r.stderr);
        toPerson(r.stderr, TO_PERSON);
        assert.equal(/Leave the footer alone/.test(r.stdout + r.stderr), known, args[0]);
        assert.doesNotMatch(r.stdout, /No memories recorded|No rule sutarta knows|breaks a rule\./);
      }
      if (known) assert.match(s.personRuns('end', id, '--why', 'done').stderr, /can't be marked as ended/);
      assert.notEqual(s.personRuns('remember', '--kind', 'hold', '--text', 'x', '--who', 'me', '--why', 'none', '--until', 'x', '--paths', 'ui/**').status, 0, 'nothing seems kept');
    } finally { mend(); }
    const s = host.session(root, { data });
    assert.doesNotMatch(s.first.context + s.first.notice, /can't (be )?read/);
    assert.ok(s.tries(edit(FOOTER)).refused, 'put right, it holds again');
  });
}

contract('a data folder with nothing in it yet is not a damaged one', (host) => {
  const data = path.join(cliData(), 'data'), s = host.session(host.project(), { data });
  assert.doesNotMatch(s.first.context + s.first.notice + s.personRuns('status').stdout, /can't (be )?read|damaged/);
});

const HURT = { 'cut off': (f, t) => fs.writeFileSync(f, t.slice(0, 60)), 'emptied': (f) => fs.writeFileSync(f, ''), 'of a merge conflict': (f, t) => fs.writeFileSync(f, t.replace('\n', '\n<<<<<<< HEAD\n')), 'without its kind': (f, t) => fs.writeFileSync(f, t.replace(/^kind: .*\n/m, '')) };
for (const [how, breaks] of Object.entries(HURT)) contract(`a rule's file ${how}: what was last read of it holds, and it is told`, (host) => {
  const data = cliData(), root = host.project(), id = hold(host.session(root, { data }));
  const { file, text } = kept(data).find((f) => f.file.endsWith(`${id}.md`));
  breaks(file, text);
  for (let i = 0; i < 2; i++) {
    const s = host.session(root, { data });
    assert.match(s.first.context, new RegExp(`file of a rule of this project is damaged or closed, so what was last read of it still holds: [^\\n]*${id}`));
    for (const said of [s.first.notice, s.personRuns('status').stdout]) toPerson(said, new RegExp(`can't read the file of a rule of this project: [^\\n]*${id}\\.md .*The last known version still holds\\. What you can do: repair the file, or delete it if the rule is over\\.`));
    assert.match(s.tries(edit(FOOTER)).refused, /Leave the footer alone/);
  }
  const end = host.session(root, { data }).personRuns('end', id, '--why', 'done');
  assert.equal(end.status, 2);
  assert.match(end.stderr, /is damaged or closed, so it can't be marked as ended/);
  fs.rmSync(file);
  const s = host.session(root, { data });
  assert.doesNotMatch(s.first.context + s.first.notice, /damaged/);
  assert.equal(s.tries(edit(FOOTER)).refused, '', 'the person deleted it: gone');
});

contract("a rule's file that nothing was ever read of is told of, and the other rules hold", (host) => {
  const data = cliData(), root = host.project(), s = host.session(root, { data });
  hold(s);
  fs.writeFileSync(path.join(memories(data), '20261201-0a0a0a0a.md'), 'garbage');
  const t = host.session(root, { data });
  assert.match(t.first.context, /isn't known what it says, and it stops nothing: [^\n]*20261201-0a0a0a0a\.md/);
  toPerson(t.first.notice, /20261201-0a0a0a0a\.md .*What it says isn't known, so it stops nothing now\. What you can do: repair the file, or delete it and tell the agent the rule again\./);
  assert.match(t.sutarta('list').stderr, /20261201-0a0a0a0a\.md/);
  assert.ok(t.tries(edit(FOOTER)).refused);
});

contract('a damaged rule in a shared space is told of with the space', (host) => {
  const root = host.project(), space = tmpdir(), data = cliData();
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  put(space, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
  put(space, 'memories/20261201-0a0a0a0a.md', '---\nid: "20261201-0a0a0a0a"\n<<<<<<< HEAD\n');
  const s = host.session(root, { data, env: { SUTARTA_SHARED: space } });
  assert.match(s.first.context, /the file of a rule of the shared space [^\n]* is damaged or closed/);
  toPerson(s.first.notice, /can't read the file of a rule of the shared space /);
});

const SPACES = {
  closed: (space) => shut(space),
  'with a damaged list of projects': (space) => { const f = path.join(space, 'repos.json'), was = fs.readFileSync(f); fs.writeFileSync(f, '{"repos": {'); return () => fs.writeFileSync(f, was); },
  'with its rules closed': (space) => shut(path.join(space, 'memories')),
};
for (const [how, breaks] of Object.entries(SPACES)) {
  if (root000 && /closed/.test(how)) continue;
  contract(`a shared space ${how} is told of at the start and in status`, (host) => {
    const root = host.project(), space = tmpdir(), data = cliData(), env = { SUTARTA_SHARED: space };
    git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
    put(space, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
    hold(host.session(root, { data, env }));
    const mend = breaks(space);
    try {
      const s = host.session(root, { data, env });
      assert.match(s.first.context, /shared space [^\n]* can't be read, so (none of its rules can be checked|what was last read of them still holds)/);
      for (const said of [s.first.notice, s.personRuns('status').stdout]) toPerson(said, /can't read (the rules of )?the shared space .*(No hold or block kept there stops anything now|What was last read of them still holds; .*)\. What you can do: /);
    } finally { mend(); }
    const s = host.session(root, { data, env });
    assert.doesNotMatch(s.first.context + s.first.notice, /can't (be )?read/);
    assert.ok(s.tries(edit(FOOTER)).refused);
  });
}

contract("the damaged file of a rule that had ended is nothing to tell", (host) => {
  const data = cliData(), root = host.project(), id = hold(host.session(root, { data }));
  assert.equal(host.session(root, { data }).personRuns('end', id, '--why', 'done').status, 0);
  host.session(root, { data });
  fs.writeFileSync(kept(data).find((f) => f.file.endsWith(`${id}.md`)).file, 'garbage');
  for (let i = 0; i < 2; i++) {
    const s = host.session(root, { data });
    assert.doesNotMatch([s.first.context, s.first.notice, s.personRuns('status').stdout].join(), /damaged|still holds|can't (be )?read/);
    assert.equal(s.tries(edit(FOOTER)).refused, '');
  }
});
