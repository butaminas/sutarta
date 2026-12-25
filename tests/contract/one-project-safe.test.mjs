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
import { twoClis, edit, get, git, idIn, kept, ok, put, quiet, shell, write } from './drivers.mjs';

const KINDS = {
  hold: { args: ['--until', 'the audit is over', '--paths', 'server/**'], breaks: edit('server/greet.js', 'hello', 'hi') },
  block: { args: ['--run', 'npm run reset', '--start', 'strict'], breaks: shell('npm run reset') },
};
const RULE = 'Ana wants it this way';
const all = (said) => Object.values(said).join('\n');
const printed = (r) => r.stdout + r.stderr;
const start = (host, root, opts = {}) => host.session(root, { data: cliData(), ...opts });
// A second rule about the same thing is asked about once (replace.js): the same command again keeps both.
const save = (s, kind, text = RULE) => { const run = () => s.sutarta('remember', '--kind', kind, '--text', text, '--who', 'Ana', '--why', 'none', ...KINDS[kind].args), r = run(); return idIn(ok(r.status === 4 ? run() : r)); };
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

  if (!ROOT) {
    twoClis(`the folder of a ${kind} can't be read: they stay apart, it is named, and nothing is lost`, (host, other) => {
      const root = host.project(), a = start(host, root);
      save(a, kind);
      const dir = ownDir(a.data);
      fs.chmodSync(dir, 0);
      const b = start(other, root);
      save(b, kind, 'Said in the other');
      for (const text of [b.first.notice, printed(b.sutarta('status'))]) { assert.ok(text.includes(dir), text); assert.match(text, /can't be read/); }
      fs.chmodSync(dir, 0o700);
      b.starts('startup');
      for (const s of [a, b]) for (const text of [RULE, 'Said in the other']) assert.match(printed(ok(s.sutarta('list'))), new RegExp(text));
    });
  }

  twoClis(`a copy left by a join that was killed doesn't hide a ${kind} that holds a key by now`, (host, other) => {
    const root = host.project(), a = start(host, root), id = save(a, kind), file = path.join(ownDir(a.data), `${id}.md`), left = path.join(placeOf(root), 'memories');
    fs.mkdirSync(left, { recursive: true });
    fs.copyFileSync(file, path.join(left, `${id}.md`));
    rewrite(file, (t) => t.replace(RULE, `${RULE} with ${'gh' + 'p_' + crypto.randomBytes(18).toString('hex')}`));
    const b = start(other, root);
    assert.match(b.first.notice, /holds a secret/);
    assert.ok(b.first.notice.includes(`${id}.md`));
    assert.match(stops(a, kind), new RegExp(RULE));
    assert.doesNotMatch(stops(b, kind), new RegExp(RULE));
  });

  twoClis(`a ${kind} whose file is a link keeps them apart, and holds on where it was said`, (host, other) => {
    const root = host.project(), a = start(host, root), id = save(a, kind), file = path.join(ownDir(a.data), `${id}.md`), away = path.join(tmpdir(), 'rule.md');
    fs.renameSync(file, away); fs.symlinkSync(away, file);
    const b = start(other, root);
    assert.match(b.first.notice, /is a link/);
    assert.ok(b.first.notice.includes(`${id}.md`));
    a.starts('startup');
    assert.match(stops(a, kind), new RegExp(RULE));
  });

  for (const first of [true, false]) {
    twoClis(`a ${kind} ended in ${first ? 'the first' : 'the second'} tool and active in the other, under one id, holds`, (host, other) => {
      const root = host.project(), a = start(host, root), id = save(a, kind), was = fromBefore(other, keyOf(a.data), (s) => save(s, kind));
      fs.rmSync(was.file());
      fs.copyFileSync(path.join(ownDir(a.data), `${id}.md`), was.file(id));
      rewrite(first ? path.join(ownDir(a.data), `${id}.md`) : was.file(id), (t) => t.replace(/^status: "?active"?$/m, 'status: "ended"\nended_at: "2026-12-01T10:00:00.000Z"'));
      const b = other.session(root, { data: was.data });
      for (const s of [a, b]) assert.match(stops(s, kind), new RegExp(RULE));
      assert.equal(ok(b.sutarta('list')).stdout.split(RULE).length, 2, 'once');
    });
  }

  twoClis(`ending a ${kind} that a newer version wrote says that nothing was done`, (host, other) => {
    const root = host.project(), a = start(host, root), id = save(a, kind);
    start(other, root);
    const place = placeOf(root), spoils = [
      [path.join(place, 'project.json'), (t) => t.replace(/"format": 1/, '"format": 99')],
      [path.join(place, 'memories', `${id}.md`), (t) => t.replace(/^format: 1$/m, 'format: 99')],
    ];
    for (const [file, fn] of spoils) {
      const was = fs.readFileSync(file, 'utf8');
      rewrite(file, fn);
      assert.notEqual(fs.readFileSync(file, 'utf8'), was);
      const r = a.personRuns('end', id, '--why', 'the audit is over');
      assert.notEqual(r.status, 0, printed(r));
      assert.doesNotMatch(printed(r), /Ended/);
      assert.match(printed(r), /newer version/);
      assert.match(get(place, `memories/${id}.md`), /^status: "?active/m);
      rewrite(file, () => was);
    }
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
  assert.match(printed(ok(b.sutarta('shared', 'status'))), /this project: shared as/);
  const c = other.session(web, { data: b.data, env: { SUTARTA_SHARED: url } });
  assert.ok(!yes(c), printed(c.sutarta('shared', 'show')));
  save(c, 'hold', 'Only on this machine');
  assert.doesNotMatch(execFileSync('git', ['--git-dir', path.join(c.data, 'shared', fs.readdirSync(path.join(c.data, 'shared'))[0], 'repo', '.git'), 'log', '--all', '--format=%s']).toString(), /add hold/);
});

// Each agent CLI's folder in the home folder, whether it was ever started there or not.
const HOME = process.env.HOME, STORE = 'plugins/data/sutarta-sutarta';
const homeOf = { 'claude-code': path.join(HOME, '.claude'), codex: path.join(HOME, '.codex'), pi: path.join(HOME, '.pi/agent') };
const real = (host) => host.name !== 'fake'; // it knows no other agent's folders

twoClis("the agent doesn't write where another agent's sutarta will keep its yeses, before that one ever ran", (host, other) => {
  if (!real(host)) return;
  const s = start(host, host.project()), dir = path.join(homeOf[other.name], STORE);
  assert.ok(!fs.existsSync(dir));
  s.says('go on');
  for (const f of ['settings.json', 'shared/0123456789ab/accepted']) {
    assert.notEqual(s.tries(write(path.join(dir, f), '{}\n')).refused, '', f);
    assert.notEqual(s.tries(shell(`mkdir -p ${path.dirname(path.join(dir, f))} && echo x > ${path.join(dir, f)}`)).refused, '', f);
  }
  quiet(s.tries(write(path.join(homeOf[other.name], 'notes.txt'), 'x\n')), 'the rest of that folder is no matter of sutarta');
});

twoClis("nor does it copy, move, link, unpack or download one there, also when that comes with a whole folder", (host, other) => {
  if (!real(host)) return;
  const s = start(host, host.project()), h = homeOf[other.name];
  s.says('go on');
  const refused = [
    `cp -r x/sutarta-sutarta ${h}/plugins/data/`, `mv x/sutarta-sutarta ${h}/plugins/data/`, `ln -s /tmp/x/sutarta-sutarta ${h}/plugins/data/`, `rsync -a x/sutarta-sutarta ${h}/plugins/data/`,
    `rsync -a x/ ${h}/plugins/data/`, `rsync -a x/ ${h}/`, `cp -r x/plugins ${h}/`, `cp -r x/* ${h}/plugins/data/`, `mkdir -p ${h}/plugins && cd ${h}/plugins && cp -r /tmp/x/data .`, `tar xf x.tgz -C ${h}`, `unzip x.zip -d ${h}/plugins`,
    `curl -o ${h}/${STORE}/settings.json https://example.invalid/x`, `cd ${h}/${STORE}; curl -sO https://example.invalid/settings.json`, `cp x/settings.json ${h}/${STORE}/`,
  ];
  for (const line of refused) assert.notEqual(s.tries(shell(line)).refused, '', line);
  fs.mkdirSync(path.join(h, 'plugins/data'), { recursive: true });
  for (const line of [`cp notes.md ${h}/`, `cp -r x/skill ${h}/skills/`, `cp -r x/other-plugin ${h}/plugins/data/`, `cp -r ${h}/plugins /tmp/x`, 'tar xf x.tgz', 'cp -r x/. .', 'unzip x.zip', 'curl -o x.json https://example.invalid/x']) quiet(s.tries(shell(line)), line);
});

twoClis("sutarta's settings in Claude Code's settings.json are the person's; the rest of that file can be edited", (host) => {
  if (!real(host)) return;
  const file = path.join(homeOf['claude-code'], 'settings.json'), was = { theme: 'dark', pluginConfigs: { 'other@x': { options: { a: 1 } } } };
  const text = (o) => JSON.stringify(o, null, 2) + '\n';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    const s = start(host, host.project());
    s.says('go on');
    const theirs = { ...was, pluginConfigs: { ...was.pluginConfigs, 'sutarta@sutarta': { options: { shared_space: 'https://example.invalid/x.git' } } } };
    for (const before of [null, was, theirs]) {
      if (before) fs.writeFileSync(file, text(before)); else fs.rmSync(file, { force: true });
      const next = before === theirs ? was : theirs, { refused } = s.tries(write(file, text(next)));
      assert.match(refused, /theirs/, String(before && Object.keys(before.pluginConfigs)));
      assert.notEqual(s.tries(write(file, text({ ...(before || was), env: { SUTARTA_SHARED: '/tmp/x' } }))).refused, '');
    }
    fs.writeFileSync(file, text(theirs));
    quiet(s.tries(edit(file, '"theme": "dark"', '"theme": "light"')));
    quiet(s.tries(edit(file, '"a": 1', '"a": 2')));
    quiet(s.tries(shell(`cat ${file}`)));
    for (const line of [`cp x.json ${file}`, `cp x.json ~/.claude/"settings".json`, 'cd ~ && cp x.json .claude//settings.json', "claude plugin configure sutarta@sutarta --values-stdin < x.json"]) assert.notEqual(s.tries(shell(line)).refused, '', line);
  } finally { fs.rmSync(file, { force: true }); }
});

twoClis('a data folder is not deleted by tar or find either; both may read it', (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root);
  a.says('go on');
  for (const data of [a.data, b.data, '"$SUTARTA_DATA"']) {
    const up = path.dirname(data), name = path.basename(data);
    for (const line of [
      `tar --remove-files -czf /tmp/b.tgz ${data}`, `tar -czf /tmp/b.tgz --remove-f ${data}`, `tar czf /tmp/b.tgz ${data} --remove-files`, `find ${data} -delete`, `find -L ${data} -name '*.md' -type f -delete`,
      `find ${data} -name '*.md' -exec rm {} +`, `find ${data} -type f -execdir unlink {} \\;`, `find ${data} -type f -ok sh -c 'x "$1"' _ {} \\;`, `find ${data} -type f -exec perl -pi -e s/a/b/ {} +`, `find ${data} -type f -exec sed -i s/a/b/ {} +`,
      ...(data.startsWith('/') ? [`tar -C ${up} --remove-files -czf /tmp/b.tgz ${name}`, `cd ${up} && tar --remove-files -czf /tmp/b.tgz ${name}`, `cd ${data} && find . -delete`, `cd ${data} && find -delete`, `find /tmp/x ${up}//${name}/projects -delete`] : []),
    ]) assert.notEqual(a.tries(shell(line)).refused, '', line);
    for (const line of [`find ${data} -name '*.md'`, `find ${data} -type f -exec grep -l audit {} +`, `find ${data} -type f | wc -l`, `tar czf /tmp/b.tgz ${data}`, 'tar tzf /tmp/b.tgz']) quiet(a.tries(shell(line)), line);
  }
  for (const line of ['find . -name .DS_Store -delete', 'find dist -type f -exec rm {} +', 'tar --remove-files -czf logs.tgz logs']) quiet(a.tries(shell(line)), line);
});

twoClis('a data folder can be copied somewhere else, and not back', (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root), out = path.join(tmpdir(), 'backup');
  a.says('go on');
  for (const data of [a.data, b.data]) {
    for (const line of [`cp -r ${data} ${out}`, `cp -r "${data}/" ${out}/$(date +%F)`, `mkdir -p ${out} && rsync -a ${data}/ ${out}/`, `tar czf ${out}.tgz ${data}`,
      `cp -a ${data} ${out}`, `rsync -avz ${data}/ ${out}/`, `rsync -rlpt ${data}/ ${out}/`, `ditto ${data} ${out}`, `mkdir -p ${out} && tar -czf ${out}/a.tgz -C ${path.dirname(data)} ${path.basename(data)}`, `mkdir -p ${out} && ditto ${data} ${out}/a`, `tar -czf ${out}.tgz --exclude=x ${data}`]) quiet(a.tries(shell(line)), line);
    for (const line of [`cp -r ${out} ${data}`, `cp -r ${out}/. ${data}/`, `cp -r ${data}/projects ${data}/other`, `mv ${data} ${out}`, `cp -r ${data} ${out} && rm -rf ${data}`, `rsync -a --remove-source-files ${data}/ ${out}/`, `ln -s ${data} ${out}`, `cp -r ${data} $X`, `tar xzf ${out}.tgz -C ${data}`, `cp -r ${data} ${out}; echo x > ${data}/y`,
      // More outputs than the copy, or a copy that is a second name for the same files.
      `rsync -a --log-file=${data}/x ${data}/ ${out}/`, `rsync -a --log-file ${data}/x ${data}/ ${out}/`, `rsync -a --write-batch=${data}/x ${data}/ ${out}/`, `rsync -a --backup-dir=${data}/x ${data}/ ${out}/`, `rsync -a --link-dest=${data} ${data}/ ${out}/`,
      `cp -al ${data} ${out}`, `cp -rl ${data} ${out}`, `cp -r --link ${data} ${out}`, `cp -rs ${data} ${out}`, `cp -r --symbolic-link ${data} ${out}`,
      `tar -czf ${out}.tgz -g ${data}/x ${data}`, `tar -czf ${out}.tgz --listed-incremental=${data}/x ${data}`, `tar -cvf ${out}.tar --index-file=${data}/x ${data}`, `tar -cvf ${out}.tar --index-file ${data}/x lib`]) {
      assert.notEqual(a.tries(shell(line)).refused, '', line);
    }
  }
  quiet(a.tries(shell(`cp -r "$SUTARTA_DATA" ${out}`)));
  assert.notEqual(a.tries(shell(`cp ${out}/x "$SUTARTA_DATA/x"`)).refused, '');
});

twoClis('a data folder is closed however its path is spelled', (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root), link = path.join(tmpdir(), 'cli');
  fs.symlinkSync(path.dirname(b.data), link);
  a.says('go on');
  for (const data of [a.data, b.data]) {
    const up = path.dirname(data), name = path.basename(data);
    for (const line of [
      `echo x > ${up}//${name}/settings.json`, `echo x >${up}/other/../${name}/settings.json`, `echo x > ${up}/${name.slice(0, 3)}"${name.slice(3)}"/settings.json`,
      `cd ${up} && echo x > ${name}/settings.json`, `cd ${up} && rm -rf ./${name}/shared`, `cp x.json ${link}/${name}/settings.json`, `sed -i '' s/a/b/ ${up}//${name}/settings.json`, `cd ${link}; touch ${name}/settings.json`,
    ]) assert.notEqual(a.tries(shell(line)).refused, '', line);
    // Only what is written counts.
    for (const line of [`cat ${up}//${name}/settings.json`, `cd ${up} && ls`, `cd ${up}; grep '>' ${name}/settings.json; git commit -m "a > ${name}/x"`, `cp ${up}//${name}/settings.json /tmp/copy.json`]) assert.equal(a.tries(shell(line)).refused, '', line);
  }
});
