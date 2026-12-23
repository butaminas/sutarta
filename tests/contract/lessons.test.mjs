// Lessons: what a failed command taught, once another way of running it worked.
import assert from 'node:assert/strict';
import { contract, shell, edit, quiet, put, add, kept } from './drivers.mjs';

const LESSON = /a lesson for the next session/;
// The person says something, a command fails, another works: what the end of the turn asks.
const turn = (s, text, fails, works, error = 'Exit code 1') => { s.says(text); s.failed(fails, error); for (const c of [works].flat()) s.did(shell(c)); return s.ends(); };

contract('failed, then worked when run differently with no code change: a lesson is asked for once', (host) => {
  const s = host.session(host.project());
  const T = 'node --test server/api/';
  assert.match(turn(s, 'Run the tests for server/api and tell me if anything is broken.', T, ['npm run build:ui', T], 'Exit code 1\nError: pattern build/*: no matching files found').sentBack, LESSON);
  quiet(s.ends({ again: true }));

  // Fixed by editing code: an ordinary bug, no lesson.
  s.says('Run the tests again.');
  s.failed(T, 'Exit code 1\nAssertionError');
  s.did(edit('server/api/checks.js'));
  s.did(shell(T));
  quiet(s.ends());
  s.says('And once more.');
  s.failed(T, 'Exit code 1\nAssertionError');
  s.did(edit('server/api/checks.js'));
  s.did(shell(`npm run build:ui && ${T}`));
  quiet(s.ends(), 'also when another step ran after the edit');

  // Recorded already: nothing to ask.
  s.says('Run just the health test.');
  s.failed('node --test server/health.test.js', 'Exit code 1\nrefusing to run');
  s.did(shell('APP_MODE=test node --test server/health.test.js'));
  s.did(edit(host.mainFile, 'x', '- Run health tests with APP_MODE=test — me, 2026-12-06: refuses otherwise'));
  quiet(s.ends());
});

contract('after a failure: the same command again, a fix in the code or only looking asks nothing; a different command that worked asks to save or skip', (host) => {
  const s = host.session(host.project());
  const T = 'npm test';
  const none = [[T, T], [T, 'npm test 2>&1 | tail -5'], [T, ["sed -i '' 's/a/b/' server/app.js", T]], ['cd ui && npm test', ['cd ui && ls', 'git status']],
    [T, ['npm run build:ui', T], 'Command timed out'], ['npm run serve', T, 'Exit code 143']];
  for (const [fails, works, error] of none) quiet(turn(s, 'Go on.', fails, works, error), `${fails} → ${works}`);
  const asks = [[T, 'npm test -- --test-name-pattern=health'], ['python3 -m pytest tests/a', 'python3 -m pytest tests/b'], ['eslint .', 'npx eslint .', 'Exit code 127\neslint: command not found'],
    ['git push', 'git push -u origin main'], [T, 'npm run build:ui && npm test'], ['node --test server/health.test.js', 'APP_MODE=test node --test server/health.test.js']];
  for (const [fails, works, error] of asks) { assert.match(turn(s, 'Go on.', fails, works, error).sentBack, LESSON, `${fails} → ${works}`); quiet(s.ends({ again: true })); }
  // A failure only its output shows counts too.
  s.says('Make the report.');
  s.did(shell('node scripts/report.mjs; echo "exit: $?"'), 'report: no data file\nexit: 1\n');
  s.did(shell('node scripts/report.mjs --data db'), 'ok');
  assert.match(s.ends().sentBack, /a different one worked: a lesson/);
});

contract("sutarta's own commands are neither a failure nor a fix", (host) => {
  const s = host.session(host.project());
  // A line with a sutarta command in it fails, and the project command alone then works: no lesson.
  quiet(turn(s, 'Do it.', 'sutarta shared status && git push origin main', 'git push origin main'));
  quiet(turn(s, 'Go on.', 'sutarta stats > /tmp/stats.txt', 'mkdir -p /tmp/out && sutarta stats --all > /tmp/out/stats.txt', 'Exit code 2'));
  // The same failure and fix without sutarta still asks.
  assert.match(turn(s, 'And now the build.', 'npm test', 'npm run build && npm test').sentBack, LESSON);
});

contract('a turn that set up or joined a shared space asks nothing about lessons', (host) => {
  const s = host.session(host.project());
  for (const setup of ['sutarta shared use git@github.com:acme/rules.git', 'sutarta shared connect', 'sutarta team connect --team git@github.com:acme/rules.git', 'sutarta shared cover github.com/acme/*']) {
    quiet(turn(s, 'Set up the shared space in a new private GitHub repo.', 'gh repo create acme/rules --private --source .', ['gh repo create acme/rules --private', setup, 'git -C ../rules push -u origin main']), setup);
  }
  // Also when the setup command itself is the one that failed first.
  quiet(turn(s, 'Set up the shared space.', 'sutarta shared use git@github.com:acme/rules.git', ['gh repo create acme/rules --private', 'sutarta shared use git@github.com:acme/rules.git']));
});

