// What a person says with an end ends then, for every kind of rule; and nothing they said is lost without a word.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { KEPT, ONLY_FOR } from '../../core/cli.js';
import { localDate } from '../../core/render.js';
import { KINDS, TEXT_MAX } from '../../core/team.js';
import { add, contract, drivers, edit, git, idIn, ok, put, shell } from './drivers.mjs';
import { tmpdir } from '../helpers.mjs';
import { EVERY, TEXT, TODAY, repos, save } from './kinds.mjs';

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
    contract(`${kind}, ${where}: in force until its tag is there, listed with it, and gone after`, (host) => {
      const at = repos(host, shared), { web } = at;
      git(web, 'tag', 'v1.3.0');
      const s = at.here(), past = save(s, kind, '--until', '1.3 is tagged', '--ends', 'tag v1.3.0');
      assert.equal(past.status, 2, past.stdout);
      assert.match(past.stderr, /already/);
      assert.equal(at.files().length, 0, 'nothing is saved');

      const r = ok(save(s, kind, '--until', '1.4 is tagged', '--ends', 'tag v1.4.0')), id = idIn(r);
      assert.match(r.stdout, /ends by itself once git here has the tag v1\.4\.0 \(its newest: v1\.3\.0\)/);
      assert.match(s.sutarta('list').stdout, new RegExp(`${id}.*ends when the tag v1\\.4\\.0 is there`));
      // Not another one, not a branch of that name, and a repo that isn't the tag's ends nothing.
      for (const t of ['v1.4', 'v1.4.0-rc.1', 'V1.4.0', 'x/v1.4.0']) git(web, 'tag', t);
      git(web, 'branch', 'v1.4.0');
      if (shared) git(at.api, 'tag', 'v1.4.0');
      at.there();
      assert.match(inForce(at), new RegExp(TEXT));

      git(web, 'tag', '-d', 'V1.4.0'); // the same file as v1.4.0 where case doesn't count
      git(web, 'tag', 'v1.4.0');
      assert.doesNotMatch(s.sutarta('list').stdout, new RegExp(id));
      at.here();
      assert.doesNotMatch(inForce(at), new RegExp(TEXT));
      assert.match(at.files()[0].text, /ended_why: "the tag v1\.4\.0 is there/);
      git(web, 'tag', '-d', 'v1.4.0');
      at.here();
      assert.doesNotMatch(inForce(at), new RegExp(TEXT), 'an end is for good');
    });
  }
}

