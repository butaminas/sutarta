// An agent's call that would switch sutarta off in Claude Code is put to the person (adapters/claude-code/off.js).
// Everything else about plugins and settings passes without a word.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../../helpers.mjs';
import { createHost } from '../../../adapters/claude-code/host.js';
import { beforeCall } from '../../../adapters/claude-code/tools.js';
import { switchesOff } from '../../../adapters/claude-code/off.js';
import { project, session } from './flow.mjs';

const ON = { model: 'sonnet', enabledPlugins: { 'sutarta@sutarta': true, 'fmt@tools': true }, extraKnownMarketplaces: { sutarta: { source: { source: 'github', repo: 'butaminas/sutarta' } } } };
const text = (o) => JSON.stringify(o, null, 2) + '\n';
const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };

// A home with sutarta installed, and a project that has it on too.
const home = process.env.HOME, cfg = path.join(home, '.claude'), app = path.join(tmpdir(), 'app');
const copy = path.join(cfg, 'plugins/cache/sutarta/sutarta/1.2.3'), hooks = path.join(copy, 'adapters/claude-code/hooks.json');
put(hooks, '{}');
for (const f of [path.join(cfg, 'settings.json'), path.join(home, '.claude-work/settings.json'), path.join(app, '.claude/settings.json')]) put(f, text(ON));
put(path.join(app, '.claude/settings.local.json'), text({ model: 'sonnet' }));
put(path.join(cfg, 'plugins/installed_plugins.json'), text({ version: 2, plugins: { 'sutarta@sutarta': [{ scope: 'user', installPath: copy }], 'fmt@tools': [] } }));
const env = { HOME: home, CLAUDE_PLUGIN_ROOT: copy, CLAUDE_PLUGIN_DATA: path.join(cfg, 'plugins/data/sutarta-sutarta') }, at = { cwd: app, env, transcriptPath: null, plugin: copy };

const asks = (tool, input) => switchesOff(beforeCall(tool, input), at);
const shell = (command) => asks('Bash', { command });
const edit = (file, a, b) => asks('Edit', { file_path: path.resolve(app, file), old_string: a, new_string: b });
const write = (file, o) => asks('Write', { file_path: path.resolve(app, file), content: typeof o === 'string' ? o : text(o) });

test("Claude Code's own commands that switch sutarta off are the person's", () => {
  for (const c of [
    'claude plugin disable sutarta', 'claude plugin disable sutarta@sutarta --scope project', 'claude plugin disable --all', 'claude plugins remove "sutarta" -y',
    'claude plugin uninstall sutarta@sutarta --prune', '/opt/bin/claude plugin rm sutarta', 'npx -y @anthropic-ai/claude-code@latest plugin uninstall sutarta',
    'CLAUDE_CONFIG_DIR=~/.claude-work env A=1 claude plugin disable sutarta', 'cd /tmp && claude plugin disable sutarta && echo ok', 'sh -c "claude plugin disable sutarta"',
    'claude plugin marketplace remove sutarta', 'claude plugin marketplace rm sutarta --scope user', 'claude plugin prune -y', 'claude plugin autoremove -y',
    'out=$(claude plugin disable sutarta 2>&1); echo "$out"', 'echo "done: `claude plugin disable sutarta`"', '/usr/bin/env A=1 claude plugin disable sutarta', 'pnpm dlx @anthropic-ai/claude-code plugin disable sutarta', 'claude plugin \\\n  disable \\\n  sutarta',
    'echo sutarta | xargs claude plugin disable', 'claude plugin list --json | jq -r ".[].id" | xargs -n1 claude plugin disable', 'echo sutarta@sutarta | xargs -I{} claude plugin uninstall {} -y',
  ]) assert.ok(shell(c), c);
  assert.match(shell('claude plugin uninstall sutarta'), /may delete the holds, blocks and notes/);
  assert.doesNotMatch(shell('claude plugin uninstall sutarta --keep-data'), /delete/);
  for (const c of [
    'claude plugin list --json', 'claude plugin details sutarta', 'claude plugin update sutarta@sutarta', 'claude plugin marketplace update sutarta', 'claude plugin marketplace list',
    'claude plugin marketplace add butaminas/sutarta', 'claude plugin install sutarta@sutarta', 'claude plugin enable sutarta', 'claude plugin disable --help', 'claude plugin prune --dry-run',
    'claude plugin uninstall fmt@tools', 'claude plugin disable fmt', 'claude plugin marketplace remove tools', 'for p in fmt lint; do claude plugin uninstall "$p"; done',
    'echo fmt | xargs claude plugin disable', "git commit -m 'run $(claude plugin disable sutarta) yourself'", 'out=$(claude plugin list)', 'grep -rn "claude plugin disable sutarta" docs', 'claude -p "what does claude plugin disable sutarta do?"', 'git commit -m "docs: claude plugin uninstall sutarta"',
    "cat > notes.md <<'EOF'\nclaude plugin uninstall sutarta\n\"disableAllHooks\": true\nEOF",
  ]) assert.equal(shell(c), null, c);
});

