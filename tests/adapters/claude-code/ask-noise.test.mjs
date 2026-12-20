// Fewer, better asks: no lesson after a harmless failure, a remark skipped twice is left alone, after
// two skips only repeats and clear rules are asked, and usage stats say what raised each ask.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, nudgeOf } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { question, LASTS, NOT_LASTING } from '../../../core/judge.js';

const edit = (root) => ({ file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });
const skip = (s) => s.stop(true, 'Not saved: it was about this change only.');
const EXPORT = 'The export has to stay under two seconds, finance runs it live.';
const EXPORT_AGAIN = 'Again: the export has to stay under two seconds for finance.';
const EXPORT_THIRD = 'The finance export has to stay under two seconds.';

test('failure lesson: looking up paths, or an unrelated command after a failure, asks nothing', () => {
  const root = project();
  const s = session(root);
  const none = [
    ['for f in a b; do ls $f; done', 'git add .'],
    ['for f in a b; do ls $f; done', 'for f in a; do ls $f; done'],
    ['readlink missing', 'npm test'],
    ['realpath missing && basename x', 'npm test'],
    ['[[ -e missing ]]', 'npm test'],
    ['ls a missing', 'node x.js'],
    ['cd ui && ls a missing', 'gh pr view'],
    ['npm run lint', 'git add .'],
    ['npm run lint', 'npm run build'],
    ['make docs', 'git commit -m x'],
  ];
  none.forEach(([failed, worked], i) => {
    s.prompt(`Look at case ${i}.`);
    s.fail(failed, 'Exit code 1');
    s.post('Bash', { command: worked });
    assert.equal(s.stop(), null, `${failed} then ${worked}`);
  });
});

test('failure lesson: the same intent another way still asks', () => {
  const root = project();
  const asks = [
    ['npm test', 'Exit code 1', 'make test'],
    ['python scripts/seed.py', 'Exit code 127\npython: command not found', 'python3 scripts/seed.py'],
    ['pytest tests', 'Exit code 1', 'python -m pytest tests'],
    ['docker-compose up -d', 'Exit code 127\ndocker-compose: command not found', 'docker compose up -d'],
    ['npm run lint', 'Exit code 1', 'git status && git add . && npm run lint -- --fix'],
  ];
  asks.forEach(([failed, error, worked], i) => {
    // A session each, so two skips don't quiet the rest.
    const s = session(root);
    s.prompt(`Try case ${i}.`);
    s.fail(failed, error);
    s.post('Bash', { command: worked });
    assert.match(nudgeOf(s.stop()), /a lesson for the next session/, `${failed} then ${worked}`);
  });
});

test('a remark skipped twice is muted: the same words are never asked again, other words are a new remark', () => {
  const root = project();
  const s = session(root);
  s.prompt(EXPORT);
  assert.match(nudgeOf(s.stop()), /save or skip/);
  skip(s);
  s.prompt(EXPORT_AGAIN);
  assert.match(nudgeOf(s.stop()), /said this before/);
  skip(s);
  s.prompt(EXPORT);
  assert.equal(s.stop(), null);
  const t = session(root, s.data);
  t.prompt(EXPORT);
  assert.equal(t.stop(), null, 'also in a later session');
  t.prompt(EXPORT_THIRD);
  assert.match(nudgeOf(t.stop()), /save or skip/, 'said otherwise, it is asked');
});

test('a skip that says it is already recorded mutes the remark at once', () => {
  const root = project();
  const s = session(root);
  s.prompt(EXPORT);
  assert.match(nudgeOf(s.stop()), /save or skip/);
  s.stop(true, 'Not saved: already recorded in CLAUDE.md.');
  s.prompt(EXPORT);
  assert.equal(s.stop(), null);
  s.prompt(EXPORT_AGAIN);
  assert.match(nudgeOf(s.stop()), /save or skip/, 'other words are a new remark');
});

test('after two skips with nothing saved, only a repeat or clear rule wording is asked', () => {
  const root = project();
  const s = session(root);
  for (const text of [EXPORT, 'The header logo has to stay centered on mobile screens.']) {
    s.prompt(text);
    s.post('Edit', edit(root));
    assert.match(nudgeOf(s.stop()), /save or skip/, text);
    skip(s);
  }
  s.prompt('The invoice totals must match the ledger rows.');
  s.post('Edit', edit(root));
  assert.equal(s.stop(), null, 'weak wording, first time');
  s.prompt('From now on we squash merges.');
  assert.match(nudgeOf(s.stop()), /save or skip/, 'clear rule wording');
  skip(s);
  s.prompt('Again, the invoice totals must match the ledger rows.');
  assert.match(nudgeOf(s.stop()), /said this before|save or skip/, 'a first repeat of the one not asked');
});

test('usage stats say what raised each ask and how many of those were skipped', () => {
  const root = project();
  const cfg = tmpdir();
  fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { usage_stats: true } } } }));
  const s = session(root, undefined, { CLAUDE_CONFIG_DIR: cfg });
  s.prompt(EXPORT);
  assert.match(nudgeOf(s.stop()), /save or skip/);
  skip(s);
  s.prompt(EXPORT_AGAIN);
  assert.match(nudgeOf(s.stop()), /said this before/);
  s.prompt('Run the tests.');
  s.fail('npm test', 'Exit code 1');
  s.post('Bash', { command: 'make test' });
  s.stop();
  const out = s.sutarta('stats').stdout;
  assert.match(out, /asks by what raised them\s+.*background check 1 \(skipped 1\)/);
  assert.match(out, /asks by what raised them\s+.*repeat 1/);
});

