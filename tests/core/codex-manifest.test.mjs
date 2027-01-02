// Codex reads .codex-plugin/plugin.json first and falls back to .claude-plugin/plugin.json, whose hooks and
// skills are Claude Code's. With no field for a part, Codex looks in a default folder, so those must not exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from '../helpers.mjs';

const json = (f) => JSON.parse(fs.readFileSync(path.join(REPO, f), 'utf8'));
const manifest = json('.codex-plugin/plugin.json');

test('installed in Codex, sutarta loads the Codex hooks and skill, and nothing made for Claude Code', () => {
  assert.equal(manifest.name, 'sutarta');
  assert.match(manifest.description, /^Project memory for Codex/);
  // A new field may load something, so it has to be allowed here.
  const describes = ['name', 'version', 'description', 'author', 'homepage', 'repository', 'license'];
  assert.deepEqual(Object.keys(manifest).filter((k) => !describes.includes(k)), ['skills', 'hooks']);
  assert.deepEqual([manifest.skills, manifest.hooks], ['./adapters/codex/skills/', './adapters/codex/hooks.json']);
  assert.deepEqual(fs.readdirSync(path.join(REPO, manifest.skills)), ['remember']);
  for (const f of ['hooks/hooks.json', 'skills', 'commands', '.mcp.json', '.app.json', 'plugin.json']) {
    assert.ok(!fs.existsSync(path.join(REPO, f)), `Codex loads ${f} by default`);
  }
});

test('the hooks: each event goes to run.sh; only the check before a call stops it when the hook fails', () => {
  const { hooks } = json('adapters/codex/hooks.json');
  assert.deepEqual(Object.keys(hooks).sort(), ['PostToolUse', 'PreToolUse', 'SessionStart', 'Stop', 'SubagentStart', 'UserPromptSubmit']);
  for (const [event, groups] of Object.entries(hooks)) {
    const [{ matcher, hooks: [h] }] = groups;
    assert.equal(h.command, `sh "\${PLUGIN_ROOT}/adapters/codex/run.sh" ${event}`);
    assert.equal(h.onFailure, event === 'PreToolUse' ? 'block' : undefined, event);
    assert.equal(matcher, event.endsWith('ToolUse') ? 'Bash|apply_patch' : undefined);
  }
});
