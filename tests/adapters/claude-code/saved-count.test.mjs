// "asked to save or skip … saved N" counts asks that ended in a kept rule, the same saves "rules
// saved" counts. A memory note or an ended rule is something else, and says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, nudgeOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const TEXT = 'The export has to stay under two seconds, finance runs it live.';

const counting = () => {
  const cfg = tmpdir();
  fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { usage_stats: true } } } }));
  return { CLAUDE_CONFIG_DIR: cfg };
};
const line = (s) => s.sutarta('stats').stdout.split('\n').find((l) => l.includes('asked to save or skip')) || '';

test('a save after the ask counts as saved', () => {
  const root = project();
  const s = session(root, undefined, counting());
  s.prompt(TEXT);
  assert.match(nudgeOf(s.stop()), /save or skip/);
  const r = s.sutarta('remember', '--kind', 'moment', '--text', 'Time the export before a commit', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'make time-export');
  assert.equal(r.status, 0, r.stderr);
  s.post('Bash', { command: 'sutarta remember --kind moment --text x' });
  s.stop(true, 'Saved.');
  assert.match(line(s), /1 \(saved 1, skipped 0\)/);
});

test('a note in Claude\'s own memory is not a saved rule', () => {
  const root = project();
  const s = session(root, undefined, counting());
  s.prompt('The build fails on a clean checkout, look into it.');
  s.fail('npm test', 'Exit code 1');
  s.post('Bash', { command: 'make test' });
  assert.match(nudgeOf(s.stop()), /a lesson for the next session/);
  s.post('Write', { file_path: path.join(path.dirname(s.base.transcript_path), 'memory', 'build.md'), content: 'Run make test.' });
  s.stop(true, 'Noted.');
  assert.match(line(s), /1 \(saved 0, handled without a new rule 1, skipped 0\)/);
});

test('ending a rule after the ask is not a saved rule', () => {
  const root = project();
  const s = session(root, undefined, counting());
  s.prompt('From now on we squash merges.');
  assert.match(nudgeOf(s.stop()), /save or skip/);
  s.post('Bash', { command: 'sutarta end 20260101-aaaaaaaa --why lifted' });
  s.stop(true, 'Ended the old one.');
  assert.match(line(s), /1 \(saved 0, handled without a new rule 1, skipped 0\)/);
});

test('a placed line left unwritten and then skipped is one skip, not also a save', () => {
  const s = session(project(), undefined, counting());
  s.prompt(TEXT);
  assert.match(nudgeOf(s.stop()), /save or skip/);
  assert.equal(s.sutarta('place', '--kind', 'convention', '--text', 'The export stays under two seconds', '--who', 'me', '--why', 'none', '--where', 'all').status, 0);
  s.stop(true, 'Not saved: only for now.');
  assert.match(line(s), /1 \(saved 0, skipped 1\)/);
});
