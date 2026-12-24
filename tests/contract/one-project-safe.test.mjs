// One project, two CLIs (one-project.test.mjs), when something goes wrong: a copy that stopped half way, a profile or
// a folder that is gone, a place that can't be read, a file that must not be copied. No rule stops holding, holds
// where it wasn't said, or comes back, without the person hearing of it. Each for a hold and for a block.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cliData, tmpdir } from '../helpers.mjs';
import { fakeClaude } from '../adapters/claude-code/flow.mjs';
import { base } from '../../core/machine.js';
import { identify } from '../../core/project.js';
import { openStore } from '../../core/store.js';
import { twoClis, edit, get, git, idIn, kept, ok, put, shell, write } from './drivers.mjs';

const KINDS = {
  hold: { args: ['--until', 'the audit is over', '--paths', 'server/**'], breaks: edit('server/greet.js', 'hello', 'hi') },
  block: { args: ['--run', 'npm run reset', '--start', 'strict'], breaks: shell('npm run reset') },
};
const RULE = 'Ana wants it this way';
const all = (said) => Object.values(said).join('\n');
const printed = (r) => r.stdout + r.stderr;
const start = (host, root, opts = {}) => host.session(root, { data: cliData(), ...opts });
const save = (s, kind, text = RULE) => idIn(ok(s.sutarta('remember', '--kind', kind, '--text', text, '--who', 'Ana', '--why', 'none', ...KINDS[kind].args)));
const stops = (s, kind) => { s.says('go on'); return all(s.tries(KINDS[kind].breaks)); };
const ownDir = (data) => { const p = path.join(data, 'projects'); return path.join(p, fs.readdirSync(p)[0], 'memories'); };
const placeOf = (root) => { const p = path.join(base(), 'projects'); return fs.readdirSync(p).map((k) => path.join(p, k)).find((d) => { try { return JSON.parse(get(d, 'project.json')).root === root; } catch { return false; } }); };
const ends = (s, id) => ok(s.personRuns('end', id, '--why', 'the audit is over'));
/** The data folder of a CLI that kept a rule in this project (key) before it shared any: fn saves it. */
function fromBefore(host, key, fn) {
  const s = start(host, host.project()), id = fn(s), dir = path.dirname(ownDir(s.data));
  fs.renameSync(dir, path.join(path.dirname(dir), key));
  return { data: s.data, id, file: (x = id) => path.join(s.data, 'projects', key, 'memories', `${x}.md`) };
}
const keyOf = (data) => path.basename(path.dirname(ownDir(data)));
/** Rewritten as an update writes it: in a new file. */
const rewrite = (file, fn) => { fs.writeFileSync(`${file}.new`, fn(fs.readFileSync(file, 'utf8'))); fs.renameSync(`${file}.new`, file); };
const ROOT = process.getuid() === 0; // reads every file, whatever its mode