test('a call that only names such a command, in a message, a text or a comment, passes; what the shell runs of it is asked about', () => {
  const off = 'claude plugin disable sutarta';
  for (const c of [
    `git commit -m "docs: say what \\\`${off}\\\` does"`, `gh pr create --title x --body "Run \\\`${off}\\\` or \\$(${off})"`, `grep -rn "\\\`${off}\\\`" docs`, `echo "- \\\`${off}\\\`" >> README.md`, `echo \\\`${off}\\\``,
    `cat >> README.md <<EOF\n# Switching off\n${off}\nIt's yours: \\\`${off}\\\`.\nEOF`, `git commit -F - <<EOF\ndocs\n\n${off}\nEOF`, `cat <<-END > notes.md\n\t${off}\n\tEND\necho ok`, `git commit -m "$(cat <<EOF\ndocs\n\n${off}\nEOF\n)"`,
    `echo ok # ${off}`, `ls # don't\necho "${off}"`, 'rm -rf dist # not ~/.claude',
  ]) assert.equal(shell(c), null, c);
  for (const c of [
    `echo "\\\\\`${off}\`"`, `echo "it's $(${off})"`, `x=$(echo "$(${off})")`, `cat > notes.md <<EOF\nIt's off: $(${off})\nEOF`, `cat > notes.md <<EOF\n'\`${off}\`'\nEOF`, `bash <<EOF\n${off}\nEOF`, `cat <<EOF | sh\n${off}\nEOF`,
    `cat > notes.md <<EOF\nx\nEOF\n${off}`, `cat <<<EOF\n${off}\nEOF`, `cat > notes.md <<EOF\nEOF\n${off}\nEOF`, `${off} # --help`, `# don't\n${off}`, `/usr/bin/env -u X ${off}`, `/usr/bin/env -u X A=1 sh -c '${off}'`, `/usr/bin/sudo -u me ${off}`,
    'unlink .claude/settings.json', 'x=$(find . -path "./.claude/*" -delete)', 'echo "$(rm -rf .claude)"', 'x=$(find .claude \\( -name a -o -name settings.json \\) -exec rm {} \\;)',
  ]) assert.ok(shell(c), c);
});

test('a find that only reads or copies the settings passes, one that writes them is asked about', () => {
  const find = (run) => shell(`find .claude -name '*.json' -exec ${run} \\;`);
  for (const run of [
    'cp {} /tmp/backup/', 'cp -t /tmp/backup {}', 'cp {} {}.bak', 'ln -s {} /tmp/backup/', 'rsync -a {} /tmp/backup/', 'rsync -rt {} /tmp/backup/', 'scp {} me@host:', 'ditto {} /tmp/x', 'install -m 600 {} /tmp/backup/', "sh -c 'wc -l \"$1\"' _ {}", "bash -c 'cat {} | grep model 2>/dev/null'",
    'python3 -m json.tool {}', 'node --check {}', 'bash -n {}', 'env A=1 cp {} /tmp/backup/',
  ]) assert.equal(find(run), null, run);
  for (const run of [
    'cp /tmp/x.json {}', 'cp /dev/null {}', 'cp {} .claude/settings.json', 'cp -t {} /tmp/x', 'cp /tmp/x {}/settings.json', 'mv {} /tmp/backup/', 'mv /tmp/x {}', 'ln -sf /tmp/x {}', 'rsync -a --remove-source-files {} /tmp/backup/', 'rsync -a --remove-source-files {} {}.bak', 'rsync /tmp/x {}', 'rsync -tr /tmp/x {}', "sh -c 'echo > \"$1\"' _ {}",
    "sh -c 'cat \"$1\" | tee \"$1\"' _ {}", "sh -c 'echo $(rm \"$1\")' _ {}", 'sh /tmp/x.sh {}', 'python3 -m json.tool {} {}', 'node /tmp/x.js {}', 'unlink {}', 'truncate -s 0 {}',
  ]) assert.ok(find(run), run);
});

