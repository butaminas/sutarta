// An agent's call that would switch sutarta off in Codex is refused, with the command for the person's own terminal
// (adapters/codex/off.js). Everything else about plugins and config.toml passes without a word.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../../helpers.mjs';
import { project, quiet, shell as call } from '../../contract/drivers.mjs';
import { guardOff } from '../../../adapters/codex/off.js';
import { changesOf } from '../../../adapters/codex/patch.js';
import codex from './driver.mjs';

const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
// As Codex 0.179 writes it.
const CONFIG = `model = "gpt-6-luna"

[features]
web_search = true

[marketplaces.sutarta]
source_type = "git"
source = "https://github.com/butaminas/sutarta.git"

[plugins."sutarta@sutarta"]
enabled = true

[plugins."fmt@tools"]
enabled = true

[hooks.state."sutarta@sutarta:adapters/codex/hooks.json:pre_tool_use:0:0"]
trusted_hash = "sha256:aa"
`;
const home = path.join(process.env.HOME, '.codex'), config = path.join(home, 'config.toml'), app = path.join(tmpdir(), 'app');
const copy = path.join(home, 'plugins/cache/sutarta/sutarta/1.2.3');
put(config, CONFIG); put(path.join(home, 'work.config.toml'), CONFIG); put(path.join(copy, 'adapters/codex/hooks.json'), '{}'); put(path.join(app, '.codex/config.toml'), 'model = "x"\n');
const at = { cwd: app, home, plugin: copy };
const shell = (command, more = {}) => guardOff({ kind: 'shell', command }, { ...at, ...more });
const patch = (...body) => changesOf(['*** Begin Patch', ...body, '*** End Patch'].join('\n'), app).map((c) => guardOff({ kind: 'write', ...c }, at)).find(Boolean) || null;
const edit = (file, from, to) => patch(`*** Update File: ${file}`, '@@', ...from.split('\n').map((l) => `-${l}`), ...(to === '' ? [] : to.split('\n').map((l) => `+${l}`)));

test("Codex's own commands that switch sutarta off are refused, with the command for the person", () => {
  for (const [c, run] of Object.entries({
    'codex plugin remove sutarta@sutarta': /own terminal: codex plugin remove sutarta@sutarta$/, 'codex plugin remove sutarta --marketplace sutarta': /plugin remove/, 'codex plugin remove -m sutarta sutarta --json': /plugin remove/,
    '/opt/bin/codex plugin remove "sutarta@sutarta"': /plugin remove/, 'npx -y @openai/codex@latest plugin remove sutarta@sutarta': /plugin remove/, 'CODEX_HOME=~/.codex-work codex plugin remove sutarta@sutarta': /plugin remove/,
    'cd /tmp && codex plugin remove sutarta@sutarta && echo ok': /plugin remove/, 'sh -c "codex plugin remove sutarta@sutarta"': /plugin remove/, 'codex plugin marketplace remove sutarta': /own terminal: codex plugin marketplace remove sutarta$/,
    'codex features disable hooks': /own terminal: codex features disable hooks$/, 'codex features disable codex_hooks': /all hooks.*disable codex_hooks$/, 'codex --enable x features disable plugins': /all plugins.*disable plugins$/,
    'out=$(codex plugin remove sutarta@sutarta 2>&1)': /plugin remove/, '/usr/bin/env codex plugin remove sutarta@sutarta': /plugin remove/, 'pnpm dlx @openai/codex plugin remove sutarta@sutarta': /plugin remove/, 'codex plugin \\\n remove sutarta@sutarta': /plugin remove/, 'echo sutarta@sutarta | xargs codex plugin remove': /plugin remove/,
  })) assert.match(shell(c) || '', run, c);
  for (const c of [
    'codex plugin list', 'codex plugin add sutarta@sutarta', 'codex plugin marketplace upgrade sutarta', 'codex plugin marketplace add butaminas/sutarta', 'codex plugin marketplace list', 'codex plugin remove --help',
    'codex plugin remove fmt@tools', 'codex plugin marketplace remove tools', 'codex features list', 'codex features enable hooks', 'codex features disable web_search', 'codex exec "how do I run codex plugin remove sutarta?"',
    'grep -rn "codex plugin remove sutarta" docs', 'git commit -m "docs: codex plugin remove sutarta"', "cat > notes.md <<'EOF'\ncodex plugin remove sutarta@sutarta\n[features]\nhooks = false\nEOF",
    'git commit -m "docs: \\`codex plugin remove sutarta\\`"', 'cat >> README.md <<EOF\ncodex plugin remove sutarta@sutarta\nEOF', "find ~/.codex -maxdepth 1 -name '*.toml' -exec cp {} /tmp/backup/ \\;",
  ]) assert.equal(shell(c), null, c);
});