// "Just for today" needs no --ends: what the words name exactly is the end, for every kind.
const plus = (n) => { const d = new Date(`${TODAY}T12:00:00`); d.setDate(d.getDate() + n); return localDate(d); };
const weekday = (n) => new Date(`${plus(n)}T12:00:00`).toLocaleDateString('en', { weekday: 'long' });
const SUNDAY = plus((7 - new Date(`${TODAY}T12:00:00`).getDay()) % 7);
for (const [kind, { line, onlyShared }] of Object.entries(EVERY)) {
  if (line) continue;
  contract(`${kind}: a day named in --until ends it without --ends`, (host) => {
    for (const [until, day] of [['just for today', TODAY], [weekday(3), plus(3)], ['the end of the week', SUNDAY]]) {
      const at = repos(host, !!onlyShared), r = ok(save(at.here(), kind, '--until', until));
      assert.match(r.stdout, new RegExp(`ends by itself after \\w+day ${day}`), until);
      assert.match(at.files()[0].text, new RegExp(`last_day: "${day}"`), until);
    }
  });
  contract(`${kind}: --ends that is not the day --until names is asked about once, before it is saved`, (host) => {
    for (const [until, ends, day] of [['today', 'none', TODAY], [weekday(3), plus(20), plus(3)]]) {
      const at = repos(host, !!onlyShared), s = at.here(), first = save(s, kind, '--until', until, '--ends', ends);
      assert.equal(first.status, 4, first.stdout);
      assert.match(first.stderr, new RegExp(`nothing was saved yet: --until '${until}'.* is --ends ${day}, but --ends ${ends}.*don't ask the person`));
      assert.equal(at.files().length, 0);
      ok(save(s, kind, '--until', until, '--ends', ends));
    }
  });
}
contract('a weekday said on that weekday can mean two days: asked once, and the same again takes the later', (host) => {
  const at = repos(host, false), s = at.here(), first = save(s, 'hold', '--until', weekday(0));
  assert.equal(first.status, 4, first.stdout);
  assert.match(first.stderr, new RegExp(`can mean --ends ${TODAY} or --ends ${plus(7)}`));
  assert.match(ok(save(s, 'hold', '--until', weekday(0))).stdout, new RegExp(`after \\w+day ${plus(7)}`));
  for (const ends of [TODAY, plus(7)]) ok(save(repos(host, false).here(), 'hold', '--until', weekday(0), '--ends', ends));
});
contract('nothing is asked of an end that fits its words, or of words that name no day', (host) => {
  for (const [until, ends] of [['today', TODAY], [weekday(3), plus(3)], ['this week', TODAY], ['the freeze is over', plus(5)], ['Ana says so', 'none'], ['after the demo']]) {
    ok(save(repos(host, false).here(), 'hold', '--until', until, ...(ends ? ['--ends', ends] : [])));
  }
});
contract('an end already over is refused with the day the words name', (host) => {
  const r = save(repos(host, false).here(), 'hold', '--until', 'just for today', '--ends', '2020-01-01');
  assert.equal(r.status, 2);
  assert.match(r.stderr, new RegExp(`already over.*"just for today" is --ends ${TODAY}`));
});
contract('a hold "until today" does not take the place of a longer one without the person', (host) => {
  const at = repos(host, false), s = at.here(), id = idIn(ok(save(s, 'hold')));
  s.says('go on');
  const r = s.tries(shell(`sutarta remember --kind hold --text '${TEXT}' --who Ana --why none --until today --paths 'docs/**' --replaces ${id}`));
  assert.ok(r.refused || r.asks, JSON.stringify(r));
});

// The agent can merge a branch or make a tag itself: what stopped it is then over, and the person hears so from sutarta,
// not only from the agent.
for (const kind of ['hold', 'block']) for (const [how, ends, make] of [
  ['tag', 'tag v1.4.0', (web) => git(web, 'tag', 'v1.4.0')],
  ['branch', 'new-login', (web) => git(web, 'merge', '-q', '--no-ff', 'new-login', '-m', 'merge')],
]) for (const shared of [false, true]) {
  contract(`${kind}, ${shared ? 'shared' : 'own'}: ended by a ${how}, the person is told, once`, (host) => {
    const at = repos(host, shared), { web } = at;
    git(web, 'switch', '-q', '-c', 'new-login'); add(web, 'README.md', '\nmore\n'); git(web, 'commit', '-qam', 'wip'); git(web, 'switch', '-q', 'main');
    const s = at.here(), call = kind === 'hold' ? edit('docs/CONTRIBUTING.md') : shell('npm run db:fresh');
    ok(save(s, kind, '--until', 'that is done', '--ends', ends));
    s.says('go on');
    assert.notEqual(s.tries(call).refused, '');
    make(web);
    if (host.can.includes('helpers')) assert.equal(s.tries(call, 'helper-1').notice, '', 'in a helper it could be missed');
    const r = s.tries(call);
    assert.equal(r.refused, '');
    assert.match(r.notice, new RegExp(`${TEXT}.*(?:tag v1\\.4\\.0 is there|new-login was merged)`));
    assert.equal(s.tries(call).notice, '');
    assert.equal(s.says('and now?').notice, '');
  });
}