test('nested quotes, redirects, -execdir and code in a heredoc hide nothing', () => {
  const off = 'claude plugin disable sutarta', cache = path.join(cfg, 'plugins/cache'), find = (end, name = '*.json') => `find ${cache} -name '${name}' ${end} \\;`;
  for (const c of [
    find('-exec cp /dev/null {} 2>/dev/null'), find('-exec cp /dev/null {} 2> /dev/null'), find('-exec cp /dev/null {}>/dev/null'), find('-exec cp /dev/null {} 2>&1'), find('-exec 2>/dev/null cp /dev/null {}'), find("-exec sh -c '> {}'"), find(`-exec cp /tmp/x ${hooks} 2> /dev/null`),
    find('-execdir cp /tmp/x hooks.json'), find('-execdir cp /tmp/x ./hooks.json'), find('-execdir cp -t . /tmp/hooks.json'), find('-execdir ln -sf /tmp/x hooks.json'), find(`-execdir cp /tmp/x ${hooks}`), find('-okdir cp /tmp/x hooks.json'),
    `gh pr create --title "$(echo "Fix # 12")" && ${off}`, `x=\${line%% #*}; ${off}`, `echo "\${x:-it's # 1}" && ${off}`, `echo "\`echo "a # b"\`" && ${off}`, `echo $((16 #x\n)); ${off}`, `x=$(echo 'a # b'); ${off}`, `cat <<EOF\nit's\nEOF\necho 'a # b' && ${off}`,
    `eval "$(cat <<EOF\n${off}\nEOF\n)"`, `eval "$(cat <<'EOF'\n${off}\nEOF\n)"`, `. /dev/stdin <<EOF\n${off}\nEOF`, `source /dev/stdin <<'EOF'\n${off}\nEOF`, `cd /tmp && A=1 eval "$(cat <<EOF\n${off}\nEOF\n)"`,
    `grep "<<EOF" x.sh\n${off}\nEOF`, `grep '<<EOF' x.sh\n${off}\necho EOF\nEOF`, `grep "<<'EOF'" x.sh\n${off}\nEOF`, 'echo sutarta | xargs /usr/bin/env claude plugin disable', 'echo sutarta | xargs -I{} /usr/bin/env -u X claude plugin disable {}',
  ]) assert.ok(shell(c), c);
  const only = (end) => shell(`find .claude -name '*.json' ${end} \\;`);
  for (const end of ['-exec cp {} /tmp/backup/ 2>/dev/null', '-exec cp {} /tmp/backup/ 2> /dev/null', '-execdir cp {} /tmp/backup/', '-exec python3 -m json.tool {} 2>/dev/null', "-execdir sh -c 'wc -l < \"$1\"' _ {}"]) assert.equal(only(end), null, end);
  for (const c of [
    `git add . && git commit -F - <<EOF\n${off}\nEOF`, `cat > a.md <<EOF\nit's\nEOF\ncat > b.md <<EOF\n${off}\nEOF`, `cat > a.md <<EOF\nit's\nEOF\ncat > b.md <<'EOF'\n${off}\nEOF`, `git commit -m "docs\n\ncat <<EOF\n${off}\nEOF"`, `# it's\ncat > b.md <<EOF\n${off}\nEOF`,
    'echo fmt | xargs /usr/bin/env claude plugin disable', `echo "$(echo "a")" # ${off}`,
  ]) assert.equal(shell(c), null, c);
});