contract('place: a lesson from a failure says which command failed, not who', (host) => {
  const root = host.project();
  const s = host.session(root);
  const r = s.sutarta('place', '--kind', 'lesson', '--text', 'Run `npm run build:ui` before `npm test`', '--failed', `cd ${root} && CI=1 ${root}/node_modules/.bin/vitest run`, '--why', 'the server loads ui/build at import');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /— learned when `vitest run` failed, \d{4}-\d{2}-\d{2}: the server loads ui\/build at import/);
  assert.doesNotMatch(r.stdout, /Dev One|CI=1/);
  assert.ok(!r.stdout.includes(root), 'no absolute path in the line');
  // Read back as one of sutarta's lines, and listed with where it came from.
  add(root, host.mainFile, `${/^- Run .*$/m.exec(r.stdout)[0]}\n`);
  assert.match(s.sutarta('list').stdout, /\(learned when `vitest run` failed, \d{4}-/);
  // --failed is only for lessons; a lesson without it still needs --who.
  assert.equal(s.sutarta('place', '--kind', 'decision', '--text', 'Use fetch', '--failed', 'npm test', '--why', 'none', '--where', 'all').status, 2);
  assert.equal(s.sutarta('place', '--kind', 'lesson', '--text', 'Run `make deps` before `make test`', '--why', 'none').status, 2);
});

contract("place: a hand-written line never gets sutarta's ending", (host) => {
  const root = host.project();
  add(root, host.mainFile, '\n- Run the tests with `npm test`.\n');
  const s = host.session(root);
  // The same command as a hand-written line: that line stays, the lesson goes after it.
  s.says('The tests failed until the UI was built; remember that.');
  const lesson = s.sutarta('place', '--kind', 'lesson', '--text', 'Run `npm run build:ui` before `npm test`', '--failed', 'npm test', '--why', 'the server loads ui/build at import').stdout;
  assert.match(lesson, /written by hand: leave it as it is\. Add this line right after it/);
  assert.doesNotMatch(lesson, /Replace it|old: /);
  // The edit it asks for goes through: the duplicate guard doesn't fight a line place printed.
  const line = /^- Run `npm run build:ui`.*$/m.exec(lesson)[0];
  assert.equal(s.tries(edit(host.mainFile, '- Run the tests with `npm test`.', `- Run the tests with \`npm test\`.\n${line}`)).refused, '');
  // A hand-written line reworded or contradicted: its words are edited, no ending added.
  add(root, host.mainFile, "- UI: we don't use axios for new requests anymore. Use fetch() with authHeaders() instead.\n");
  assert.match(s.sutarta('place', '--kind', 'decision', '--text', 'New requests in the frontend should go through the shared http client instead of fetch', '--who', 'me', '--why', 'none', '--where', 'all').stdout, /Never add a `— name, date` ending to a line that has none/);
});

contract('a block, a moment and a lesson whose command carries a .env password glued to a flag are refused', (host) => {
  const root = host.project();
  put(root, '.env', 'DB_PASSWORD=hunter2\n');
  const s = host.session(root);
  const refused = (...args) => assert.equal(s.sutarta(...args, '--why', 'none').status, 3, args.join(' '));
  refused('remember', '--kind', 'block', '--text', 'Never drop the database', '--who', 'me', '--run', 'mysql -uroot -phunter2 -e "drop database app"');
  refused('remember', '--kind', 'moment', '--text', 'Dump the database first', '--who', 'me', '--before', 'git push', '--run', 'mysqldump -uroot -phunter2 app');
  refused('place', '--kind', 'lesson', '--text', 'Start the database before the tests', '--failed', 'mysql -uroot -phunter2 app');
  for (const { file, text } of kept(s.data)) assert.ok(!text.includes('hunter2'), file);
});

contract('SUTARTA_STOP_NUDGE=off: the turn end never sends the agent back', (host) => {
  const root = host.project();
  for (const [env, sent] of [[{}, true], [{ SUTARTA_STOP_NUDGE: 'off' }, false]]) {
    const s = host.session(root, { env });
    assert.equal(!!turn(s, 'Run the tests.', 'npm test', 'npm run build:ui && npm test').sentBack, sent, JSON.stringify(env));
    s.says('From now on we squash merges.');
    assert.equal(!!s.ends().sentBack, sent, JSON.stringify(env));
  }
});

contract('a command whose output says it was removed points at the line that recommends it', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('Get the frontend running.');
  assert.match(s.did(shell('npm run dev'), 'npm run dev has been removed. Use npm run serve instead.\n').context, new RegExp(`${host.mainFile.replace('.', '\\.')} line 7 still recommends it`));
  quiet(s.did(shell('npm run serve'), 'listening on 3000\n'));
});
