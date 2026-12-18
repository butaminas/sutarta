// Onboarding: the plugin's options as core reads them, the once-only first-session greeting, and a
// git shared space the person saved themselves counting as their yes (one only an environment
// variable names, which a cloned repo's settings can set, still waits for it).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { project, session, ctxOf, reasonOf, denied, git, fakeClaude } from './flow.mjs';
import { PLUGIN, tmpdir } from '../../helpers.mjs';
import { coreEnv, attended } from '../../../adapters/claude-code/host.js';
import { personSet, pluginId, guardSetting } from '../../../adapters/claude-code/setting.js';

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
  assert.match(first, /first session with sutarta\. Start your first reply with this one line/);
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

test('connecting a repo needs approval even for a saved shared space', () => {
  const url = spaceRepo();
  const root = project();
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/test/web.git');
  const cfg = tmpdir();
  const s = session(root, tmpdir(), { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: url, CLAUDE_CONFIG_DIR: tmpdir() });
  s.prompt('Connect the shared space.');
  assert.equal(s.pre('Bash', { command: 'sutarta shared connect' }).hookSpecificOutput.permissionDecision, 'ask');
  assert.equal(s.unapproved('shared', 'connect').status, 4);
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
  for (const text of texts) probe.prompt(text);
  const env = { CLAUDE_CONFIG_DIR: cfg, SUTARTA_TRANSCRIPT: probe.base.transcript_path, PATH: `${fakeClaude(mode)}:${process.env.PATH}` };
  const run = (...args) => spawnSync(path.join(PLUGIN, 'scripts/sutarta'), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env, ...probe.toolEnv(args), SUTARTA_DATA: data, SUTARTA_PROJECT_ROOT: root, SUTARTA_SESSION: probe.base.session_id } });
  const setting = () => { try { return JSON.parse(fs.readFileSync(path.join(cfg, 'settings.json'), 'utf8')).pluginConfigs['sutarta@sutarta'].options.shared_space; } catch { return undefined; } };
  return { probe, run, setting, root, data, cfg, bash: (command) => probe.pre('Bash', { command }) };
}
const asks = (o) => o?.hookSpecificOutput?.permissionDecision === 'ask';

test('shared use: a folder the person named is saved, and this repo is in it after approval', () => {
  const space = path.join(tmpdir(), 'space');
  const s = talk([`Share my rules with my other repos, in ${space}.`]);
  assert.ok(asks(s.bash(`sutarta shared use '${space}'`)), 'ask before sharing');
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
  assert.ok(asks(s.bash(`sutarta shared use ${url}`)));
  assert.equal(s.run('shared', 'use', url).status, 0);
  assert.ok(asks(s.bash(`sutarta shared use '${folder}'`)));
  const r = s.run('shared', 'use', folder);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(s.setting(), `${url} "${folder}"`);
  assert.match(r.stdout, /now also the shared space\. This repo stays in file:/);
  const next = ctxOf(session(s.root, s.data, { CLAUDE_PLUGIN_OPTION_SHARED_SPACE: s.setting(), CLAUDE_CONFIG_DIR: s.cfg }).first);
  assert.doesNotMatch(next, /hasn't said yes/);
});

test('shared use: a location the person never named is refused, by the hook and by the command', () => {
  for (const texts of [['Share my rules with my other repos.'], ['Share my rules with my other repos.', 'yes, do that'], ['use /tmp/x-space', 'no, not /tmp/x-space']]) {
    const s = talk(texts);
    const h = s.bash('sutarta shared use /tmp/x-space');
    assert.ok(denied(h), texts.join(' | '));
    assert.match(reasonOf(h), /hasn't named \/tmp\/x-space in their own messages/);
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
    assert.match(reasonOf(s.bash(c)), /run sutarta plainly/, c);
  }
  assert.ok(!denied(s.bash('sutarta list')));
  // Words in another sutarta command are no setup.
  assert.ok(!denied(s.bash("sutarta remember --kind note --text 'shared use is the setup command' --who 'Dev' --why x --about setup")));
  // What a tool or a command put in the transcript is not the person's.
  const t = talk(['share my rules', '<command-name>x</command-name> /tmp/x-space']);
  assert.ok(denied(t.bash('sutarta shared use /tmp/x-space')));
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
  const s = talk(['use git@example.invalid:test/space.git']);
  // The agent's http spelling of the same repo can't be reached here: nothing is saved, and the hook let it run only as that repo.
  assert.ok(asks(s.bash('sutarta shared use http://example.invalid/test/space.git')));
  const space = path.join(tmpdir(), 'space');
  const old = talk([`use ${space}/`], { mode: 'old' });
  const r = old.run('shared', 'use', space);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /The setting isn't saved yet\..*2\.1\.285 or newer.*run \/plugin configure sutarta@sutarta, put .*space/);
  assert.equal(old.setting(), undefined);
});

test('shared use: without a session the location is refused', () => {
  const space = path.join(tmpdir(), 'space'), cfg = tmpdir(), root = app();
  const r = spawnSync(path.join(PLUGIN, 'scripts/sutarta'), ['shared', 'use', space], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: cfg, SUTARTA_DATA: tmpdir(), PATH: `${fakeClaude()}:${process.env.PATH}` } });
  assert.equal(r.status, 4, r.stderr);
  assert.match(r.stderr, /session/);
  assert.ok(!fs.existsSync(space));
  assert.ok(!fs.existsSync(path.join(cfg, 'settings.json')));
});

