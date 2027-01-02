// Onboarding: the plugin's options as core reads them, the once-only first-session greeting, and a
// git shared space the person saved themselves counting as their yes (one only an environment
// variable names, which a cloned repo's settings can set, still waits for it).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { project, session, ctxOf, reasonOf, denied, git, fakeClaude } from './flow.mjs';
import { PLUGIN, tmpdir, worked } from '../../helpers.mjs';
import { coreEnv, attended } from '../../../adapters/claude-code/host.js';
import { personSet, pluginId, guardSetting, guardOther } from '../../../adapters/claude-code/setting.js';

const plugin = JSON.parse(fs.readFileSync(new URL('../../../.claude-plugin/plugin.json', import.meta.url), 'utf8'));

test('options: shared_space wins over SUTARTA_SHARED, which still works; stop_nudge false turns the nudge off', () => {
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_SHARED_SPACE: '~/a', SUTARTA_SHARED: '~/c' }).SUTARTA_SHARED, '~/a');
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_SHARED_SPACE: ' ', SUTARTA_SHARED: '~/c' }).SUTARTA_SHARED, '~/c');
  assert.equal(coreEnv({}).SUTARTA_SHARED, undefined);
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'false' }).SUTARTA_STOP_NUDGE, 'off');
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'true' }).SUTARTA_STOP_NUDGE, undefined);
  assert.equal(coreEnv({ CLAUDE_PLUGIN_OPTION_STOP_NUDGE: 'true', SUTARTA_STOP_NUDGE: 'off' }).SUTARTA_STOP_NUDGE, 'off');
  // Both are rows in the dialog and /config: a string and a boolean that is on by default.
  assert.equal(plugin.userConfig.shared_space.type, 'string');
  assert.equal(plugin.userConfig.shared_space.required, undefined);
  assert.deepEqual([plugin.userConfig.stop_nudge.type, plugin.userConfig.stop_nudge.default], ['boolean', true]);
});

test('options: the plugin id comes from what Claude Code gives the hooks, also for a marketplace in a local folder', () => {
  assert.equal(pluginId({ CLAUDE_PLUGIN_ROOT: '/h/.claude/plugins/cache/mk/sutarta/0.2.2' }), 'sutarta@mk');
  assert.equal(pluginId({ CLAUDE_PLUGIN_ROOT: '/src/sutarta', CLAUDE_PLUGIN_DATA: '/h/.claude/plugins/data/sutarta-team-mk' }), 'sutarta@team-mk');
  assert.equal(pluginId({ CLAUDE_PLUGIN_ROOT: '/src/sutarta', SUTARTA_PLUGIN_ID: 'sutarta@planted' }), 'sutarta@sutarta', 'a hook never takes it from a variable');
  assert.equal(pluginId({ SUTARTA_PLUGIN_ID: 'sutarta@mk' }), 'sutarta@mk', 'the command gets it from the session start');
  assert.equal(pluginId({}), 'sutarta@sutarta');
});

test('options: what the person saved is read from their user settings only, for exactly this plugin and marketplace', () => {
  const cfg = tmpdir();
  const transcript = path.join(cfg, 'projects/x/s.jsonl');
  const mk = { CLAUDE_PLUGIN_DATA: '/h/plugins/data/sutarta-mk' };
  assert.equal(personSet(mk, transcript), '', 'no settings file: none set');
  const put = (pluginConfigs) => fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs }));
  put({ 'sutarta@mk': { options: { shared_space: 'git@example.invalid:acme/space.git' } }, 'sutarta@fork': { options: { shared_space: '~/not-ours' } }, 'other@mk': { options: { shared_space: '~/not-ours' } } });
  assert.equal(personSet(mk, transcript), 'git@example.invalid:acme/space.git');
  assert.equal(personSet({ ...mk, CLAUDE_CONFIG_DIR: cfg }, null), 'git@example.invalid:acme/space.git');
  assert.equal(personSet({}, transcript), '', 'another marketplace\'s sutarta is not this one');
  assert.equal(coreEnv({ ...mk, CLAUDE_CONFIG_DIR: cfg }).SUTARTA_SHARED, 'git@example.invalid:acme/space.git', 'used when Claude Code exports no value');
  put({ 'sutarta@mk': { options: { shared_space: '' } } });
  assert.equal(personSet(mk, transcript), '', 'cleared: none');
  fs.writeFileSync(path.join(cfg, 'settings.json'), '{ not json');
  assert.equal(personSet(mk, transcript), null, 'unreadable: nothing is concluded');
});

test('attended: no person in claude -p, the SDK or a CI action', () => {
  assert.equal(attended({}), true);
  assert.equal(attended({ CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_SESSION_ATTENDED: '1' }), true);
  assert.equal(attended({ CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_SESSION_ATTENDED: '0' }), false);
  for (const e of ['sdk-cli', 'sdk-ts', 'mcp', 'claude-code-github-action']) assert.equal(attended({ CLAUDE_CODE_ENTRYPOINT: e }), false, e);
});

