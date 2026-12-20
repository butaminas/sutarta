// Regression tests for task rules, moment rules, hold notes and sutarta end.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, denied, ctxOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { bashWrites } from '../../../core/rules.js';

const ok = (r) => assert.equal(r.status, 0, r.stderr);

test('task rules match questions and other wordings, not one shared stem', () => {
  const root = project();
  const s = session(root);
  s.prompt('From now on every release gets a changelog check.');
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'Check the changelog before a release', '--who', 'me', '--why', 'we shipped without notes', '--task', 'cutting a release', '--also', 'ship, publish a version, tag a version'));
  for (const p of ['Can you cut release v1.2.0?', 'Ship v1.2.0.', 'Time to publish a new version.']) assert.match(ctxOf(s.prompt(p)), /rule for cutting a release/, p);
  for (const p of ['Fix the cutting-off of long titles in the footer.', 'The released build is slow, profile it.']) assert.doesNotMatch(ctxOf(s.prompt(p)), /rule for cutting a release/, p);
  assert.notEqual(s.sutarta('remember', '--kind', 'task', '--text', 'x', '--who', 'me', '--why', 'y', '--task', 'a the').status, 0);
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'Hotfixes get a changelog line', '--who', 'me', '--why', 'y', '--task', 'hotfix'));
  assert.match(ctxOf(s.prompt('Make a hot fix for the login bug.')), /rule for hotfix/);
});

test('moment rules need a real program, every step of the precondition, && only, and no edit since', () => {
  const root = project();
  const s = session(root);
  s.prompt('Always lint and test before committing.');
  assert.notEqual(s.sutarta('remember', '--kind', 'moment', '--text', 'Lint first', '--who', 'me', '--why', 'y', '--before', 'any commit', '--run', 'npm test').status, 0);
  ok(s.sutarta('remember', '--kind', 'moment', '--text', 'Lint and test before every commit', '--who', 'me', '--why', 'CI is slow to tell us', '--before', 'git commit', '--run', 'npm run build:ui && npm test'));
  s.prompt('Commit it.');
  s.post('Bash', { command: 'npm run build:ui' });
  assert.ok(denied(s.pre('Bash', { command: 'git commit -m x' })), 'only half the precondition ran');
  s.post('Bash', { command: 'npm test' });
  assert.equal(s.pre('Bash', { command: 'git commit -m x' }), null, 'both ran');
  s.post('Edit', { file_path: path.join(root, 'server/app.js') });
  s.prompt('Commit again.');
  assert.ok(denied(s.pre('Bash', { command: 'git commit -m y' })), 'an edit since');
  s.prompt('And again.');
  assert.ok(denied(s.pre('Bash', { command: 'npm run build:ui && npm test; git commit -m z' })), '; is not &&');
  assert.equal(s.pre('Bash', { command: 'npm run -s build:ui && npm test && git commit -m z' }), null);
  assert.equal(s.pre('Bash', { command: 'git commit --dry-run' }), null);
});

test('listing tags is not cutting a release', () => {
  const root = project();
  const s = session(root);
  s.prompt('Releases need a changelog check.');
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'Check the changelog before a release', '--who', 'me', '--why', 'y', '--task', 'cutting a release', '--trigger', 'git tag'));
  const s2 = session(root, s.data);
  s2.prompt('Look around.');
  for (const c of ['git tag -l', 'git tag --list "v*"', 'git tag -d v0.9', 'git tag --contains HEAD']) assert.equal(s2.pre('Bash', { command: c }), null, c);
  assert.ok(denied(s2.pre('Bash', { command: 'git tag v1.2.0' })));
});

test('ending a rule is not approved silently', () => {
  const root = project();
  const s = session(root);
  s.prompt('Hands off docs.');
  const r = s.sutarta('remember', '--kind', 'hold', '--text', 'Leave docs alone', '--who', 'me', '--why', 'y', '--until', 'end of today', '--paths', 'docs/**');
  ok(r);
  const id = r.stdout.match(/\d{8}-[0-9a-f]{8}/)[0];
  s.prompt('Fix the typo in docs/api.md.');
  assert.equal(s.pre('Bash', { command: `sutarta end ${id} --why 'needed to fix the typo'` })?.hookSpecificOutput?.permissionDecision, 'ask');
  assert.equal(s.pre('Bash', { command: 'sutarta list' })?.hookSpecificOutput?.permissionDecision, 'allow');
});

test('hold notes only on words that name the held path', () => {
  const root = project();
  const s = session(root);
  s.prompt('Hands off the footer and package.json.');
  ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the footer', '--who', 'me', '--why', 'y', '--until', 'end of today', '--paths', 'ui/src/components/footer/**'));
  ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave package.json', '--who', 'me', '--why', 'y', '--until', 'end of today', '--paths', 'package.json'));
  for (const p of ['Add a new component for the page header.', 'Rename the Button component props.', 'Parse the JSON response in server/api/checks.js.']) assert.doesNotMatch(ctxOf(s.prompt(p)), /on hold/, p);
  assert.match(ctxOf(s.prompt('Change the footer text.')), /footer.* is on hold/);
  assert.match(ctxOf(s.prompt('Add a script to package.json.')), /package\.json is on hold/);
});

test('a listing never uses up a task rule\'s reminder, however it is spelled or chained', () => {
  const data = tmpdir(), root = project();
  const s = session(root, data);
  s.prompt('every release gets a changelog line');
  s.sutarta('remember', '--kind', 'task', '--text', 'A release gets a changelog line', '--who', 'me', '--why', 'none', '--task', 'cutting a release', '--trigger', 'git tag');
  const t = session(root, data);
  t.prompt('Carry on.');
  for (const command of ['git tag -l', 'git tag --sort=-v:refname', 'git tag --sort version:refname', 'git tag -n5']) assert.equal(t.pre('Bash', { command }), null, command);
  assert.ok(denied(t.pre('Bash', { command: 'git tag' })), 'the trigger as written');
  assert.equal(t.pre('Bash', { command: 'git tag' }), null, 'once');
  assert.ok(denied(t.pre('Bash', { command: 'git tag -l && git tag v1.0.0' })), 'the tag behind a listing');
  assert.equal(t.pre('Bash', { command: 'git tag v1.0.0' }), null, 'once');
});