contract('a tag made while no person is there: the next session with one tells them', (host) => {
  const root = host.project(), data = tmpdir(), start = (attended) => host.session(root, { data, env: { CLAUDE_CODE_SESSION_ATTENDED: attended } });
  ok(save(start('1'), 'block', '--until', '1.4 is tagged', '--ends', 'tag v1.4.0'));
  const alone = start('0');
  git(root, 'tag', 'v1.4.0');
  assert.deepEqual([alone.says('go on').notice, alone.tries(shell('npm run db:fresh')).refused], ['', '']);
  assert.match(start('1').first.notice, /the block .* is over: the tag v1\.4\.0 is there/);
  assert.doesNotMatch(start('1').first.notice, /is over/);
}, { on: drivers.filter((d) => d.name === 'claude-code') });

for (const shared of [false, true]) contract(`${shared ? 'shared' : 'own'}: a branch deleted without a merge ends nothing, and the person is asked, once`, (host) => {
  const at = repos(host, shared), { web } = at, asks = /branch is gone.*\n.*waiting for new-login.*\nAsk the person, once.*squash-merged/;
  git(web, 'switch', '-q', '-c', 'new-login'); add(web, 'README.md', '\nmore\n'); git(web, 'commit', '-qam', 'wip'); git(web, 'switch', '-q', 'main');
  const id = idIn(ok(save(at.here(), 'hold', '--until', 'the new login is merged', '--ends', 'new-login')));
  assert.doesNotMatch(at.here().first.context, asks);
  git(web, 'branch', '-qD', 'new-login');
  assert.doesNotMatch(at.there().first.context, asks, 'a repo that never had it knows nothing');
  const { first } = at.here();
  assert.match(first.context, asks);
  assert.ok(first.context.includes(`hold ${id}, waiting`));
  assert.doesNotMatch(at.here().first.context, asks);
  assert.match(EVERY.hold.inForce(at), new RegExp(TEXT));
});

