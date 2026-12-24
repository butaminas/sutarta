// What a person says with an end ends then, for every kind of rule; and nothing they said is lost without a word.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { KEPT, ONLY_FOR } from '../../core/cli.js';
import { localDate } from '../../core/render.js';
import { KINDS, TEXT_MAX } from '../../core/team.js';
import { tmpdir } from '../helpers.mjs';
import { add, contract, drivers, edit, git, idIn, kept, ok, put, shell } from './drivers.mjs';

// Every kind of rule, how one is saved, and what shows that it is in force: a fresh session in the repo it was
// said in (here), or in another repo of the shared space (there).
const EVERY = {
  hold: { args: ['--paths', 'docs/**'], inForce: ({ here }) => here().tries(edit('docs/CONTRIBUTING.md')).refused },
  task: { args: ['--task', 'cut a release', '--trigger', 'git tag'], inForce: ({ here }) => here().tries(shell('git tag v9')).refused },
  moment: { args: ['--before', 'git commit', '--run', 'npm test'], inForce: ({ here }) => here().tries(shell('git commit -m x')).refused },
  block: { args: ['--run', 'npm run db:fresh', '--start', 'strict'], inForce: ({ here }) => here().tries(shell('npm run db:fresh')).refused },
  note: { args: ['--about', 'login, user session'], onlyShared: true, inForce: ({ there }) => there().says('Fix the login page').context },
  // Lines in the project's own files: no end yet, and an end given for one is refused, not dropped.
  decision: { line: true }, convention: { line: true }, lesson: { line: true },
};
const TEXT = 'Ana wants it this way';
const TODAY = localDate(new Date());

// Two repos, web and api; shared: with a folder both keep rules in.
function repos(host, shared) {
  const folder = tmpdir(), data = tmpdir();
  if (shared) put(folder, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: Object.fromEntries(['web', 'api'].map((n) => [n, { match: [`example.invalid/acme/${n}`] }])) }));
  const [web, api] = ['web', 'api'].map((n) => { const root = host.project(); git(root, 'remote', 'add', 'origin', `https://example.invalid/acme/${n}.git`); return root; });
  const start = (root) => host.session(root, { data, env: shared ? { SUTARTA_SHARED: folder } : {} });
  return { web, here: () => start(web), there: () => start(api), files: () => kept(shared ? folder : data).filter((f) => /memories\/[^/]+\.md$/.test(f.file)) };
}
const save = (s, kind, ...more) => s.sutarta(EVERY[kind].line ? 'place' : 'remember', '--kind', kind, '--text', TEXT, '--who', 'Ana', '--why', 'none', ...(EVERY[kind].args || []), ...more);
// The day passes: its last day moved back, in a new file as an update writes it.
function dayPasses({ files }) {
  for (const { file, text } of files()) { fs.writeFileSync(`${file}.new`, text.replace(`last_day: "${TODAY}"`, 'last_day: "2026-01-01"')); fs.renameSync(`${file}.new`, file); }
}

contract('every kind of rule has its place in this table', () => {
  assert.deepEqual(Object.keys(EVERY).sort(), [...KINDS, 'lesson'].sort(), 'a new kind needs an entry here: how it is saved, and what shows that it is in force');
  assert.deepEqual(Object.keys(EVERY).filter((k) => !EVERY[k].line).sort(), Object.keys(KEPT).sort());
}, { on: drivers.slice(0, 1) });