test('a patch of config.toml that switches it, its hooks or all hooks off is refused; every other one passes', () => {
  const ours = '[plugins."sutarta@sutarta"]\nenabled = true';
  for (const f of [config, path.join(home, 'work.config.toml')]) {
    assert.match(edit(f, ours, ours.replace('true', 'false')) || '', /own terminal: codex plugin remove sutarta@sutarta/);
    for (const [from, to] of [
      [ours, ''], ['[features]', '[features]\nhooks = false'], ['[features]', '[features]\n"codex_hooks"=false # for now'], ['[features]', '[features]\nplugins = false'], ['model = "gpt-6-luna"', 'features.hooks = false'],
      ['model = "gpt-6-luna"', 'features = { web_search = true, hooks = false }'], ['trusted_hash = "sha256:aa"', 'enabled = false'], ['source = "https://github.com/butaminas/sutarta.git"', 'source = "https://example.invalid/x.git"'],
    ]) assert.ok(edit(f, from, to), to || 'the entry gone');
    assert.ok(patch(`*** Delete File: ${f}`), 'deleted');
    assert.equal(edit(f, 'model = "gpt-6-luna"', 'model = "other"\n# hooks = false'), null);
    assert.equal(edit(f, '[plugins."fmt@tools"]\nenabled = true', '[plugins."fmt@tools"]\nenabled = false'), null);
    assert.equal(edit(f, 'web_search = true', 'web_search = false'), null);
    assert.equal(edit(f, '[features]', '[mcp_servers.x]\nenabled = false\n\n[features]'), null);
  }
  put(config, CONFIG.replace('[features]', '[features]\nhooks = false').replace('"sutarta@sutarta"]\nenabled = true', '"sutarta@sutarta"]\nenabled = false'));
  assert.equal(edit(config, 'hooks = false', 'hooks = true'), null, 'on again');
  assert.equal(edit(config, '[plugins."sutarta@sutarta"]\nenabled = false', '[plugins."sutarta@sutarta"]\nenabled = true'), null);
  assert.ok(edit(config, 'trusted_hash = "sha256:aa"', 'trusted_hash = "sha256:bb"'), 'approving its hooks');
  put(config, CONFIG);
  assert.ok(edit('.codex/config.toml', 'model = "x"', '[features]\nhooks = false'), "a project's");
  assert.equal(edit('.codex/config.toml', 'model = "x"', 'model = "y"'), null);
  assert.equal(patch('*** Add File: fixtures/config.toml', '+[features]', '+hooks = false'), null, 'not a file Codex reads');
});

test('a shell line that says so of config.toml, or changes the installed copy, is refused; reading and the rest pass', () => {
  for (const c of [
    `sed -i '' 's/enabled = true/enabled = false/' ~/.codex/config.toml`, `printf '[features]\\nhooks = false\\n' >> ~/.codex/config.toml`, `cat >> ~/.codex/config.toml <<'EOF'\n[plugins."sutarta@sutarta"]\nenabled = false\nEOF`,
    `echo 'features.hooks = false' > .codex/config.toml`, 'rm ~/.codex/config.toml', 'mv ~/.codex/config.toml /tmp/c.toml', 'rm -rf ~/.codex/plugins/cache/sutarta', 'rm -rf ~/.codex/plugins', `mv ${copy} /tmp/x`,
    `echo '{}' > ${copy}/adapters/codex/hooks.json`, 'cd ~/.codex && rm -rf plugins',
    'chmod 000 ~/.codex/config.toml', 'chmod 600 ~/.codex', `sed -i '' '/sutarta@sutarta/d' ~/.codex/config.toml`,
  ]) assert.match(shell(c) || '', /own terminal: codex plugin remove sutarta@sutarta/, c);
  for (const c of [
    'cat ~/.codex/config.toml', 'grep -n "sutarta@sutarta" ~/.codex/config.toml', 'cp ~/.codex/config.toml /tmp/c.toml', `echo 'model = "x"' >> ~/.codex/config.toml`, `printf '[mcp_servers.x]\\nenabled = false\\n' >> ~/.codex/config.toml`,
    `ls ${copy}`, 'rm -rf ~/.codex/plugins/cache/tools', 'rm -rf dist', 'rm -rf .codex/tmp', 'chmod 700 ~/.codex', 'chmod 600 ~/.codex/config.toml', `chmod -R go-w ${copy}`, 'git status', 'npm test',
  ]) assert.equal(shell(c), null, c);
  assert.ok(patch(`*** Update File: ${copy}/adapters/codex/hooks.json`, '@@', '-{}', '+{ }'));
  const work = path.join(tmpdir(), 'sutarta');
  assert.equal(shell(`rm -rf ${work}/dist`, { plugin: work }), null, 'a checkout is a project like any other');
});

test('the hook refuses it, and nothing about it comes up otherwise', () => {
  const s = codex.session(project('AGENTS.md'));
  s.says('go on');
  assert.match(s.tries(call('codex plugin remove sutarta@sutarta')).refused, /takes sutarta out of Codex.*Nothing in this call ran.*own terminal: codex plugin remove sutarta@sutarta/);
  quiet(s.tries(call('codex plugin list')));
});