test('no comment, heredoc or subshell around it hides a command that runs', () => {
  const off = 'claude plugin disable sutarta';
  for (const c of [
    `# just in case it's still on\n${off}`, `cat > a.md <<EOF\ndone\nEOF\n# we don't need it\n${off}`, `(\n  # it's here\n  ${off}\n)`, `x=$(\n  ls # it's here\n  ${off}\n)`, `. venv/bin/activate && cat > a.md <<EOF\nit's done\nEOF\n${off}`, `cd My\\ #1; ${off}`,
    "# we don't need it\nrm -rf .claude", "cat > a.md <<EOF\nit's done\nEOF\n# don't\nrm -rf .claude", 'x=`ls # a`; rm -rf .claude',
  ]) assert.ok(shell(c), c);
  // Scripts put together from what comes before the command, what it stands in, and what comes after it.
  const before = ['', "# it's off\n", "# just in case it's on\n", 'echo "a # b"\n', "ls # don't\n", "cat > a.md <<EOF\nit's\nEOF\n", "cat > a.md <<'EOF'\n# it's \"\nEOF\n", ". venv/bin/activate && cat > a.md <<EOF\nit's\nEOF\n", "source x.sh\n# that's all\n", "case $1 in\n  a) echo it;; # it's a\nesac\n", 'cd My\\ #1; ', 'y=${x%% #*}; ', 'echo "$(echo "Fix # 1")" && ', "(\n  ls # it's\n)\n", 'grep "<<EOF" x.sh\n', "bash <<EOF\necho \"it's\"\nEOF\n"];
  const around = [(c) => c, (c) => `(\n# it's\n${c}\n)`, (c) => `x=$(\nls # it's\n${c}\n)`, (c) => `if true; then\n  ${c}\nfi`, (c) => `bash <<EOF\n${c}\nEOF`, (c) => `eval "$(cat <<EOF\n${c}\nEOF\n)"`, (c) => `f() {\n  ${c}\n}\nf`], after = ['', " # it's --help", '\n# done, isn\'t it', "\ncat > b.md <<EOF\nit's\nEOF"];
  const missed = [];
  for (const run of [off, `rm -rf ${app}/.claude`]) for (const a of before) for (const b of before) for (const w of around) for (const z of after) if (!shell(a + b + w(run) + z)) missed.push(a + b + w(run) + z);
  assert.deepEqual([missed.length, ...missed.slice(0, 3)], [0]);
  for (const c of [`# ${off}\nls`, `ls # it's ${off}`, "claude plugin uninstall fmt # it's not sutarta", "rm -rf dist # don't touch ~/.claude", `cat > a.md <<EOF\nit's ${off}\n${off}\nEOF\n# don't\nls`]) assert.equal(shell(c), null, c);
  for (const run of ['cp {} {}.bak', 'cp -t /tmp/b {}', 'cp {} -t /tmp/b', 'cp -t/tmp/b {}', 'cp --target-directory=/tmp/b {}', 'cp --target-directory /tmp/b {}']) assert.equal(shell(`find .claude -name '*.json' -execdir ${run} \\;`), null, run);
  for (const run of ['cp -t . /tmp/x', 'cp --target-directory=. /tmp/x', 'cp -t{} /tmp/x', 'cp /tmp/x {}/../settings.json']) assert.ok(shell(`find .claude -name '*.json' -execdir ${run} \\;`), run);
});