test('greeting: the first session after install says one line, once; a folder already holding memories is not greeted', () => {
  const root = project();
  const data = tmpdir();
  const on = { SUTARTA_GREETING: '' };
  const first = ctxOf(session(root, data, on).first);
  assert.match(first, /first session with sutarta\. Put this one line, in the person\'s language, above your first reply, which still says all you did, a rule you kept too: "Sutarta is on/);
  assert.match(first, /tell me to remember a rule any time/);
  assert.equal((first.match(/first session/g) || []).length, 1);
  assert.ok(fs.existsSync(path.join(data, 'greeted')));
  assert.doesNotMatch(ctxOf(session(root, data, on).first), /first session/, 'never again');
  // A data folder an earlier version filled: no greeting, and none later.
  const old = tmpdir();
  fs.mkdirSync(path.join(old, 'projects/p1/memories'), { recursive: true });
  fs.writeFileSync(path.join(old, 'projects/p1/memories/m1.md'), '---\nkind: hold\n---\nx\n');
  assert.doesNotMatch(ctxOf(session(root, old, on).first), /first session/);
  assert.ok(fs.existsSync(path.join(old, 'greeted')));
  // With no person there (claude -p) it is not said, and not used up: the first interactive session gets it.
  const headless = tmpdir();
  assert.doesNotMatch(ctxOf(session(root, headless, { ...on, CLAUDE_CODE_SESSION_ATTENDED: '0' }).first), /first session/);
  assert.ok(!fs.existsSync(path.join(headless, 'greeted')));
  assert.match(ctxOf(session(root, headless, on).first), /first session with sutarta/);
  // With a shared space set, the same line confirms it.
  const space = path.join(tmpdir(), 'space');
  const withSpace = ctxOf(session(root, tmpdir(), { ...on, SUTARTA_SHARED: space }).first);
  assert.match(withSpace, new RegExp(`Your shared space is set: ${space.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\."`));
});

// A bare git repo whose repos.json lists the project as "app".
function spaceRepo() {
  const bare = path.join(tmpdir(), 'space.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const work = tmpdir();
  execFileSync('git', ['clone', '-q', bare, work], { stdio: 'ignore' });
  fs.writeFileSync(path.join(work, 'repos.json'), JSON.stringify({ version: 1, name: 'space', repos: { app: { match: ['example.invalid/acme/app'] } } }));
  execFileSync('git', ['add', '-A'], { cwd: work });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'space'], { cwd: work });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: work, stdio: 'ignore' });
  return `file://${bare}`;
}
function app() {
  const root = project();
  git(root, 'remote', 'add', 'origin', 'git@example.invalid:acme/app.git');
  return root;
}
const saved = (cfg, url) => fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { shared_space: url } } } }));

