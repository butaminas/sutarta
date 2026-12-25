// Claude Code starts the hooks of parallel calls at the same moment: what they all see is told to the person once.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { PLUGIN, tmpdir } from '../../helpers.mjs';
import { project, session, write } from './flow.mjs';

const atOnce = (s, command) => new Promise((done) => {
  const p = spawn('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), 'PreToolUse'], { env: { ...process.env, ...s.env } });
  let out = '';
  p.stdout.on('data', (x) => { out += x; });
  p.on('close', () => done(out));
  p.stdin.end(JSON.stringify({ ...s.base, tool_name: 'Bash', tool_input: { command } }));
});

for (const shared of [false, true]) test(`a block ended by a tag, seen by three hooks at once (${shared ? 'shared' : 'own'})`, async () => {
  for (let i = 0; i < 4; i++) {
    const root = project(), git = (...a) => execFileSync('git', a, { cwd: root, stdio: 'ignore' }), folder = tmpdir();
    git('remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
    write(folder, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
    const s = session(root, tmpdir(), shared ? { SUTARTA_SHARED: folder } : {});
    const r = s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe it', '--who', 'Ana', '--why', 'none', '--run', 'npm run wipe', '--start', 'strict', '--until', '1.4 is tagged', '--ends', 'tag v1.4.0');
    assert.equal(r.status, 0, r.stderr);
    git('tag', 'v1.4.0');
    const said = await Promise.all([1, 2, 3].map(() => atOnce(s, 'npm run wipe')));
    assert.equal(said.join('\n').match(/is over: the tag v1\.4\.0 is there/g)?.length, 1, said.join('\n'));
  }
});