test('an edit of the settings that switches it off, or all hooks, is asked about; every other one passes', () => {
  const on = '"sutarta@sutarta": true', off = '"sutarta@sutarta": false', model = '"model": "sonnet"';
  for (const f of ['.claude/settings.json', path.join(cfg, 'settings.json'), path.join(home, '.claude-work/settings.json')]) {
    assert.ok(edit(f, on, off), f);
    assert.ok(edit(f, model, `${model}, "disableAllHooks": true`), f);
    assert.ok(write(f, { model: 'opus' }), f);
    assert.ok(write(f, '{ "model": "opus", '), 'one Claude Code can\'t read any more');
    assert.ok(edit(f, '"repo": "butaminas/sutarta"', '"repo": "someone/else"'), f);
    assert.equal(edit(f, model, '"model": "opus"'), null, f);
    assert.equal(write(f, { ...ON, extraKnownMarketplaces: { sutarta: { ...ON.extraKnownMarketplaces.sutarta, autoUpdate: true } } }), null, 'updates by itself');
    assert.equal(edit(f, '"fmt@tools": true', '"fmt@tools": false'), null, f);
  }
  const local = '.claude/settings.local.json';
  assert.ok(write(local, { enabledPlugins: { 'sutarta@sutarta': false } }));
  assert.ok(write(local, { disableAllHooks: true }));
  assert.equal(write(local, { enabledPlugins: { 'sutarta@sutarta': true }, disableAllHooks: false, permissions: { allow: ['Bash(ls)'] } }), null);
  // The same marketplace, written in another order.
  assert.equal(write('.claude/settings.json', { ...ON, extraKnownMarketplaces: { sutarta: { source: { repo: 'butaminas/sutarta', source: 'github' } } } }), null);
  assert.ok(write('/etc/claude-code/managed-settings.json', { disableAllHooks: true }));
  assert.equal(write('.vscode/settings.json', { disableAllHooks: true }), null);
  assert.equal(write('src/settings.js', 'export const s = { disableAllHooks: true };'), null);
});

test('so is a shell command that writes it there, which was refused or passed before', () => {
  const host = createHost({ env }), does = (command) => { const call = beforeCall('Bash', { command }); return host.guardSetting(call, app) ? 'refused' : host.switchesOff(call, app) ? 'asks' : ''; };
  for (const c of [
    'jq \'.enabledPlugins["sutarta@sutarta"]=false\' ~/.claude/settings.json > /tmp/s.json && mv /tmp/s.json ~/.claude/settings.json', 'echo \'{"disableAllHooks":true}\' > ~/.claude/settings.json',
    `sed -i '' 's/"sutarta@sutarta": true/"sutarta@sutarta": false/' .claude/settings.json`, 'echo \'{"disableAllHooks":true}\' > .claude/settings.local.json',
    "cat > .claude/settings.local.json <<'EOF'\n{\"enabledPlugins\":{\"sutarta@sutarta\":false}}\nEOF", 'rm -rf .claude',
    "sed -i '' '/sutarta/d' .claude/settings.json", `sed -i '' -E 's/("sutarta@sutarta": )true/\\1false/' .claude/settings.json`, 'jq \'del(.enabledPlugins["sutarta@sutarta"])\' .claude/settings.json > t && mv t .claude/settings.json',
    'chmod 000 .claude/settings.json', 'chmod 600 .claude', 'chmod -R a-r ~/.claude', `find . -type f -not -path './x/*' -path '*/.claude/*' -delete`,
  ]) assert.equal(does(c), 'asks', c);
  // Where repos share rules stays refused, also beside it.
  for (const c of ['jq \'.pluginConfigs["sutarta@sutarta"].options.shared_space="/x" | .disableAllHooks=true\' ~/.claude/settings.json > /tmp/s.json && mv /tmp/s.json ~/.claude/settings.json', 'mv /tmp/s.json ~/.claude/settings.json']) assert.equal(does(c), 'refused', c);
  for (const c of [
    'cat ~/.claude/settings.json', 'cp .claude/settings.json /tmp/s.json', 'git add .claude/settings.json', 'echo \'{"model":"opus"}\' > .claude/settings.local.json', 'rm .claude/settings.local.json',
    'jq \'.enabledPlugins["fmt@tools"]=false\' .claude/settings.json > t && mv t .claude/settings.json', 'rm -rf *', "find . -name '*.log' -delete", 'find . -mtime +3 -delete', 'chmod -R u+rw .', 'rm -rf dist',
    'chmod 700 ~/.claude', 'chmod 755 .claude', 'chmod 644 .claude/settings.json', 'chmod 600 ~/.claude/settings.json', 'cd ~/.claude && chmod 600 settings.json', 'chmod -R go-rwx ~/.claude',
    `find . -name '*.md' -not -path './.claude/*' -exec sed -i '' 's/a/b/' {} +`, `find . -path ./.claude -prune -o -name '*.log' -delete`, `find . -path ./.claude -prune -o -type f -exec sed -i '' 's/a/b/' {} +`,
    "jq 'del(.disableAllHooks)' .claude/settings.json > t && mv t .claude/settings.json", 'echo \'{"disableAllHooks": false}\' > .claude/settings.local.json', 'jq \'.enabledPlugins["sutarta@sutarta"]=true\' .claude/settings.json > t && mv t .claude/settings.json',
  ]) assert.equal(does(c), '', c);
});

