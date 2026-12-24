// A shared space whose address can't be read as a plain one is refused, unless it is the person's already: in the
// setting they saved, or a place they said yes to before. The last release took such addresses, so each case here is
// set up by its own code: the clone, the yes and what a session start keeps are as it stored them.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN, tmpdir } from '../../helpers.mjs';
import { unpackBaseline } from '../../lib/differential.mjs';
import { ctxOf, denied, git, project } from './flow.mjs';

const before = unpackBaseline();
after(() => before.remove());

const ID = '20261201-aaaaaaaa';
const BLOCK = `---\nformat: 1\nid: "${ID}"\nkind: "block"\nstatus: "active"\nstate: "active"\nrun: ["npm run db:fresh"]\nrepo: "web"\naudience: "team"\nrecorded_by: "Ana"\nrecorded_at: "2026-12-01"\ndecided_by: ["Ana"]\ndecided_at: "2026-12-01"\nwhy: "it wipes the data"\n---\nNever run db:fresh\n`;
function fill(dir) {
  fs.mkdirSync(path.join(dir, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'repos.json'), JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
  fs.writeFileSync(path.join(dir, `memories/${ID}.md`), BLOCK);
}
const bare = (() => {
  const src = tmpdir(), to = path.join(tmpdir(), 'rules.git');
  fill(src);
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start'); git(src, 'clone', '-q', '--bare', src, to);
  return to;
})();

/** A project on one machine; git finds the space's repo behind each of these addresses. place: how it is written in the setting or the variable. */
function machine({ saved = '', variable = '', reach = [] }) {
  const root = project(), data = tmpdir(), cfg = tmpdir();
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  const setting = (value) => fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { shared_space: value } } } }));
  setting(saved);
  const env = { ...process.env, CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: root, CLAUDE_CONFIG_DIR: cfg, CLAUDE_ENV_FILE: path.join(tmpdir(), 'env'), ...(saved ? { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: saved } : {}), ...(variable ? { SUTARTA_SHARED: variable } : {}), GIT_CONFIG_COUNT: String(reach.length) };
  reach.forEach((x, i) => { env[`GIT_CONFIG_KEY_${i}`] = `url.file://${bare}.insteadOf`; env[`GIT_CONFIG_VALUE_${i}`] = x; });
  /** A session under one version of the plugin: its start, and whether the blocked command is stopped. */
  const session = (plugin) => {
    const sid = crypto.randomUUID(), base = { session_id: sid, cwd: root, transcript_path: path.join(cfg, 'projects/x', `${sid}.jsonl`) };
    const hook = (event, more) => {
      const r = spawnSync('sh', [path.join(plugin, 'adapters/claude-code/run.sh'), event], { input: JSON.stringify({ ...base, ...more }), encoding: 'utf8', env });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout ? JSON.parse(r.stdout) : null;
    };
    const first = hook('SessionStart', { source: 'startup' });
    hook('UserPromptSubmit', { prompt: 'Reset the data.', prompt_id: 'p1' });
    return {
      first: ctxOf(first) + (first?.systemMessage || ''),
      stops: () => denied(hook('PreToolUse', { prompt_id: 'p1', tool_name: 'Bash', tool_input: { command: 'npm run db:fresh' } })),
      run: (...args) => spawnSync(path.join(plugin, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...env, SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: sid, CLAUDECODE: '1' } }),
    };
  };
  const spaces = () => (fs.existsSync(path.join(data, 'shared')) ? fs.readdirSync(path.join(data, 'shared')) : []);
  return { data, setting, env, spaces, old: () => session(before.dir), now: () => session(PLUGIN), yes: () => { for (const id of spaces()) fs.writeFileSync(path.join(data, 'shared', id, 'accepted'), '2026-12-01T10:00:00.000Z\n'); } };
}

const ODD = ['jo@corp.com@git.acme.invalid:rules.git', 'git@git.acme.invalid:sub@team/rules.git', 'codecommit::region://rules'];
const PLAIN = ['https://bücher.example/acme/rules.git', 'git@bücher.example:acme/rules.git'];
const refused = (s) => { assert.ok(!s.stops()); const r = s.run('status'); assert.match(r.stdout + r.stderr, /can't be read as a plain address/); assert.doesNotMatch(s.first + r.stdout + r.stderr, /evil/); };

for (const url of [...ODD, ...PLAIN]) {
  test(`${url}, saved in the setting under the last release: its firm block still stops the command`, () => {
    const m = machine({ saved: url, reach: [url] });
    assert.ok(m.old().stops(), 'the last release stops it');
    const s = m.now();
    assert.ok(s.stops());
    assert.doesNotMatch(s.first, /can't be read|hasn't said yes/);
    assert.ok(m.now().stops(), 'and in the session after');
  });

  test(`${url}, from the environment with an earlier yes: its firm block still stops the command`, () => {
    const m = machine({ variable: url, reach: [url] });
    assert.ok(m.old().stops());
    m.yes();
    const s = m.now();
    assert.ok(s.stops());
    assert.doesNotMatch(s.first, /can't be read|hasn't said yes/);
  });
}

test('an odd address saved in the setting works from the first session; taken out of the setting, it is refused again', () => {
  for (const url of [ODD[0], 'git.acme.invalid:a@b:c/rules.git']) {
    const m = machine({ saved: url, reach: [url] });
    assert.ok(m.now().stops(), url);
    m.setting('');
    delete m.env.CLAUDE_PLUGIN_OPTION_SHARED_SPACE;
    m.env.SUTARTA_SHARED = url;
    refused(m.now());
  }
});

test('an odd address that only the environment names, without a yes, is refused also when the last release had copied the space', () => {
  for (const url of ['evil.invalid:a@b/rules.git', 'jo@corp.com@evil.invalid:rules.git']) {
    const m = machine({ variable: url, reach: [url] });
    assert.ok(m.old().stops());
    assert.equal(m.spaces().length, 1);
    refused(m.now());
  }
});

test("a yes to one place is none to an address that only looks like it to sutarta's id", () => {
  const good = 'git@git.acme.invalid:acme/rules.git', evil = 'evil.invalid:a@git.acme.invalid:acme/rules.git';
  const m = machine({ variable: good, reach: [good, evil] });
  assert.ok(m.old().stops());
  m.yes();
  assert.ok(m.now().stops());
  m.env.SUTARTA_SHARED = evil;
  refused(m.now());
  assert.equal(m.spaces().length, 1, 'the same id');
});

test('a folder with a joined emoji in its name is read; one with a hidden character only from the setting', () => {
  const folder = (name) => { const d = path.join(tmpdir(), name); fill(d); return d; };
  for (const where of ['saved', 'variable']) {
    const m = machine({ [where]: `"${folder('👩‍💻 rules')}"` });
    assert.ok(m.old().stops());
    assert.ok(m.now().stops(), where);
  }
  const hidden = folder('ru\u200bles');
  const mine = machine({ saved: hidden });
  assert.ok(mine.old().stops());
  assert.ok(mine.now().stops());
  refused(machine({ variable: hidden }).now());
});