test('the judge is told that instructions about the work at hand are not rules', () => {
  const q = question('Open a PR and report back.', []);
  assert.ok(q.includes(LASTS) && q.includes(NOT_LASTING));
  assert.match(NOT_LASTING, /delegate/);
  assert.match(NOT_LASTING, /from now on/);
});

test('muting is by the whole message: one that only starts the same is asked', () => {
  const s = session(project());
  const start = `From now on every release gets a tag. ${'This is about the release process of this shop. '.repeat(12)}`;
  for (let i = 0; i < 2; i++) {
    s.prompt(start);
    assert.notEqual(nudgeOf(s.stop()), '', `asked ${i + 1}`);
    s.stop(true, 'Not saved: not now.');
  }
  s.prompt(start);
  assert.equal(nudgeOf(s.stop()), '', 'the same words are muted');
  s.prompt(`${start} And the tag is signed.`);
  assert.notEqual(nudgeOf(s.stop()), '', 'more written after it is another remark');
});

test('ending a rule keeps nothing: after two skips the session stays quiet', () => {
  const root = project();
  const first = session(root);
  first.prompt('Leave billing alone until Friday.');
  const made = first.sutarta('remember', '--kind', 'hold', '--text', 'Leave billing alone', '--who', 'me', '--why', 'none', '--until', 'end of 2027-06-01', '--paths', 'src/billing/**');
  assert.equal(made.status, 0, made.stderr);
  const id = made.stdout.match(/\d{8}-[0-9a-f]{8}/)[0];
  const s = session(root, first.data);
  const workaround = (n) => {
    s.prompt(`Run the checks, take ${n}.`);
    s.fail('npm test', 'Exit code 1');
    s.post('Bash', { command: 'make test' });
    return s.stop();
  };
  for (const n of [1, 2]) {
    assert.match(nudgeOf(workaround(n)), /a lesson for the next session/);
    skip(s);
  }
  s.prompt('The billing hold is over, end it.');
  const command = `sutarta end ${id} --why 'it is over'`;
  assert.equal(s.sutarta('end', id, '--why', 'it is over').status, 0);
  s.post('Bash', { command });
  assert.equal(s.stop(), null);
  assert.equal(workaround(3), null);
});

test('after two skips, an interrupted draft with clear rule wording is still asked', () => {
  const s = session(project(), undefined, { SUTARTA_JUDGE: 'off' });
  for (const text of ['Remember that the export stays under two seconds.', 'Remember that the report is sent on Fridays.']) {
    s.prompt(text);
    assert.match(nudgeOf(s.stop()), /save or skip/, text);
    skip(s);
  }
  s.prompt('Always sign release tags.');
  s.prompt('Run the tests.');
  assert.match(nudgeOf(s.stop()), /Always sign release tags/);
});

test('muting is by the exact words: other indentation is another remark', () => {
  const s = session(project(), undefined, { SUTARTA_JUDGE: 'off' });
  const rule = (pad) => `Always indent the config like this:\nserver:\n${pad}port: 80`;
  for (let i = 0; i < 2; i++) {
    s.prompt(rule('  '));
    assert.match(nudgeOf(s.stop()), /save or skip/, `asked ${i + 1}`);
    skip(s);
  }
  s.prompt(rule('  '));
  assert.equal(s.stop(), null, 'the same words are muted');
  s.prompt(rule('    '));
  assert.match(nudgeOf(s.stop()), /save or skip/);
});

test('a placed line left unwritten and then skipped is one skip, not also a save', () => {
  const cfg = tmpdir();
  fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { usage_stats: true } } } }));
  const s = session(project(), undefined, { CLAUDE_CONFIG_DIR: cfg, SUTARTA_JUDGE: 'off' });
  s.prompt('Remember that the export stays under two seconds.');
  assert.match(nudgeOf(s.stop()), /save or skip/);
  assert.equal(s.sutarta('place', '--kind', 'convention', '--text', 'The export stays under two seconds', '--who', 'me', '--why', 'none', '--where', 'all').status, 0);
  skip(s);
  assert.match(s.sutarta('stats').stdout, /asked to save or skip\s+1 \(saved 0, skipped 1\)/);
});

test('failure lesson: the same program behind a runner prefix is the same intent', () => {
  const root = project();
  for (const [failed, worked] of [['pytest', 'uv run pytest'], ['eslint .', 'npx eslint .'], ['vitest run', 'bunx vitest run'], ['pytest -q', 'poetry run pytest -q'], ['ruff check', 'python -m ruff check'], ['rspec', 'bundle exec rspec'], ['tsc --noEmit', 'pnpm exec tsc --noEmit'], ['tsc', 'yarn exec tsc']]) {
    const s = session(root);
    s.prompt('Run the checks.');
    s.fail(failed, 'Exit code 1');
    s.post('Bash', { command: worked });
    assert.match(nudgeOf(s.stop()), /a lesson for the next session/, `${failed} then ${worked}`);
  }
  const other = session(root);
  other.prompt('Run the checks.');
  other.fail('uv run pytest', 'Exit code 1');
  other.post('Bash', { command: 'uv run mypy' });
  assert.equal(other.stop(), null, 'another program behind the same prefix');
});