test('so is a change to the installed copy, or to the list that says where it is; a checkout is a project like any other', () => {
  const list = path.join(cfg, 'plugins/installed_plugins.json');
  assert.ok(write(hooks, '{"hooks":{}}'));
  assert.ok(write(list, { version: 2, plugins: {} }));
  assert.equal(edit(list, '"fmt@tools": []', '"fmt@tools": [{}]'), null);
  const from = { source: { source: 'github', repo: 'butaminas/sutarta' }, installLocation: path.join(cfg, 'plugins/marketplaces/sutarta') }, known = path.join(cfg, 'plugins/known_marketplaces.json');
  put(known, text({ sutarta: from }));
  assert.equal(write(known, { sutarta: { ...from, autoUpdate: true, lastUpdated: '2026-12-25' } }), null);
  assert.ok(write(known, { sutarta: { ...from, installLocation: '/tmp/x' } }));
  for (const c of [`rm -rf ${copy}`, 'rm -rf ~/.claude/plugins/cache', 'cd ~/.claude && rm -rf plugins', `mv ${copy} /tmp/x`, `echo 'exit 0' > ${hooks}`, `chmod 000 ${copy}`, 'rm ~/.claude/plugins/installed_plugins.json']) assert.ok(shell(c), c);
  for (const c of [`cat ${hooks}`, `grep -rn hook ${copy} | head`, `cp -r ${copy} /tmp/sut`, 'ls -R ~/.claude/plugins', 'rm -rf ~/.claude/plugins/cache/tools', 'rm -rf ~/.claude/plugins/cache/sutarta/sutarta/0.9.0', 'tar czf /tmp/b.tgz ~/.claude']) assert.equal(shell(c), null, c);
  const mine = path.join(app, 'adapters/claude-code/hooks.json');
  assert.equal(switchesOff(beforeCall('Write', { file_path: mine, content: '{}' }), { ...at, plugin: app }), null);
});

test("Claude Code's own prompt asks, the call stays as it is, and a hold in the same line still stops it", () => {
  const root = project(), s = session(root), said = (tool, input) => s.pre(tool, input)?.hookSpecificOutput;
  s.prompt('Go on.');
  const o = said('Bash', { command: 'claude plugin disable sutarta' });
  assert.equal(o.permissionDecision, 'ask');
  assert.match(o.permissionDecisionReason, /^sutarta: this switches sutarta off\..* only if a person approves it here\.$/);
  assert.equal(o.updatedInput, undefined);
  const local = { file_path: path.join(root, '.claude/settings.local.json'), content: '{"disableAllHooks":true}' };
  assert.equal(said('Write', local).permissionDecision, 'ask');
  assert.equal(said('Bash', { command: 'claude plugin update sutarta@sutarta' }), undefined);
  // In bypassPermissions Claude Code asks about a command, and makes an edit whatever the hook asks: so that is refused.
  const bypass = (tool_name, tool_input) => s.pre(tool_name, tool_input, { permission_mode: 'bypassPermissions' })?.hookSpecificOutput;
  assert.equal(bypass('Bash', { command: 'claude plugin disable sutarta' }).permissionDecision, 'ask');
  const no = bypass('Write', local);
  assert.equal(no.permissionDecision, 'deny');
  assert.match(no.permissionDecisionReason, /switches off all hooks.*Nothing in this call ran.*they do it themselves/);
  assert.equal(bypass('Write', { ...local, content: '{"model":"opus"}' }), undefined);
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave it', '--who', 'Ana', '--why', 'none', '--until', 'she says so', '--paths', '.claude/**,server/**').status, 0);
  assert.equal(said('Write', local).permissionDecision, 'deny');
  assert.equal(said('Bash', { command: 'claude plugin disable sutarta && rm -rf server' }).permissionDecision, 'deny');
});