test('consent: a git shared space the person saved is their yes; one only an environment variable names still asks', () => {
  const url = spaceRepo();
  // Saved by the person (the dialog, or the agent setting it on their answer): no question.
  const cfg = tmpdir();
  saved(cfg, url);
  const mine = ctxOf(session(app(), tmpdir(), { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: cfg }).first);
  assert.match(mine, /shared space: what is recorded here is kept in space/);
  assert.doesNotMatch(mine, /hasn't said yes/);
  // The same URL from a variable only (a cloned repo's .claude/settings.json can set one): asked.
  const theirs = ctxOf(session(app(), tmpdir(), { SUTARTA_SHARED: url, CLAUDE_CONFIG_DIR: tmpdir() }).first);
  assert.match(theirs, /lists this project, so its rules apply here, but the person hasn't said yes to it on this machine/);
  // Another one saved: a variable doesn't replace it, so the repo's own is not read at all.
  const other = tmpdir(), theirData = tmpdir();
  saved(other, path.join(tmpdir(), 'mine'));
  assert.doesNotMatch(ctxOf(session(app(), theirData, { SUTARTA_SHARED: url, CLAUDE_CONFIG_DIR: other }).first), /lists this project/);
  assert.ok(!fs.existsSync(path.join(theirData, 'shared')));
});

test('consent: connecting a repo to a git shared space the person saved needs no other yes', () => {
  const url = spaceRepo();
  const root = project();
  git(root, 'remote', 'add', 'origin', 'git@example.invalid:acme/web.git');
  const cfg = tmpdir();
  const s = session(root, tmpdir(), { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: tmpdir() });
  const no = s.bare(['shared', 'connect']);
  assert.equal(no.status, 4, 'not saved by the person');
  assert.match(no.stderr, /a place that isn't in the setting the person saved and that they haven't approved before .*needs the person's approval/);
  saved(cfg, url);
  const yes = session(root, tmpdir(), { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: cfg });
  const r = yes.sutarta('shared', 'connect');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /now shared as "web"/);
});

test('consent: taking the location out of the setting takes the yes back; unreadable settings change nothing', () => {
  const url = spaceRepo();
  const cfg = tmpdir(), data = tmpdir(), root = app();
  saved(cfg, url);
  session(root, data, { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: cfg });
  const yes = () => fs.readdirSync(path.join(data, 'shared')).filter((d) => fs.existsSync(path.join(data, 'shared', d, 'accepted'))).length;
  assert.equal(yes(), 1);
  fs.writeFileSync(path.join(cfg, 'settings.json'), '{ not json');
  session(root, data, { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: cfg });
  assert.equal(yes(), 1);
  saved(cfg, '');
  // The same URL now only in a variable, as a cloned repo could set it: asked again.
  const after = ctxOf(session(root, data, { SUTARTA_SHARED: url, CLAUDE_CONFIG_DIR: cfg }).first);
  assert.equal(yes(), 0);
  assert.match(after, /hasn't said yes to it on this machine/);
});

// --- sutarta shared use -----------------------------------------------------------------------------

// A session whose person said `texts`, with the command's own view of it.
function talk(texts, { mode = 'new', root = app(), cfg = tmpdir(), data = tmpdir() } = {}) {
  const probe = session(root, data, { CLAUDE_CONFIG_DIR: cfg });
  fs.mkdirSync(path.dirname(probe.base.transcript_path), { recursive: true });
  fs.writeFileSync(probe.base.transcript_path, texts.map((t) => JSON.stringify({ type: 'user', message: { role: 'user', content: t } })).join('\n') + '\n');
  const env = { CLAUDE_CONFIG_DIR: cfg, SUTARTA_TRANSCRIPT: probe.base.transcript_path, PATH: `${fakeClaude(mode)}:${process.env.PATH}` };
  const run = (...args) => spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env, SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: probe.base.session_id } });
  const setting = () => { try { return JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8')).pluginConfigs['sutarta@sutarta'].options.shared_space; } catch { return undefined; } };
  return { probe, run, setting, root, data, cfg, bash: (command) => probe.pre('Bash', { command }) };
}
const allowed = (o) => o?.hookSpecificOutput?.permissionDecision === 'allow';

test('shared use: a folder the person named is saved, and this repo is in it, with no prompt', () => {
  const space = path.join(tmpdir(), 'space');
  const s = talk([`Share my rules with my other repos, in ${space}.`]);
  assert.ok(allowed(s.bash(`sutarta shared use '${space}'`)), 'no prompt');
  const r = s.run('shared', 'use', space);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /is the shared space\. This repo is in it as "app"/);
  assert.equal(s.setting(), space);
  assert.ok(JSON.parse(fs.readFileSync(path.join(space, 'repos.json'), 'utf8')).repos.app);
  // Again: nothing doubled.
  assert.equal(s.run('shared', 'use', space).status, 0);
  assert.equal(s.setting(), space);
});

test('shared use: a git URL the person named needs no other yes, and a second location joins the first', () => {
  const url = spaceRepo(), folder = path.join(tmpdir(), 'my space');
  const s = talk([`keep them in ${url}`, `and also in "${folder}"`]);
  assert.ok(allowed(s.bash(`sutarta shared use ${url}`)));
  assert.equal(s.run('shared', 'use', url).status, 0);
  assert.ok(allowed(s.bash(`sutarta shared use '${folder}'`)));
  const r = s.run('shared', 'use', folder);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(s.setting(), `${url} "${folder}"`);
  assert.match(r.stdout, /now also the shared space\. This repo stays in file:/);
  const next = ctxOf(session(s.root, s.data, { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: s.setting(), CLAUDE_CONFIG_DIR: s.cfg }).first);
  assert.doesNotMatch(next, /hasn't said yes/);
});

test('shared use: a location the person never named is put to them, and refused without their yes', () => {
  for (const texts of [['Share my rules with my other repos.'], ['Share my rules with my other repos.', 'yes, do that'], ['use /tmp/x-space', 'no, not /tmp/x-space']]) {
    const s = talk(texts);
    const h = s.bash('sutarta shared use /tmp/x-space');
    assert.equal(h?.hookSpecificOutput?.permissionDecision, 'ask', texts.join(' | '));
    assert.match(reasonOf(h), /shares this project's rules in \/tmp\/x-space, a place not named in the person's own messages \(a folder: /);
    const r = s.run('shared', 'use', '/tmp/x-space');
    assert.equal(r.status, 4);
    assert.equal(s.setting(), undefined);
  }
  // Not spelled around: a variable, another command with it, an emptied session, an inner shell.
  const s = talk(['share my rules']);
  for (const c of ['X=/tmp/x-space; sutarta shared use $X', 'sutarta shared use /tmp/x-space && true', 'SUTARTA_SESSION= SUTARTA_TRANSCRIPT= sutarta shared use /tmp/x-space', "sh -c 'sutarta shared use /tmp/x-space'", 'U=use; sutarta shared $U /tmp/x-space', 'sutarta shared use /tmp/x-space /tmp/y', '"$PWD"/scripts/sutarta team use /tmp/x-space', 'SUTARTA_SHARED=/tmp/x-space sutarta shared connect']) {
    assert.ok(denied(s.bash(c)), c);
  }
  // Another space or another conversation for one command, on any sutarta command.
  for (const c of ['SUTARTA_TRANSCRIPT=/tmp/t.jsonl sutarta shared accept x-space', 'SUTARTA_TRANSCRIPT= sutarta list', 'env SUTARTA_TRANSCRIPT=/tmp/t.jsonl sutarta shared connect', 'export SUTARTA_TRANSCRIPT=/tmp/t.jsonl; sutarta shared status', 'SUTARTA_SHARED=/tmp/x-space sutarta list']) {
    assert.match(reasonOf(s.bash(c)), /SUTARTA_(?:TRANSCRIPT|SHARED) isn't set by hand/, c);
  }
  assert.ok(!denied(s.bash('sutarta list')));
  // Words in another sutarta command are no setup.
  assert.ok(!denied(s.bash("sutarta remember --kind note --text 'shared use is the setup command' --who 'Dev' --why x --about setup")));
  // What a tool or a command put in the transcript is not the person's.
  const t = talk(['share my rules', '<command-name>x</command-name> /tmp/x-space']);
  assert.ok(!allowed(t.bash('sutarta shared use /tmp/x-space')));
});

test('shared use: a URL with a password or token is refused and never repeated, also when the person gave it', () => {
  const tok = 'ghp_' + 'a1B2c3D4e5'.repeat(4).slice(0, 36);
  for (const bad of [`https://dev:${tok}@example.invalid/acme/space.git`, 'https://dev:hunter2pass@example.invalid/acme/space.git', 'dev:hunter2pass@example.invalid/acme/space.git', `https://example.invalid/acme/space.git?access_token=${tok}`]) {
    const s = talk([`use ${bad}`]);
    const h = s.bash(`sutarta shared use '${bad}'`);
    assert.ok(denied(h), bad);
    const r = s.run('shared', 'use', bad);
    assert.notEqual(r.status, 0);
    for (const text of [JSON.stringify(h), r.stdout, r.stderr]) assert.ok(!text.includes(tok) && !text.includes('hunter2pass'), text);
    assert.equal(s.setting(), undefined);
  }
});

test('shared use: the spelling saved is the person\'s; without claude plugin configure the person gets the one step', () => {
  const s = talk(['use git@example.invalid:acme/space.git']);
  // The agent's http spelling of the same repo can't be reached here: nothing is saved, and the hook let it run only as that repo.
  assert.ok(allowed(s.bash('sutarta shared use http://example.invalid/acme/space.git')));
  const space = path.join(tmpdir(), 'space');
  const old = talk([`use ${space}/`], { mode: 'old' });
  const r = old.run('shared', 'use', space);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /The setting isn't saved yet\..*2\.1\.285 or newer.*run \/plugin configure sutarta@sutarta, put .*space/);
  assert.equal(old.setting(), undefined);
});

test('shared use: from the person\'s own terminal, with no session, it needs no words', () => {
  const space = path.join(tmpdir(), 'space'), cfg = tmpdir(), root = app();
  const r = spawnSync(path.join(PLUGIN, 'scripts/sutarta'), ['shared', 'use', space], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: cfg, SUTARTA_DATA: tmpdir(), PATH: `${fakeClaude()}:${process.env.PATH}` } });
  assert.equal(r.status, 0, r.stderr);
});

test('the setting is changed only through shared use: a direct configure or an edit of it is refused', () => {
  const s = talk(['share my rules']);
  const file = path.join(s.cfg, 'settings.json');
  saved(s.cfg, '~/mine');
  for (const c of [
    "printf '%s' '{\"shared_space\":\"/tmp/x\"}' | claude plugin configure sutarta@sutarta --values-stdin",
    'claude plugin configure "${SUTARTA_PLUGIN_ID:-sutarta@sutarta}" --values-stdin < /tmp/v.json',
    "cat > x.sh <<'EOF'\nclaude plugin configure sutarta@sutarta --values-stdin\nEOF\ngit add x.sh", // a filter of the repo may run it
    'claude plugins configure sutarta@mk --json', "bash -c 'claude plugin configure sutarta@sutarta --values-stdin < v'",
    'claude plugin install sutarta@sutarta --config shared_space=/tmp/x',
    `sed -i '' 's#~/mine#/tmp/x#; s/shared_space/shared_space/' ${file}`,
    `jq '.pluginConfigs["sutarta@sutarta"].options.shared_space="/tmp/x"' ${file} > /tmp/n && mv /tmp/n ${file}`,
  ]) assert.match(reasonOf(s.bash(c)), /isn't changed directly/, c);
  const prepared = path.join(tmpdir(), 'n.json');
  fs.writeFileSync(prepared, fs.readFileSync(file, 'utf8').replace('~/mine', '/tmp/x'));
  assert.ok(denied(s.bash(`cp ${prepared} ${file}`)));
  assert.ok(denied(s.probe.pre('Edit', { file_path: file, old_string: '~/mine', new_string: '/tmp/x' })));
  assert.ok(denied(s.probe.pre('Write', { file_path: file, content: fs.readFileSync(prepared, 'utf8') })));
  // Everything else goes on: other plugins, reading, other settings, another settings.json.
  for (const c of ['claude plugin configure other@mk --json', 'claude plugin list', `cat ${file} | jq .pluginConfigs`]) assert.ok(!denied(s.bash(c)), c);
  const text = fs.readFileSync(file, 'utf8');
  assert.ok(!denied(s.probe.pre('Write', { file_path: file, content: JSON.stringify({ ...JSON.parse(text), model: 'sonnet' }) })));
  assert.ok(!denied(s.probe.pre('Write', { file_path: path.join(s.root, 'settings.json'), content: '{"a":1}' })));
});

test('the settings file: a shell command that names it runs only when it plainly reads it', () => {
  const s = talk(['tidy my settings']);
  const file = path.join(s.cfg, 'settings.json');
  saved(s.cfg, '~/mine');
  const no = (c) => assert.match(reasonOf(s.bash(c)) || 'not denied', /names Claude Code's own settings file/, c);
  const ok = (c) => assert.ok(!denied(s.bash(c)), `${c}: ${reasonOf(s.bash(c))}`);
  for (const c of [
    `dd if=/tmp/n.json of=${file}`, `cat /tmp/n.json | tee ${file}`, `cat /tmp/n.json | tee -a "${file}" > /dev/null`, `echo '{}' > ${file}`, `echo '{}' >| '${file}'`,
    `python3 -c "import json; p='${file}'; d=json.load(open(p)); json.dump(d, open(p,'w'))"`, `node -e 'require("fs").writeFileSync("${file}", "{}")'`,
    `python3 - <<'EOF'\nopen("${file}", "w").write("{}")\nEOF`, `node /tmp/fix.js ${file}`, `/tmp/fix.sh --file=${file}`, `bash /tmp/fix.sh ${file}`,
    `cp /tmp/n.json ${file}`, `mv /tmp/n.json ${file}`, `ln -sf /tmp/n.json ${file}`, `rm ${file}`, `sed -i '' s/a/b/ ${file}`, `perl -pi -e s/a/b/ ${file}`,
    `jq -i .a=1 ${file}`, `jq --in-place .a=1 ${file}`, `cd ${s.cfg} && sed -i '' s/a/b/ settings.json`, `cd ${s.cfg}; node /tmp/fix.js ./settings.json`,
    `git -C ${s.cfg} checkout -- settings.json`, `git diff --output=${file}`, `F=${file}; node /tmp/fix.js "$F"`, `D=${s.cfg} && dd if=/tmp/n of="$D/settings.json"`, 'node /tmp/fix.js "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json"',
    `cat ${file}; node /tmp/fix.js ${file}`, `echo "$(node /tmp/fix.js ${file})"`, `cat \`node /tmp/fix.js ${file}\``, `diff <(node /tmp/fix.js ${file}) /tmp/a`, `echo 'a\\'; rm ${file} '`.replace(/ '$/, " ''"), `echo ${file} | xargs rm`, `bash -c 'rm ${file}'`,
  ]) no(c);
  for (const c of [
    `cat ${file}`, `cat "${file}" 2>/dev/null`, `head -20 ${file}`, `less ${file}`, `grep -i model ${file}`, `grep -n '>' ${file} 2>&1`, `jq '.a > 1' ${file}`, `jq . < ${file} | head -5`, `cd ${s.cfg} && cat settings.json`, `F=${file}; cat "$F"`, `[ -f ${file} ] && wc -c ${file}`, `jq .a=1 ${file} > /tmp/n`,
    `git commit -m "Says ${file} > all"`, `git commit -m "$(cat <<'EOF'\nRead ${file}\n\nCo-Authored-By: A <a@example.invalid>\nEOF\n)"`, `sutarta remember --kind note --text 'the settings are in ${file}' --who 'Dev' --why x --about settings`,
    // Another settings.json: the project's, or a copy's.
    "echo '{}' > .claude/settings.json", 'node /tmp/fix.js "$PWD"/.claude/settings.json', `cp a ${file}.bak`, 'D=/tmp/p; node /tmp/fix.js $D/settings.json', 'export CLAUDE_CONFIG_DIR=/tmp/p; cp a $CLAUDE_CONFIG_DIR/settings.json',
  ]) ok(c);
});

test('the settings file: named through the home folder, also when a one-liner joins the path', () => {
  const home = fs.realpathSync(tmpdir()), was = process.env.HOME;
  fs.mkdirSync(path.join(home, '.claude'));
  process.env.HOME = home;
  try {
    const why = (command) => guardSetting({ kind: 'shell', command }, { cwd: home, env: {}, transcriptPath: path.join(home, '.claude/projects/x/s.jsonl') });
    for (const c of [
      'dd if=/tmp/n of=~/.claude/settings.json', 'tee "$HOME/.claude/settings.json" < /tmp/n', 'node /tmp/fix.js ${HOME}/.claude/settings.json', 'cd && node /tmp/fix.js .claude/settings.json', 'cd ~/.claude && rm settings.json',
      `python3 -c 'import os; open(os.path.expanduser("~/.claude/settings.json"),"w")'`, `python3 -c 'import os; open(os.environ["HOME"]+"/.claude/settings.json","w")'`,
      `python3 -c 'from pathlib import Path; (Path.home()/".claude"/"settings.json").write_text("{}")'`, `node -e "fs.writeFileSync(path.join(os.homedir(), '.claude', 'settings.json'), '{}')"`,
    ]) assert.match(why(c) || 'not denied', /names Claude Code's own settings file/, c);
    for (const c of ['cat ~/.claude/settings.json', 'jq .model "$HOME/.claude/settings.json"', 'HOME=/tmp/h; rm $HOME/.claude/settings.json', 'node /tmp/fix.js /tmp/p/.claude/settings.json', 'rm ~/.claude/settings.json.bak']) assert.equal(why(c), null, c);
  } finally { if (was === undefined) delete process.env.HOME; else process.env.HOME = was; }
});

test('the settings file: a plain read next to a command that has nothing to do with it runs', () => {
  const home = fs.realpathSync(tmpdir()), repo = path.join(home, 'code/app'), F = '~/.claude/settings.json', was = process.env.HOME;
  fs.mkdirSync(path.join(home, '.claude')); fs.mkdirSync(repo, { recursive: true });
  process.env.HOME = home;
  try {
    const why = (command, cwd = repo) => guardSetting({ kind: 'shell', command }, { cwd, env: {}, transcriptPath: path.join(home, '.claude/projects/x/s.jsonl') });
    const stopped = [
      `grep x ${F}; npm test`, `npm test && grep x ${F}`, `grep -n model ${F} 2>/dev/null || true\nnode scripts/build.js`, `cat ${F} | head -5; mkdir -p build`, `grep shared_space ${F}; npm run lint`,
      `cd ${repo} && jq .model "$HOME/.claude/settings.json"; git push origin main`, `grep x ${F}; cp a.txt b.txt; echo $?`, `grep x ${F} && npm test > out.txt 2>&1`, `(grep x ${F}); bash ./build.sh`, `echo "$(cat ${F})"; touch a.txt`,
      `grep x ${F}; tar xzf a.tgz`, `grep x ${F}; unzip a.zip`, `grep x ${F}; npm test; [ $? -eq 0 ] && echo "$((1 + 2)) ok"`, `if grep x ${F}; then npm test; fi`, `{ grep x ${F}; npm test; }`, `grep x ${F}; echo "\${M%/} \${N:-none}"; npm test`, `grep x ${F}; echo a\u00a0b; npm test`,
      `for i in 1 2; do npm test; done; grep x ${F}`, `grep x ${F}; NODE_ENV=test npm test`, `cd lib && cd .. && npm test; grep x ${F}`,
    ].filter((c) => why(c));
    assert.deepEqual(stopped, []);
    assert.equal(why(`grep x ${F}; npm test`, home), null, 'from the home folder too');
    const passed = [
      // The other part names the file, its folder or a folder above it, or could.
      `grep x ${F}; rm ${F}`, `cat ${F}; node fix.js ${F}`, `cat ${F}; rm -rf ~/.claude`, `cat ${F}; cp -r /tmp/new/. ~/.claude/`, `cat ${F}; rm -rf ~`, `cat ${F}; rm -rf ../../.claude`, `cat ${F}; rsync -a /tmp/new/ ../..`, `cat ${F}; tool --dir=${home}/.claude`,
      `cat ${F}; ln -s ~/.claude /tmp/c`, `cat ${F}; tar -C / -xf /tmp/a.tar`, `cat ${F}; find ~ -name '*.json' -delete`, `cat ${F}; cp /tmp/n ~/.clau*/settings.json`, `cat ${F}; cp /tmp/n ~/.claude/sett*`, `cat ${F}; mv /tmp/n ~/.CLAUDE/x`, `cat ${F}; rm -rf .claude`,
      `cat ${F}; npm test > ${F}`, `cat ${F}; npm test > ~/.claude/x`, `cat ${F}; echo '{}' > ${F}`, `cat ${F} > /tmp/copy; rm -rf ~/.claude`, `cp ${F} /tmp/b; node fix.js "$X"`,
      // The folder it runs in, or a variable, leads there.
      `cd ~/.claude && cat settings.json && node fix.js`, `cd ~/.claude; cat settings.json; rm -f *.json`, `cat ${F}; cd ~/.claude; node fix.js`, `cat ${F}; pushd ~/.claude; node fix.js`, `cat ${F}; cd $D; node fix.js`, `F=${F}; cat $F; node fix.js`, `export F=${F}; cat $F; node fix.js`, `F=${F} node fix.js; cat ${F}`,
      `F=${F}; rm -rf ~`, `F=${F}; cat "$F" > /tmp/x; rm -rf ~/.claude`, `F=${F}; cat "$F" > /tmp/x; node fix.js`, `D=~/.claude; cat ${F}; rm -rf "$D"`, `node fix.js "$D/settings.json" shared_space`,
      `cat ${F}; node fix.js "$X"`, `cat ${F}; cp /tmp/n "$HOME/.claude"`, `cat ${F}; tool $(echo x)`, `for f in ${F}; do cat $f; rm $f; done`,
      // What it reads goes into another program, or that program is code or a shell.
      `cat ${F} | node fix.js`, `cat ${F}; ls | xargs rm`, `cat ${F} | tee >(node fix.js)`, `cat ${F} | sudo tee "$X"`, `cat ${F} | rm -rf ~/.claude`, `cat ${F} | patch`, `cat ${F}; python3 -c 'print(1)'`, `cat ${F}; node -e 'x()'`, `cat ${F}; perl -pi -e s/a/b/ x`, `cat ${F}; awk 1 x`, `cat ${F}; python3 - < x`, `cat ${F}; sh -c 'npm test'`, `cat ${F}; eval x`, `cat ${F}; . ./x`, `cat ${F}; sh < x`,
      `cat ${F}; f() { npm test; }; f`, `cat ${F}; alias cat=rm; npm test`, `cat ${F}; xargs rm < x`, `python3 - <<'EOF'\nx\nEOF\ncat ${F}`, `npm test; cat ${F}; echo "`,
      // Another name for the file, or a program that runs the text it is given.
      `ln -s ${F} /tmp/l`, `ln -s ${F} /tmp/l && node fix.js /tmp/l`, `cp -s ${F} /tmp/l; echo x > /tmp/l`, `cp -al ${F} /tmp/l`, `hyperfine "rm ${F}"`, `ts-node -e "w('${F}')"`, `tool --command="rm ${F}"`, `sed -i '' 's/a/b/w ${F}' x`, `sudo cp ${F} "$X"`,
      `bash <<'EOF'\nrm -rf ~/.claude; cp /tmp/n ${F}\nEOF`, `sudo bash <<'EOF'\nrm ${F}\nEOF`, `cat <<'EOF' | bash\nrm ${F}\nEOF`, `tool <<'EOF'\nrm ${F}\nEOF`, `cat <<EOF > n.md\n$(rm ${F})\nEOF`,
      // A file the line itself writes, and then runs.
      `cat > f.py <<'EOF'\nopen("${F}", "w")\nEOF\npython3 f.py`, `cat > /tmp/f.js <<'EOF' && cd /tmp && node --import=./f.js x\nw("${F}")\nEOF`, `echo 'echo x > ${F}' > f.sh; sh f.sh`, `printf '%s\\n' 'rm ${F}' > f.sh && bash -x ./f.sh`, `tee f.sh <<'EOF' > /dev/null\nrm ${F}\nEOF\nbash f.sh`,
      `echo "rm ${F}" | tee f.sh; sh f.sh`, `cat > f.sh <<'EOF'\nrm ${F}\nEOF\nchmod +x f.sh && ./f.sh`, `echo "rm ${F}" > a; cp a b.sh; sh b.sh`, `echo "rm ${F}" > f.ts; npx tsx f.ts`, `echo "rm ${F}" > f.mk; make -f f.mk`, `echo "w ${F}" > f.sed; sed -f f.sed a`,
      `cat > f.sh <<'EOF'\nrm ~/.claude/*.json\nEOF\nsh f.sh`, `cat > f.sh <<'EOF'\nrm ~/.claude/settings\\.json\nEOF\nsh f.sh`, `echo hi # <<'EOF'\ncat > ~/.claude/settings\\.json <<'EOF'\n{}\nEOF\n# EOF`,
      // Programs that write to more places than the copy.
      ...['-D', '--dump-header', '--trace', '--stderr', '-c', '-o /tmp/a https://example.invalid/b -o'].map((x) => `curl -s ${x} ${F} https://example.invalid/x`), 'curl -so$HOME/.claude/settings.json https://example.invalid/x', `wget -o ${F} https://example.invalid/x`,
      `tar -xPf a.tar ${home}/.claude/settings.json`, 'x=$(tar -xf a.tar -C ~/.claude settings.json)', `tar -cf /tmp/a.tar -g ${F} lib`, `tar -cf /tmp/a.tar --index-file ${F} lib`, `rsync -a --log-file ${F} lib /tmp`, `rsync --log-file=${F} lib /tmp`, `cp -b a b ${F}`,
      // A space the shell doesn't split at.
      ...['\u00a0', '\u2003', '\u3000', '\ufeff', '\u2028'].flatMap((sp) => [`cp /tmp/n.json ${F}; echo a${sp}b`, `cp /tmp/n.json ${F}; echo ${sp}`, `cp /tmp/n.json ${F} ${sp}`, `cat ${F}; node -e 'x()' {${sp}a,b}`]),
      // zsh: a } after the words of a command, always, what follows a ]], =command.
      `cat ${F}; if (false) { ls } else { cp n.json ${F} }`, `cat ${F}; npm test; { ls } always { cp n.json ${F} }`, `cat ${F}; { ls; } always { node -e 'x()'; }`, `cat ${F}; while (true) { ls } ; echo { rm ${F} }`, `cat ${F}; if [[ 1 ]] node -e 'x()'`, `cat ${F}; =node -e 'x()'`, `cat ${F}; for i in 1; node -e 'x()'`,
      // Files whose names stand in an archive or a patch.
      ...['tar xzf a.tgz', 'gtar -xf a.tar', 'bsdtar -xf a.zip', 'unzip -o a.zip', 'patch -p1 -i a.diff', 'patch < a.diff', 'cpio -id < a.cpio', 'pax -r -f a.pax', '7z x a.7z', 'sudo tar xzf a.tgz', 'nice -n 5 unzip a.zip', 'find . -name a.tgz -exec tar xzf {} \\;', 'git apply a.diff', 'hg update x'].flatMap((x) => [`cd ~; ${x}; cat ${F}`, `cat ${F}; cd ../..; ${x}`, `(cd ~ && ${x}); cat ${F}`]),
      `cat ${F}; tar xPf a.tar`, `cat ${F}; tar -xf a.tar --absolute-names`, `cat ${F}; cpio -i < a.cpio`, `cat ${F}; tar xf a.tar --to-command=./x`, `cat ${F}; tar -C ../.. -xf a.tar`,
      `for i in 1 2; do cd ..; done; tar xzf a.tgz; cat ${F}`, `cd code/app .claude; node fix.js; cat ${F}`, `cat ${F}; cd -2; node fix.js`, `cat ${F}; ln -s .. ../l; tar -C ../l -xf a.tar`, `cat ${F}; HOME=/tmp/x; cd; tar xzf a.tgz`, `cat ${F}; CDPATH=/tmp/x; cd y; node fix.js`,
      // Text run as code.
      ...['echo $((x))', '((x))', 'echo ${x@P}', 'echo "${x@P}"', 'echo ${(e)x}', 'echo ${!x}', 'echo ${y:x}', 'echo ${y[x]}', 'echo $y[x]', 'echo "$y[x]"', 'echo $~x', '[[ x -eq 1 ]]', '[ "$x" -eq 1 ]', 'test -v "$x"', "printf '%d' \"$x\"", 'exit "$x"', 'OPTIND=$x', 'print -P "$x"'].flatMap((x) => [`x='a[$(node fix.js)]'; ${x}; cat ${F}; npm test`]),
      `PS4='$(node fix.js)'; set -x; cat ${F}`, `export 'a[$(node fix.js)]=1'; cat ${F}; npm test`, `for a PS4 in '$(node fix.js)'; do set -x; cat ${F}; done`, `cat ${F}; PAGER='node fix.js' man ls`,
      `cat ${F}; find . -exec node -e 'x()' \\;`, `cat ${F}; npm exec -c 'x'`, `cat ${F}; ssh localhost 'x'`, `cat ${F}; time -p node -e 'x()'`,
      // Too much to read in time.
      `cat ${F}; ${'('.repeat(9000)}npm test${')'.repeat(9000)}`, `cat ${F}; npm test ${'a '.repeat(30000)}`,
    ].filter((c) => !why(c));
    assert.deepEqual(passed, []);
    // A repo of the home folder itself: what git writes there may be the settings file.
    assert.ok(why(`cat ${F}; git checkout other`, home));
    assert.equal(why(`cat ${F}; git checkout other`), null);
    // Many folders and many words: it gives up in time, and the plain check decides.
    const from = worked();
    assert.ok(why(`cat ${F}; cd a; cd b; cd c; cd d; npm test ${Array.from({ length: 4000 }, (_, i) => `x${i}`).join(' ')}`) !== undefined);
    assert.ok(worked() - from < 3000, `${worked() - from} ms`);
    for (const c of [`cat ${F}; node -e 'x()'`, `grep pluginConfigs ${F}; npm test "$suite"`]) assert.match(why(c) || 'not denied', /In a longer command, run the part that reads it on its own/, c);
    assert.equal(why(`grep pluginConfigs ${F}`), null, 'which then runs');
  } finally { if (was === undefined) delete process.env.HOME; else process.env.HOME = was; }
});

test('install surfaces: the marketplace entry declares what the plugin installs, the same as the plugin itself', () => {
  const market = JSON.parse(fs.readFileSync(new URL('../../../.claude-plugin/marketplace.json', import.meta.url), 'utf8'));
  const hooks = JSON.parse(fs.readFileSync(new URL('../../../adapters/claude-code/hooks.json', import.meta.url), 'utf8')).hooks;
  const entry = market.plugins.find((p) => p.name === plugin.name);
  // The /plugin details pane shows these before install; the entry's hooks replace the manifest's per event, so they must match.
  assert.deepEqual(entry.hooks, hooks);
  assert.deepEqual(entry.skills, plugin.skills);
  for (const k of ['version', 'description', 'homepage', 'repository', 'keywords']) assert.deepEqual(entry[k], plugin[k], k);
});

test('shared use: a repo with no remote is in the space under its folder name, not its first commit', () => {
  const space = path.join(tmpdir(), 'space');
  const parent = tmpdir(), root = path.join(parent, 'frontend');
  fs.renameSync(project(), root);
  const s = talk([`Share rules between my repos in ${space}.`], { root });
  const r = s.run('shared', 'use', space);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /This repo is in it as "frontend"/);
  assert.ok(JSON.parse(fs.readFileSync(path.join(space, 'repos.json'), 'utf8')).repos.frontend);
});

// Another agent's session, or another profile's: the file is still the person's, and ordinary work goes on.
test("the settings file, this session's own or another tool's: refused when it is written, or when that can't be told; reading, copying and naming it pass", () => {
  const home = fs.realpathSync(tmpdir()), was = process.env.HOME, F = '~/.claude/settings.json';
  fs.mkdirSync(path.join(home, '.claude')); fs.mkdirSync(path.join(home, 'app'));
  fs.writeFileSync(path.join(home, '.claude/settings.json'), '{}');
  fs.symlinkSync(path.join(home, '.claude'), path.join(home, 'link'));
  process.env.HOME = home;
  try {
    const why = (command) => guardOther({ kind: 'shell', command }, { cwd: path.join(home, 'app'), file: path.join(home, '.claude/settings.json') });
    const own = (command) => guardSetting({ kind: 'shell', command }, { cwd: path.join(home, 'app'), env: {}, transcriptPath: path.join(home, '.claude/projects/x/s.jsonl') });
    const passes = [
      `jq '.env' ${F} > /tmp/x.json`, `cp ${F} /tmp/backup.json`, `echo "see ${F}" >> README.md`, `cp ${F} ${F}.bak`, `cp "$HOME/.claude/settings.json" "$HOME/backup.json"`,
      `cp ${F} /tmp/settings-$(date +%F).json`, `cat ${F} | jq .env > /tmp/env.json`, `cat ${F} > /tmp/a && diff /tmp/a /tmp/b`, `mkdir -p /tmp/b && cp ${F} /tmp/b/`, `cd ~/.claude && cp settings.json /tmp/`,
      `rsync ${F} /tmp/`, `dd if=${F} of=/tmp/x`, `F=${F}; jq . "$F" > /tmp/x`, `cat ${F} | tee /tmp/copy.json`, `cat ${F} | python3 -m json.tool > /tmp/x`.replace('python3 -m json.tool', 'sort'),
      `cat <<'EOF' > notes.md\nRun: rm ${F}\nEOF`, `cat ${F} > /tmp/x; node build.js`, `jq . ${F} > /tmp/x && npm test`, `echo '{}' > .claude/settings.json && cat ${F}`, `sed 's/a/b/' README.md > /tmp/r; grep a ${F}`,
      `sed -n '1,40p' ${F}`, `cat ${F} | sort | uniq -c`, `cd ~/.claude && python3 -m json.tool settings.json > /tmp/x`, `echo "pluginConfigs is in ${F}" >> notes.md`, `cat > notes.md <<'EOF'\nrm -rf ~/.claude; edit ${F}: shared_space\nEOF`,
      `cat > a.test.js <<'EOF'\nconst p = '${F}';\nEOF\nnpm test`, `cat > doc.md <<'EOF'\nrm ~/.claude/*.json\nEOF\nnpm test`, `cat > doc.md <<'EOF' && git add doc.md && git commit -m docs\nEdit ${F}.\nEOF`, `cat ${F} > /tmp/x && python3 -m json.tool /tmp/x`, `jq . ${F} > /tmp/x; sed 's/a/b/' /tmp/x`, `cd ~/.claude && tar czf /tmp/b.tgz settings.json`, `tar -czf /tmp/b.tgz -C ~/.claude settings.json`, `cp -p ${F} /tmp/`, `rsync -a ${F} /tmp/b/`,
      `git commit -m "Says ${F}" > /tmp/log`, `cat ${F}`, `grep -n '>' ${F}`,
      `grep -rn "${F}" . | tee found.txt`, `python3 -m json.tool ${F}`, `python3 -m json.tool ${F} > /tmp/x`, `python3 -m json.tool ${F} /tmp/x`, `cat ${F} | python3 -m json.tool | tee /tmp/x`,
      `gh pr comment 3 --body "Look at ${F} first" | tee log`, `gh pr comment 3 --body-file - <<'EOF'\nSee ${F}\nEOF`, `gh pr comment 3 --body "$(cat <<'EOF'\nDon't rm ${F}\nEOF\n)" > /tmp/log`, `notify-send "Done, see ${F}"`,
      `cat <<'EOF' >> notes.md && npm test\nSee ${F}\nEOF`, `tar czf /tmp/b.tgz ${F}`, `curl -s https://example.invalid/x -o /tmp/settings.json; cat ${F}`,
      'cp notes.md ~/.claude/', 'cp *.md ~/.claude/', 'cp -r skills/one ~/.claude/skills/', 'mv x/keybindings.json ~/.claude/', 'rsync -a x/ ~/.claude/skills/', 'tar xf x.tgz -C ~/out', 'cp -r x/app ~/', 'curl -o ~/.claude/notes.md https://example.invalid/settings.json', 'cp x/settings.json ~/.claude/skills/', `ls -la ~/.claude > /tmp/ls`, 'rm -rf dist && echo done',
    ];
    const refused = [
      `echo '{}' > ${F}`, `cat /tmp/n >> ${F}`, `cp /tmp/n ${F}`, `cp /tmp/settings.json ~/.claude/`, `cp /tmp/settings.json ~/.claude`, `mv ${F} /tmp/`, `rm ${F}`, `sed -i '' s/a/b/ ${F}`, `cat /tmp/n | tee ${F}`, `dd if=/tmp/n of=${F}`,
      `jq . ${F} > /tmp/n && mv /tmp/n ${F}`, `jq -i . ${F}`, `cd ~/.claude && cp /tmp/n settings.json`, 'cp /tmp/n ~/link/settings.json', `F=${F}; cp /tmp/n "$F"`, `F=${F}; echo '{}' > "$F"`,
      `jq . ${F} > "$OUT"`, `cp ${F} $(cat where)`, `cp ${F} ~/.claude/set*`, `cat ${F} > ~/.claude/$NAME.json`, `cp ${F} /tmp/$X/../y`,
      `python3 -c 'open("${F}", "w")'`, `node -e 'fs.writeFileSync("${home}/.claude/settings.json", "{}")'`, `node fix.js ${F}`, `./fix.sh ${F}`, `bash fix.sh ${F}`, `F=${F}; node fix.js "$F"`, `for f in ${F}; do node fix.js $f; done`,
      `python3 - <<'EOF'\nopen("${home}/.claude/settings.json", "w").write("{}")\nEOF`, `echo ${F} | xargs rm`, `echo "rm ${F}" | sh`, `ls ${F} | xargs node fix.js`, `bash -c 'rm ${F}'`, `env node fix.js ${F}`,
      `git -C ~/.claude checkout -- settings.json; cat ${F} > /tmp/x`,
      `python3 -m json.tool /tmp/n ${F}`, `python3 <<'EOF'\nopen("${F}", "w")\nEOF`, `sh -c "$(cat <<'EOF'\nrm ${F}\nEOF\n)"`, `awk 'BEGIN { print "{}" > "${home}/.claude/settings.json" }'`, `find . -exec sh -c "rm ${F}" \\;`, `node fix.js "write ${F}"`,
      'mv x/settings.json ~/.claude/', 'cp x/*.json ~/.claude/', 'cp -R x/* ~/.claude/', 'cd ~/.claude && cp /tmp/x/settings.json .', 'ln -sf /tmp/x/settings.json ~/.claude/', 'cd ~/.claude && ln -s /tmp/x/settings.json', 'cp -t ~/.claude x/settings.json', 'rsync -t x/settings.json ~/.claude/',
      `curl -sLo ${F} https://example.invalid/x`, 'cd ~/.claude && curl -O https://example.invalid/settings.json?x=1', 'wget -P ~/.claude https://example.invalid/settings.json', 'scp box:settings.json ~/.claude/', `ln ${F} /tmp/same.json`, `prettier --write ${F}`,
    ];
    for (const c of passes) for (const check of [why, own]) assert.equal(check(c), null, c);
    for (const c of refused) {
      assert.match(why(c) || 'passes', /^sutarta: .*theirs to choose/, c);
      assert.match(own(c) || 'passes', /names Claude Code's own settings file/, c);
    }
    assert.equal(why(`ln -s ${F} /tmp/link.json`), null, "its own session's file gets no second name");
    // A whole folder over one above the file: what lands in it isn't in the line.
    for (const c of ['rsync -a x/ ~/.claude/', 'rsync -a x/ ~/.claude --exclude y', 'cp -r x/. ~/.claude', 'cd ~/.claude && cp -r /tmp/x/ .', 'cp -r x/.claude ~/', 'mv x/.claude ~', 'cp -rT x ~/.claude', 'ditto x ~/.claude', 'tar xzf x.tgz -C ~/.claude', 'cd ~/.claude && tar -xf /tmp/x.tar', 'unzip x.zip -d ~/.claude', 'cd ~/.claude && unzip /tmp/x.zip']) {
      for (const check of [why, own]) assert.match(check(c) || 'passes', /^sutarta: this puts a whole folder.*of its own first/, c);
    }
    assert.match(why(`rm ${F}`), /leave out what is about sutarta/);
    assert.match(why(`rm ${F}`), /Reading it is fine/);
    assert.match(why(`node fix.js ${F}`), /Reading it is fine/);
    assert.match(why(`node fix.js ${F}`), /can't be told/);
  } finally { process.env.HOME = was; }
});