for (const [kind, { line, onlyShared, inForce }] of Object.entries(EVERY)) {
  if (line) {
    contract(`${kind}: an end is refused with the way to keep one`, (host) => {
      const r = save(repos(host, false).here(), kind, '--until', 'for this week', '--ends', TODAY);
      assert.equal(r.status, 2, r.stdout);
      assert.match(r.stderr, /has no end.*sutarta remember.*--until/);
    });
    continue;
  }
  for (const shared of onlyShared ? [true] : [false, true]) {
    const where = shared ? 'shared' : 'own';
    contract(`${kind}, ${where}: in force until its day is over, listed with it, and gone after`, (host) => {
      const at = repos(host, shared), s = at.here();
      const past = save(s, kind, '--until', 'for this week', '--ends', '2020-01-01');
      assert.equal(past.status, 2, past.stdout);
      assert.match(past.stderr, /already over/);
      assert.equal(at.files().length, 0, 'nothing is saved');

      const r = ok(save(s, kind, '--until', 'for this week', '--ends', TODAY)), id = idIn(r);
      assert.match(r.stdout, new RegExp(`ends by itself after \\w+day ${TODAY}`));
      assert.match(s.sutarta('list').stdout, new RegExp(`${id}.*until: for this week \\(ends by itself after ${TODAY}\\)`));
      assert.match(inForce(at), new RegExp(TEXT));

      dayPasses(at);
      assert.doesNotMatch(s.sutarta('list').stdout, new RegExp(id), 'also before a session has ended it');
      if (onlyShared) assert.doesNotMatch(inForce(at), new RegExp(TEXT), 'also in a repo that starts first');
      at.here();
      assert.doesNotMatch(inForce(at), new RegExp(TEXT));
      assert.match(s.sutarta('list', '--all').stdout, new RegExp(`${id}\\s+${kind} \\(ended\\)`));
      assert.match(at.files()[0].text, /status: "ended"[^]*ended_by: "sutarta"[^]*ended_why: "the day it was for/);
    });
    contract(`${kind}, ${where}: in force until its branch is merged, listed with it, and gone after`, (host) => {
      const at = repos(host, shared), { web } = at;
      git(web, 'switch', '-q', '-c', 'new-login'); add(web, 'docs/CONTRIBUTING.md', '\nmore\n'); git(web, 'commit', '-qam', 'wip'); git(web, 'switch', '-q', 'main');
      const s = at.here(), r = ok(save(s, kind, '--until', 'the new login is merged', '--ends', 'new-login')), id = idIn(r);
      assert.match(r.stdout, /ends by itself once new-login is merged into main/);
      assert.match(s.sutarta('list').stdout, new RegExp(`${id}.*ends when new-login is merged into main`));
      at.there(); // a repo without that branch ends nothing
      assert.match(inForce(at), new RegExp(TEXT));

      git(web, 'merge', '-q', '--no-ff', 'new-login', '-m', 'merge');
      assert.doesNotMatch(s.sutarta('list').stdout, new RegExp(id));
      at.here();
      assert.doesNotMatch(inForce(at), new RegExp(TEXT));
      assert.match(at.files()[0].text, /ended_why: "the branch new-login was merged/);
    });
  }
}

contract('a note is for other repos: without a shared space it is refused, its end or not', (host) => {
  const r = save(repos(host, false).here(), 'note', '--until', 'for this week', '--ends', TODAY);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /isn't in one/);
});

contract('a text that is too long is refused with its length and the limit, and nothing is saved; one that fits is kept whole', (host) => {
  const at = repos(host, true), s = at.here(), long = 'x'.repeat(TEXT_MAX - 5) + ' until';
  for (const args of [['remember', '--kind', 'task', '--task', 'cut a release'], ['place', '--kind', 'convention', '--repos', 'api']]) {
    const r = s.sutarta(...args, '--text', long, '--who', 'Ana', '--why', 'none');
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, new RegExp(`${TEXT_MAX + 1} characters.*at most ${TEXT_MAX}.*Nothing was saved`));
  }
  assert.equal(at.files().length, 0);
  const text = `${'y'.repeat(TEXT_MAX - 5)}\n end`;
  ok(s.sutarta('remember', '--kind', 'task', '--task', 'cut a release', '--text', text, '--who', 'Ana', '--why', 'none'));
  assert.ok(at.files()[0].text.endsWith(`${text.replace('\n ', ' ')}\n`), 'whole, on one line');
  assert.match(s.sutarta('list').stdout, / end$/m);
  assert.match(at.here().first.context, /y… .*\n\(a rule above that is cut with … goes on: read it whole with sutarta list/);
});

contract('an option that a kind does not use is refused with the reason, and nothing is saved', (host) => {
  const at = repos(host, true), s = at.here();
  const value = { start: 'strict', written: 'README.md' };
  for (const kind of Object.keys(KEPT)) for (const [k, { for: kinds }] of Object.entries(ONLY_FOR)) {
    if (kinds.includes(kind)) continue;
    const r = save(s, kind, `--${k}`, value[k] || 'npm test');
    assert.equal(r.status, 2, `${kind} --${k}: ${r.stdout}`);
    assert.match(r.stderr, new RegExp(`--${k} is for .*${kind}.* doesn't use it\\. Nothing was saved`));
  }
  assert.equal(at.files().length, 0);
}, { on: drivers.slice(0, 1) });

contract('what cannot be kept as it was given is refused, never dropped or half saved', (host) => {
  const at = repos(host, true), s = at.here();
  const place = (kind, ...more) => ['place', '--kind', kind, '--text', TEXT, '--why', 'none', ...more];
  const rule = (kind, ...more) => ['remember', '--kind', kind, '--text', TEXT, '--who', 'Ana', '--why', 'none', ...EVERY[kind].args, ...more];
  for (const [args, why] of [
    [['remember', '--kind', 'task', '--text', 'Never', 'run', 'it', '--who', 'Ana', '--why', 'none', '--task', 'x'], /"run it" is in no option/],
    [rule('hold', '--until', 'June', '--paths', 'server/**'), /--paths is given more than once/],
    [rule('hold', '--until', 'June', '--ends', '2099-01-01, 2099-02-01'), /one of each at most/],
    [rule('block', '--written', 'docs/NONE.md'), /--written 'docs\/NONE\.md' is not a file here/],
    [['remember', '--kind', 'block', '--text', TEXT, '--who', 'Ana', '--why', 'none', '--run', 'npm run db:fresh', '--written', 'README.md', '--start', 'watch'], /--start watch would be lost/],
    [rule('note', '--files', `**/${'a'.repeat(200)}.yaml`), /at most 50 globs of at most 200 characters/],
    [rule('task', '--until', 'the <!-- draft --> is done'), /--until holds an HTML comment/],
    [place('convention', '--who', 'Ana', '--where', 'all', '--decline', 'no'), /--decline .*needs --from/],
    [place('lesson', '--who', 'Ana', '--failed', 'npm test'), /names one of them/],
    [place('lesson', '--failed', 'npm test', '--where', 'ui'), /--where would be lost/],
    [place('convention', '--who', 'Ana', '--where', 'ui', '--repos', 'api'), /each repo it is for chooses its own place/],
    [['place', '--from', '20261201-aaaaaaaa', '--who', 'Ben', '--where', 'all'], /--who would be lost/],
  ]) {
    const r = s.personRuns(...args);
    assert.equal(r.status, 2, `${args.join(' ')}: ${r.stdout}`);
    assert.match(r.stderr, why);
    assert.match(r.stderr, /nothing was (?:done|saved)|then stays until/i);
  }
  assert.equal(at.files().length, 0);
  assert.match(repos(host, false).here().sutarta(...rule('task', '--audience', 'shared')).stderr, /no shared space lists this project.*Nothing was saved/);
  // Kept, and what isn't is said; a comma inside quotes parts nothing.
  assert.match(ok(s.sutarta('remember', '--kind', 'note', '--text', TEXT, '--who', 'Ana', '--why', 'none', '--about', 'login, 42')).stdout, /Left out of --about, .*: 42\./);
  ok(s.sutarta('remember', '--kind', 'block', '--text', TEXT, '--who', 'Ana', '--why', 'none', '--run', 'psql -c "drop table a, b", npm run db:fresh'));
  assert.match(at.files().map((f) => f.text).join('\n'), /run: \["psql -c \\"drop table a, b\\"","npm run db:fresh"\]/);
}, { on: drivers.slice(0, 1) });

contract('a rule saved without an end by an earlier version stays as it is', (host) => {
  const at = repos(host, true), s = at.here();
  for (const kind of ['block', 'note']) ok(save(s, kind));
  at.here(); at.there();
  for (const kind of ['block', 'note']) assert.match(EVERY[kind].inForce(at), new RegExp(TEXT));
  for (const { text } of at.files()) assert.doesNotMatch(text, /until|last_day|ended/);
});