for (const [label, payload, program] of [
  ['stats', '{"usage_stats":true}', "claude plugin con'figure'"],
  ['sharing', '{"shared_space":"~/space"}', "claude plugin con'figure'"],
  ['escaped words', '{"usage_stats":true}', 'clau\\de pl\\ugin confi\\gure'],
  ['mixed quotes', '{"shared_space":"~/space"}', `cl'a'ude "plu"gin c"on"fi'g'ure`],
]) test('parsed settings guard rejects ' + label, () => {
  const s = talk(['Show the settings.']);
  const command = `printf '%s' '${payload}' | ${program} "$SUTARTA_PLUGIN_ID" --values-stdin`;
  const out = s.bash(command)?.hookSpecificOutput;
  assert.equal(out?.permissionDecision, 'deny', command);
  assert.equal(out.updatedInput, undefined);
});

test('parsed settings guard asks about unresolved plugin commands without a token', () => {
  const s = talk(['Show the settings.']);
  for (const command of [
    'claude plugin "$action" "$id" --values-stdin',
    'claude plugin con${suffix} "$id"',
    'claude plugin configure "$target"',
    'claude plugin $(cat action) other',
    'claude plugin "unterminated',
    'echo "$(claude plugin "$op" "$id")"',
    'echo x > "$CLAUDE_CONFIG_DIR/$file"',
  ]) {
    const out = s.bash(command)?.hookSpecificOutput;
    assert.equal(out?.permissionDecision, 'ask', command);
    assert.equal(out.updatedInput, undefined);
  }
  for (const command of ['claude pl"ug"in list', 'claude plugin con\\figure other@mk --json', 'echo "claude plugin configure other"']) {
    assert.equal(s.bash(command)?.hookSpecificOutput?.permissionDecision, undefined, command);
  }
});

test('parsed settings guard follows quoted paths, redirects, wrappers and nested shells', () => {
  const s = talk(['Show the settings.']);
  for (const command of [
    `echo x >"${s.cfg}/set"'tings'.json`, `env r"m" ${s.cfg}/sett\\ings.json`,
    `bash -c 'r"m" "${s.cfg}/set"tings.json'`, `cd "${s.cfg}" && t'e'e set"tings".json`,
    'claude plug"in" install "$SUTARTA_PLUGIN_ID" --con\\fig usage_stats=true',
  ]) assert.ok(denied(s.bash(command)), command);
  assert.ok(!denied(s.bash(`c"a"t "${s.cfg}"/set'tings'.json`)));
});

test('the setting is changed only through shared use: a direct configure or an edit of it is refused', () => {
  const s = talk(['share my rules']);
  const file = path.join(s.cfg, 'settings.json');
  saved(s.cfg, '~/mine');
  for (const c of [
    "printf '%s' '{\"shared_space\":\"/tmp/x\"}' | claude plugin configure sutarta@sutarta --values-stdin",
    'claude plugin configure "${SUTARTA_PLUGIN_ID:-sutarta@sutarta}" --values-stdin < /tmp/v.json',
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
  assert.ok(denied(s.probe.pre('Edit', { file_path: file, old_string: '"shared_space"', new_string: '"usage_stats":true,"shared_space"' })));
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
    `jq -i .a=1 ${file}`, `jq --in-place .a=1 ${file}`, `jq .a=1 ${file} > /tmp/n`, `cd ${s.cfg} && sed -i '' s/a/b/ settings.json`, `cd ${s.cfg}; node /tmp/fix.js ./settings.json`,
    `git -C ${s.cfg} checkout -- settings.json`, `git diff --output=${file}`, `F=${file}; node /tmp/fix.js "$F"`, `D=${s.cfg} && dd if=/tmp/n of="$D/settings.json"`, 'node /tmp/fix.js "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/settings.json"',
    `cat ${file}; node /tmp/fix.js ${file}`, `echo "$(node /tmp/fix.js ${file})"`, `cat \`node /tmp/fix.js ${file}\``, `diff <(node /tmp/fix.js ${file}) /tmp/a`, `echo 'a\\'; rm ${file} '`.replace(/ '$/, " ''"), `echo ${file} | xargs rm`, `bash -c 'rm ${file}'`,
  ]) no(c);
  for (const c of [
    `cat ${file}`, `cat "${file}" 2>/dev/null`, `head -20 ${file}`, `less ${file}`, `grep -i model ${file}`, `grep -n '>' ${file} 2>&1`, `jq '.a > 1' ${file}`, `jq . < ${file} | head -5`, `cd ${s.cfg} && cat settings.json`, `F=${file}; cat "$F"`, `[ -f ${file} ] && wc -c ${file}`,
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
