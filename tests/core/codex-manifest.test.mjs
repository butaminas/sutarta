// Codex reads .codex-plugin/plugin.json first and falls back to .claude-plugin/plugin.json, whose hooks and
// skills are Claude Code's. Until there is a Codex adapter, this manifest is what makes sutarta do nothing
// there. With no field for a part, Codex looks in a default folder, so those must not exist either.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from '../helpers.mjs';

const manifest = JSON.parse(fs.readFileSync(path.join(REPO, '.codex-plugin/plugin.json'), 'utf8'));

test('installed in Codex, sutarta loads nothing: no hooks, skills, commands, servers or apps', () => {
  assert.equal(manifest.name, 'sutarta');
  assert.match(manifest.description, /Codex isn't supported yet/);
  // Only what describes the plugin: a new field may load something, so it has to be allowed here.
  const describes = ['name', 'version', 'description', 'author', 'homepage', 'repository', 'license'];
  assert.deepEqual(Object.keys(manifest).filter((k) => !describes.includes(k)), []);
  for (const f of ['hooks/hooks.json', 'skills', 'commands', '.mcp.json', '.app.json', 'plugin.json']) {
    assert.ok(!fs.existsSync(path.join(REPO, f)), `Codex loads ${f} by default`);
  }
});