// Its commits can be in a clone that never had the branch: from a pull request's ref, or fetched by their id.
contract('a teammate whose clone never had the branch is not told that it is gone; one that had it is asked', (host) => {
  const folder = tmpdir(), web = host.project(), mate = path.join(tmpdir(), 'web'), asks = /branch is gone/;
  put(folder, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
  const at = (root, data) => { git(root, 'remote', 'set-url', 'origin', 'https://example.invalid/acme/web.git'); return () => host.session(root, { data, env: { SUTARTA_SHARED: folder } }); };
  git(web, 'remote', 'add', 'origin', 'x');
  const mine = at(web, tmpdir());
  git(web, 'switch', '-q', '-c', 'new-login'); add(web, 'README.md', '\nmore\n'); git(web, 'commit', '-qam', 'wip'); git(web, 'switch', '-q', 'main');
  ok(save(mine(), 'hold', '--until', 'the new login is merged', '--ends', 'new-login'));
  git(path.dirname(mate), 'clone', '-q', '--single-branch', '-b', 'main', web, mate);
  git(mate, 'fetch', '-q', 'origin', 'new-login');
  const theirs = at(mate, tmpdir());
  const s = theirs();
  assert.doesNotMatch(s.first.context, asks, 'the commits alone are no branch');
  assert.notEqual(s.tries(edit('docs/CONTRIBUTING.md')).refused, '');
  git(mate, 'branch', 'new-login', 'FETCH_HEAD');
  assert.doesNotMatch(theirs().first.context, asks);
  git(mate, 'branch', '-qD', 'new-login');
  assert.match(theirs().first.context, asks);
  assert.doesNotMatch(mine().first.context, asks, 'here it still is');
});

contract('a rule for several repos ends by the tag of the one it was said in', (host) => {
  const at = repos(host, true), s = at.here(), there = () => at.there().tries(edit('docs/CONTRIBUTING.md')).refused;
  const only = ok(save(s, 'hold', '--until', '1.4 is tagged', '--ends', 'tag v1.4.0', '--repos', 'api'));
  assert.match(only.stdout, /v1\.4\.0 is a tag of this repo, which is not one of the repos it applies in, .*it stays until/);
  ok(s.personRuns('end', idIn(only), '--why', 'said again'));
  ok(save(s, 'hold', '--until', '1.4 is tagged', '--ends', 'tag v1.4.0', '--repos', 'all'));
  git(at.api, 'tag', 'v1.4.0');
  assert.notEqual(there(), '', "its own tag of that name isn't meant");
  git(at.web, 'tag', 'v1.4.0');
  at.here();
  assert.equal(there(), '');
});

contract('a tag end is written as one, exactly, and one of a branch or a tag at most', (host) => {
  const at = repos(host, false), s = at.here();
  for (const ends of ['tag', 'tag ', 'tag v1 v2', 'tag a..b', 'tag v1, tag v2', 'tag v1, main', 'v9.9.9']) {
    const r = save(s, 'hold', '--until', 'later', '--ends', ends);
    assert.equal(r.status, 2, `${ends}: ${r.stdout}`);
    assert.match(r.stderr, /'tag <name>'/);
  }
  assert.equal(at.files().length, 0);
  // As git names it in full, or still in its quotes: the tag is meant.
  for (const ends of ['tag refs/tags/v1.4.0', "tag 'v1.4.0'", 'tag "refs/tags/v1.4.0"', 'tag `v1.4.0`']) assert.match(ok(save(repos(host, false).here(), 'moment', '--until', 'later', '--ends', ends)).stdout, /has the tag v1\.4\.0 \(/, ends);
  // Which name it will have is the agent's to settle: words alone name no tag.
  assert.match(ok(save(s, 'task', '--until', 'v1.4.0 is tagged')).stdout, /No day, branch or tag ends it/);
  assert.match(ok(save(s, 'block', '--until', '1.4 or New Year', '--ends', 'tag v1.4.0, 2099-01-01')).stdout, /has the tag v1\.4\.0.* or after 2099-01-01/);
}, { on: drivers.slice(0, 1) });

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

contract('an end one day before the one the words name is asked about once; the same command again keeps it', (host) => {
  const s = host.session(host.project());
  s.says('Nothing new in server/ until jan 8 2099, sales shows it.');
  const hold = (ends) => s.agentRuns(['remember', '--kind', 'hold', '--text', 'Nothing new in server/', '--who', 'me', '--why', 'sales shows it', '--until', 'jan 8 2099', '--ends', ends, '--paths', 'server/**']);
  const early = hold('2099-01-07');
  assert.equal(early.status, 4, early.stdout);
  assert.match(early.stderr, /nothing was saved yet: --until 'jan 8 2099', said on .+, is --ends 2099-01-08, but --ends 2099-01-07 is another day/);
  assert.match(ok(hold('2099-01-07')).stdout, /after Wednesday 2099-01-07/);
});

contract('an end one day early is seen behind more words too, and when it corrects a rule', (host) => {
  const s = host.session(host.project());
  s.says('Nothing new in server/ until jan 8 2099, sales shows it.');
  const hold = (until, ends, ...more) => s.agentRuns(['remember', '--kind', 'hold', '--text', 'Nothing new in server/', '--who', 'me', '--why', 'sales shows it', '--until', until, '--ends', ends, '--paths', 'server/**', ...more]);
  for (const until of ['by jan 8 2099', 'Jan. 8 2099', 'jan 8 2099 (sales demo)', 'jan 8 2099, sales shows it', 'up to jan 8 2099', 'jan 8 2099 inclusive']) {
    const r = hold(until, '2099-01-07');
    assert.equal(r.status, 4, until);
    assert.match(r.stderr, /is --ends 2099-01-08, but --ends 2099-01-07 is another day/, until);
  }
  // A right end, and one whose words may mean another day: not asked about.
  const id = idIn(ok(hold('jan 5 2099, sales shows it', '2099-01-05')));
  // Corrected to a later end, which nobody has to approve: asked. The same command again keeps it.
  assert.match(hold('jan 8 2099', '2099-01-07', '--replaces', id).stderr, /is --ends 2099-01-08, but --ends 2099-01-07 is another day/);
  ok(hold('jan 8 2099', '2099-01-07', '--replaces', id));
});
