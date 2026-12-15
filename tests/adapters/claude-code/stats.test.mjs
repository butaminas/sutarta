// sutarta stats: what sutarta did in a project, counted on this machine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session } from './flow.mjs';

const edit = (root) => ({ file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });

test('stats: rules saved, decisions asked and skipped, blocks hit, holds ended, asks waved off', () => {
  const root = project();
  const s = session(root);
  assert.match(s.sutarta('stats').stdout, /rules saved\s+0/);
  // Asked, and skipped.
  s.prompt('The export has to stay under two seconds, finance runs it live.');
  s.post('Edit', edit(root));
  assert.equal(s.stop()?.decision, 'block');
  s.stop(true, 'Not saved: it was about this change only.');
  // A block, held back once, then hit.
  const b = s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the local database', '--who', 'me', '--why', 'test data', '--run', 'npm run db:fresh');
  assert.equal(b.status, 0, b.stderr);
  s.prompt('Run db:fresh.');
  s.pre('Bash', { command: 'npm run db:fresh' });
  s.post('Bash', { command: 'npm run db:fresh' });
  s.prompt('Again.');
  s.pre('Bash', { command: 'npm run db:fresh' });
  // A hold, then ended.
  const h = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the ui alone', '--who', 'me', '--why', 'freeze', '--until', '2099-01-01', '--paths', 'ui/**');
  assert.equal(h.status, 0, h.stderr);
  const id = /Recorded hold (\S+)/.exec(h.stdout)?.[1] || '';
  assert.equal(s.sutarta('end', id, '--why', 'freeze over').status, 0);
  const out = s.sutarta('stats').stdout;
  assert.match(out, /counted on this machine, never sent/);
  assert.match(out, /rules saved\s+2\n/);
  assert.match(out, /asked to save or skip\s+1  \(skipped: 1\)/);
  assert.match(out, /blocks hit\s+1  \(and held back once: 1\)/);
  assert.match(out, /holds ended\s+1\n/);
  assert.match(out, /asks you waved off\s+0/);
});

test('a rule placed and then written counts once', () => {
  const root = project();
  const s = session(root);
  s.prompt('We agreed: tests sit next to the code, they get forgotten otherwise.');
  const out = s.sutarta('place', '--kind', 'convention', '--text', 'Tests sit next to the code', '--who', 'me', '--why', 'they get forgotten otherwise', '--where', 'all').stdout;
  const line = /^- Tests sit next to the code.*$/m.exec(out)?.[0];
  assert.ok(line, out);
  const file = path.join(root, 'CLAUDE.md');
  fs.appendFileSync(file, `\n${line}\n`);
  s.post('Edit', { file_path: file, old_string: '', new_string: line });
  assert.match(s.sutarta('stats').stdout, /rules saved\s+1\n/);
});

test('a placed rule written through the shell counts too', () => {
  const root = project();
  const s = session(root);
  s.prompt('We agreed: prices are kept in cents everywhere, rounding broke the totals.');
  const out = s.sutarta('place', '--kind', 'convention', '--text', 'Prices are kept in cents everywhere', '--who', 'me', '--why', 'rounding broke the totals', '--where', 'all').stdout;
  const line = /^- Prices are kept in cents.*$/m.exec(out)?.[0];
  assert.ok(line, out);
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), `\n${line}\n`);
  s.post('Bash', { command: `printf '%s\\n' '${line}' >> CLAUDE.md` });
  assert.match(s.sutarta('stats').stdout, /rules saved\s+1\n/);
});