for (const kind of Object.keys(KINDS)) {
  twoClis(`a ${kind} copied by a join that stopped half way, then ended, does not come back`, (host, other) => {
    const root = host.project(), a = start(host, root), id = save(a, kind), same = fromBefore(other, keyOf(a.data), (s) => save(s, kind, 'Said in both'));
    const twin = save(a, kind, 'Said in both'), left = path.join(placeOf(root), 'memories');
    fs.mkdirSync(left, { recursive: true });
    for (const x of [id, twin]) fs.copyFileSync(path.join(ownDir(a.data), `${x}.md`), path.join(left, `${x}.md`));
    fs.copyFileSync(same.file(), path.join(left, `${same.id}.md`));
    ends(a, id);
    const b = other.session(root, { data: same.data });
    for (const s of [a, b]) assert.doesNotMatch(stops(s, kind), new RegExp(RULE));
    const list = ok(a.sutarta('list')).stdout;
    assert.match(list, /Said in both/);
    assert.doesNotMatch(list, /Said in both[^]*Said in both/);
  });

  twoClis(`the profile that shares is gone: a ${kind} of another profile stays its own, and the person hears why`, (host, other) => {
    const root = host.project(), work = start(host, root), b = start(other, root), ours = save(b, kind, 'Said at work');
    const mine = start(host, root);
    assert.match(mine.first.notice, /This profile keeps its own/);
    save(mine, kind, 'A private matter');
    fs.rmSync(work.data, { recursive: true });
    const said = mine.starts('startup');
    b.starts('startup');
    assert.doesNotMatch(stops(b, kind), /A private matter/);
    assert.doesNotMatch(stops(mine, kind), /Said at work/);
    assert.match(stops(mine, kind), /A private matter/);
    assert.match(said.notice, /gone/);
    assert.equal(mine.starts('startup').notice, '', 'once');
    // Installed again where it was, it has them all.
    fs.mkdirSync(work.data);
    const again = host.session(root, { data: work.data });
    assert.match(stops(again, kind), /Said at work/);
    assert.match(printed(ok(again.sutarta('list'))), new RegExp(ours));
  });

  twoClis(`a place that can't be read: the ${kind} said since is missing, and both the person and the agent are told so`, (host, other) => {
    const HALF = '{"format": 1, "tools": [';
    const spoils = {
      link: (p) => { fs.renameSync(p, `${p}-moved`); fs.symlinkSync(`${p}-moved`, p); return () => { fs.unlinkSync(p); fs.renameSync(`${p}-moved`, p); }; },
      json: (p) => { const f = path.join(p, 'project.json'), was = fs.readFileSync(f); fs.writeFileSync(f, HALF); return () => { assert.equal(fs.readFileSync(f, 'utf8'), HALF, 'left as it is'); fs.writeFileSync(f, was); }; },
      missing: (p) => { const f = path.join(p, 'project.json'); fs.renameSync(f, `${f}.away`); return () => { assert.ok(!fs.existsSync(f), 'none is made up'); fs.renameSync(`${f}.away`, f); }; },
      ...(ROOT ? {} : { mode: (p) => { fs.chmodSync(p, 0); return () => fs.chmodSync(p, 0o700); } }),
    };
    for (const [how, spoil] of Object.entries(spoils)) {
      const root = host.project(), a = start(host, root);
      save(a, kind, 'Said before');
      const b = start(other, root);
      save(b, kind);
      const place = placeOf(root), files = fs.readdirSync(path.join(place, 'memories')), repair = spoil(place);
      for (const s of [a, b]) {
        const said = s.starts('startup');
        for (const text of [said.notice, said.context, printed(ok(s.sutarta('status')))]) assert.match(text, /can't be read.*holds and blocks/s, how);
        assert.doesNotMatch(said.context + printed(ok(s.sutarta('list', '--all'))), /older than/, how);
      }
      assert.match(stops(a, kind), /Said before/, how);
      repair();
      assert.deepEqual(fs.readdirSync(path.join(place, 'memories')), files, 'nothing was cleared away');
      for (const s of [a, b]) {
        assert.doesNotMatch(s.starts('startup').context, /can't be read/);
        assert.match(printed(ok(s.sutarta('list'))), new RegExp(RULE), how);
        assert.match(stops(s, kind), new RegExp(`Said before|${RULE}`), how);
      }
    }
  });

  twoClis(`a command that began before they shared: the end of a ${kind} and a new one both count`, (host, other) => {
    const root = host.project(), a = start(host, root), id = save(a, kind, 'Said before');
    const open = () => openStore(identify(root), { data: a.data, env: {}, hostName: host.name });
    const [one, two, three] = [open(), open(), open()], cur = one.read(id);
    const b = start(other, root);
    one.end(id, { by: 'Ana', why: 'it is over' });
    assert.doesNotMatch(stops(b, kind), /is on hold|Said before.*Ask/);
    assert.doesNotMatch(printed(ok(b.sutarta('list'))), /Said before/);
    const { id: _, ...meta } = cur.meta;
    const later = two.write(meta, RULE);
    assert.match(stops(b, kind), new RegExp(RULE), 'at once');
    three.remove(later.meta.id);
    assert.doesNotMatch(printed(ok(b.sutarta('list'))), new RegExp(RULE));
  });

  twoClis(`a ${kind} whose file holds a key is copied nowhere, still holds where it is, and the person is told once`, (host, other) => {
    const root = host.project(), a = start(host, root), id = save(a, kind), secret = 'gh' + 'p_' + crypto.randomBytes(18).toString('hex'), file = path.join(ownDir(a.data), `${id}.md`);
    rewrite(file, (t) => t.replace(RULE, `${RULE} with ${secret}`));
    const b = start(other, root), said = a.starts('startup');
    assert.ok(!kept(placeOf(root)).some((f) => f.text.includes(secret)), 'not in the place');
    for (const text of [b.first.notice, said.notice, printed(ok(b.sutarta('status')))]) {
      assert.ok(text.includes(`${id}.md`), text);
      assert.match(text, /holds a secret/);
      assert.ok(!text.includes(secret));
    }
    for (const s of [a, b]) assert.equal(s.starts('startup').notice, '', 'once');
    assert.match(stops(a, kind), new RegExp(RULE));
    assert.doesNotMatch(stops(b, kind), new RegExp(RULE));
    ends(a, id);
    b.starts('startup');
    assert.match(printed(ok(b.sutarta('status'))), /shared on this machine with/);
  });

  if (!ROOT) {
    twoClis(`a ${kind} whose file can't be read keeps them apart, and the file is named`, (host, other) => {
      const root = host.project(), a = start(host, root), id = save(a, kind), file = path.join(ownDir(a.data), `${id}.md`);
      fs.chmodSync(file, 0);
      const b = start(other, root);
      for (const text of [b.first.notice, printed(ok(b.sutarta('status')))]) {
        assert.ok(text.includes(`${id}.md`), text);
        assert.match(text, /can't be read/);
      }
      fs.chmodSync(file, 0o600);
      b.starts('startup');
      assert.match(stops(b, kind), new RegExp(RULE));
    });
  }

  twoClis(`two of one id that differ: the ${kind}s of both are kept`, (host, other) => {
    const root = host.project(), a = start(host, root), id = save(a, kind, 'Said in the first'), was = fromBefore(other, keyOf(a.data), (s) => save(s, kind, 'Said in the other'));
    fs.renameSync(was.file(), was.file(id));
    rewrite(was.file(id), (t) => t.replaceAll(was.id, id));
    const b = other.session(root, { data: was.data });
    for (const s of [a, b]) {
      const list = ok(s.sutarta('list')).stdout;
      assert.match(list, /Said in the first/);
      assert.match(list, /Said in the other/);
    }
  });

  twoClis(`a ${kind} ended in an older version holds again, and the person is told once`, (host, other) => {
    const root = host.project(), a = start(host, root), id = save(a, kind);
    start(other, root);
    a.starts('startup');
    rewrite(path.join(ownDir(a.data), `${id}.md`), (t) => t.replace(/^status: "?active"?$/m, `status: "ended"\nended_at: "${new Date(Date.now() + 1000).toISOString()}"`));
    const { notice } = a.starts('startup');
    assert.ok(notice.includes(RULE) && notice.includes(id), notice);
    assert.equal(a.starts('startup').notice, '');
    assert.match(stops(a, kind), new RegExp(RULE));
  });
}

twoClis("the agent doesn't change the data folder of the person's other agents, whatever project it is in", (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root), away = host.session(host.project(), { data: a.data });
  for (const s of [a, away]) {
    for (const f of ['settings.json', 'shared/0123456789ab/accepted']) {
      const file = path.join(b.data, f);
      s.says('go on');
      assert.notEqual(s.tries(write(file, '{}\n')).refused, '', file);
      for (const line of [`echo x > ${file}`, `cp x.json "${file}"`, `cd ${b.data} && touch settings.json`]) assert.notEqual(s.tries(shell(line)).refused, '', line);
    }
  }
  const list = path.join(placeOf(root), 'project.json');
  assert.notEqual(a.tries(write(list, '{"tools":[]}\n')).refused, '', 'nor the list that says which they are');
  assert.notEqual(a.tries(shell(`rm -rf "${path.dirname(list)}"`)).refused, '');
});

twoClis('a yes to a git space given in one counts in the other for the projects they share, and no other', (host, other) => {
  if (host.name === 'fake') return; // it can't save one
  const src = tmpdir(), bare = path.join(tmpdir(), 'rules.git'), config = tmpdir(), url = `file://${bare}`;
  put(src, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: Object.fromEntries(['app', 'web'].map((n) => [n, { match: [`example.invalid/acme/${n}`] }])) }));
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start'); git(src, 'clone', '-q', '--bare', src, bare);
  const repo = (n) => { const r = host.project(); git(r, 'remote', 'add', 'origin', `https://example.invalid/acme/${n}.git`); return r; };
  const app = repo('app'), web = repo('web');
  const a = start(host, app, { env: { CLAUDE_CONFIG_DIR: config, PATH: fakeClaude() + path.delimiter + process.env.PATH } }), b = start(other, app);
  ok(a.personRuns('shared', 'use', url));
  b.starts('startup');
  const yes = (s) => /the person said yes/.test(printed(ok(s.sutarta('shared', 'show'))));
  assert.ok(yes(b), printed(b.sutarta('shared', 'show')));
  const c = other.session(web, { data: b.data, env: { SUTARTA_SHARED: url } });
  assert.ok(!yes(c), printed(c.sutarta('shared', 'show')));
  save(c, 'hold', 'Only on this machine');
  assert.doesNotMatch(execFileSync('git', ['--git-dir', path.join(c.data, 'shared', fs.readdirSync(path.join(c.data, 'shared'))[0], 'repo', '.git'), 'log', '--all', '--format=%s']).toString(), /add hold/);
});
