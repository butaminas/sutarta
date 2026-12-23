// Conventions and decisions: lines in the project's own instruction files, with who said it and when.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { contract, shell, edit, write, quiet, ok, put, add, get } from './drivers.mjs';

const place = (s, text, { kind = 'convention', who = 'me', why = 'none', where = 'all' } = {}) => s.sutarta('place', '--kind', kind, '--text', text, '--who', who, '--why', why, '--where', where);
const HEADING = '## Conventions\n';
const adds = (host, line) => edit(host.mainFile, HEADING, `${HEADING}\n- ${line}\n`);

contract('a remark meant to last is asked about once at the turn\'s end; recording it answers that', (host) => {
  const s = host.session(host.project());
  assert.match(s.says('Thanks. Oh, and Ana and I agreed yesterday: no new axios calls in the UI.').context, /may be meant to outlast the current task/);
  const { sentBack } = s.ends();
  assert.match(sentBack, /a rule meant to outlast this task.*save or skip|save or skip.*a rule meant to outlast this task/);
  assert.match(sentBack, /Not saved: <why>/);
  quiet(s.ends({ again: true }), 'never twice');
  quiet(s.ends(), 'once per turn, whatever the host says');

  s.says('From now on, tests sit next to the code they test.');
  s.did(edit(host.mainFile, 'x', '- Use fetch — Ana, 2026-12-06: audit'));
  quiet(s.ends(), 'recorded, so nothing to ask');

  quiet(s.says('Run the full test suite.'));
  quiet(s.ends());
  quiet(s.says('Why did you do the request that way?'), 'no recorded lines yet');
});

contract('a yes, with or without words of its own, carries an unrecorded remark, once', (host) => {
  for (const yes of ['Yes, go ahead with what you proposed.', 'Yes, go ahead.', 'Yes, save it.']) {
    const s = host.session(host.project());
    s.says('We agreed to stop using axios in the UI.');
    s.ends(); s.ends({ again: true });
    s.says(yes);
    assert.ok(s.ends().sentBack, yes);
    s.ends({ again: true });
    s.says('Yes.');
    quiet(s.ends(), `${yes} and one more yes`);
  }
});

contract('sutarta place and remember mark the turn', (host) => {
  const s = host.session(host.project());
  s.says('We agreed: leave the footer alone until the redesign branch is merged.');
  ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the footer alone', '--who', 'Ana', '--why', 'she is rewriting it', '--until', 'redesign branch merged', '--paths', 'ui/src/components/footer/**'));
  quiet(s.ends());
  s.says('From now on, every API change bumps the revision counter.');
  ok(place(s, 'Every API change bumps the revision counter', { where: 'server' }));
  assert.match(s.ends().sentBack, /sutarta place gave a line for .* that wasn't written/);
});

contract('place gives the exact line and file; written there, it is a rule with who, when and why', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('Ana and I agreed yesterday: commit messages have no scope.');
  const first = ok(place(s, 'Commit messages are Conventional Commits without a scope', { who: 'Ana, me', why: 'shorter subjects' })).stdout;
  assert.ok(first.includes(host.mainFile), first);
  assert.match(first, /the last bullet under "## Conventions"/);
  const line = /^- Commit messages.*$/m.exec(first)[0];
  assert.match(line, /without a scope — Ana and Dev One, \d{4}-\d{2}-\d{2}: shorter subjects$/);
  const it = adds(host, line.slice(2));
  quiet(s.tries(it));
  put(root, host.mainFile, get(root, host.mainFile).replace(it.from, () => it.to));
  s.did(it);
  quiet(s.ends(), 'recorded');
  assert.match(s.sutarta('list').stdout, /Commit messages are Conventional Commits without a scope/);
  assert.match(s.says('Why did you write the commit message that way?').context, /who decided them, the date and the reason/);
  // The opposite, later: the line is replaced, not joined by a second one.
  assert.match(place(s, 'Commit messages are Conventional Commits with a scope', { who: 'Ana' }).stdout, /Line \d+ is an earlier version of this rule\. Replace it/);
  // One about a folder goes in a file of that folder's own.
  const folder = ok(place(s, 'No new axios calls in the UI: use fetch', { kind: 'decision', where: 'ui' })).stdout;
  assert.match(folder, /Create it/);
  assert.doesNotMatch(folder, new RegExp(`(?:^|\\s)${host.mainFile.replace('.', '\\.')}`));
});

contract('guards on an instruction file: secrets, wrong home (once), no name or date, duplicates, the data folder', (host) => {
  const root = host.project();
  const s = host.session(root);
  s.says('From now on, always run the linter.');
  const made = 'ghp_' + 'Zq'.repeat(6) + crypto.randomBytes(12).toString('hex');

  // Secret: firm.
  const sec = adds(host, `The staging token is ${made}`);
  assert.ok(s.tries(sec).refused);
  assert.ok(s.tries(sec).refused, 'still refused the second time');
  // A rule about one folder, in the file for every session: once.
  const folder = adds(host, 'Validate query parameters in server/api/ before using them — Dev One, 2026-12-05');
  assert.match(s.tries(folder).refused, /about one folder \(server\/api\/\)/);
  quiet(s.tries(folder), 'the same edit again goes through');
  // No name and date: once.
  const bare = adds(host, 'Prefer early returns over nested ifs');
  assert.match(s.tries(bare).refused, /no name and date/);
  quiet(s.tries(bare));
  // Near-duplicate: once, and a replace passes.
  const old = '- Commit messages are Conventional Commits without a scope — Dev One, 2026-12-05', now = 'Commit messages are Conventional Commits with a scope like fix(api) — Ana, 2026-12-05';
  add(root, host.mainFile, `${old}\n`);
  assert.match(s.tries(adds(host, now)).refused, /two versions of one rule/);
  quiet(s.tries(edit(host.mainFile, old, `- ${now}`)));
  // No word is taken for a rule that ends, or is for one task or moment: Claude judges that.
  quiet(s.tries(adds(host, 'Uploads go to temporary storage until the virus scan is done — Ana, 2026-12-04')));
  // sutarta's own folder: always.
  assert.ok(s.tries(write(path.join(s.data, 'projects/x/memories/a.md'), 'x')).refused);
  assert.ok(s.tries(shell(`rm -rf ${s.data}/projects`)).refused);
  // .env: the agent may fix it. Ordinary code: fine.
  quiet(s.tries(edit('.env', 'a', `APP_KEY=${made}`)));
  quiet(s.tries(write('server/x.js', 'export const token = process.env.API_TOKEN;\n')));
});

contract('a .env value never lands in code; a shell write of a secret into the instruction file is refused', (host) => {
  const root = host.project();
  const key = 'base64:' + crypto.randomBytes(32).toString('base64');
  put(root, '.env', `APP_KEY=${key}\nPORT=3000\n`);
  const s = host.session(root);
  s.says('Set up the config loader.');
  assert.ok(s.tries(write('server/config.js', `export const key = '${key}';\n`)).refused);
  quiet(s.tries(write('server/config.js', 'export const port = 3000;\n')));
  assert.ok(s.tries(shell(`echo "- key is ${key.slice(7)}" >> ${host.mainFile}`)).refused);
  quiet(s.tries(shell(`echo "- run npm test" >> ${host.mainFile}`)));
});

contract('a secret that reached the instruction file unseen is taken out again, and the person is told', (host) => {
  const root = host.project();
  const s = host.session(root);
  const made = 'ghp_' + 'Qz'.repeat(6) + crypto.randomBytes(12).toString('hex');
  s.says('Run the setup script.');
  add(root, host.mainFile, `- The deploy token is ${made}\n`);
  assert.match(s.did(shell('node scripts/build-ui.mjs')).notice, /took|removed|taken/i);
  assert.ok(!get(root, host.mainFile).includes(made));
});

contract('the why cue appears once there are recorded lines', (host) => {
  const root = host.project();
  put(root, `ui/${host.mainFile}`, '- No new axios calls in the UI — Ana, 2026-12-04: audit\n');
  const s = host.session(root);
  assert.match(s.says('Why did you do the request that way?').context, /who decided them, the date and the reason/);
});

contract('place: a line the person reworded, or one that says the opposite, is shown as a candidate; unrelated lines are not', (host) => {
  const root = host.project();
  add(root, host.mainFile, "\n- UI: we don't use axios for new requests anymore. Use fetch() with authHeaders() instead (agreed with Ben, supply-chain audit).\n- Deploy from main only.\n");
  const s = host.session(root);
  const at = `${host.mainFile.replace('.', '\\.')}:\\d+: "UI: we don't use axios`;
  assert.match(place(s, 'No new axios calls in the UI; new API calls use plain fetch with the token header from apiAuth', { kind: 'decision' }).stdout, new RegExp(`may say the same thing in other words, or the opposite:\\n\\s+${at}`));
  assert.match(place(s, 'New requests in the frontend should go through the shared http client instead of fetch', { kind: 'decision' }).stdout, new RegExp(at));
  assert.doesNotMatch(place(s, 'Playlist names are trimmed before saving', { kind: 'decision' }).stdout, /may say the same/);
});

contract('place: a longer line on the same topic is named as a candidate, never an order to replace it', (host) => {
  const root = host.project();
  add(root, host.mainFile, '\n- Use [Conventional Commits](https://www.conventionalcommits.org/) without a scope for all commit messages (e.g. `fix: …`, `feat:`, `chore:`, `test:`, `refactor:`, `docs:`) — Ana, 2026-12-01\n'
    + '- Any user-visible behaviour change in server/ gets a line in CHANGELOG.md under the Unreleased section; refactors and test-only changes must not get one — Ana, 2026-12-01: noise\n');
  const s = host.session(root);
  const topic = place(s, 'Use Conventional Commits with the area as a scope for all commit messages').stdout;
  assert.match(topic, /may be on the same topic: "Use \[Conventional Commits\]/);
  assert.doesNotMatch(topic, /Replace it/);
  assert.doesNotMatch(place(s, 'Changelog lines go under the Unreleased section').stdout, /Replace it|Also delete/);
});

contract('session start reports instructions that no longer match the code', (host) => {
  const root = host.project();
  const s = host.session(root);
  assert.match(s.first.context, new RegExp(`${host.mainFile.replace('.', '\\.')} line 7: \`npm run dev\` was removed`));
  put(root, host.mainFile, get(root, host.mainFile).replace('Start the dev server with `npm run dev`.', 'Start the server with `npm run serve`.'));
  quiet(s.starts(), 'instructions that are fine: nothing');
});

contract('a rule corrected in place goes through at the first try, by hand or as sutarta place gave it; a near-copy next to it does not', (host) => {
  const old = '- Commit messages are Conventional Commits without a scope — Ana, 2026-12-05', now = '- Commit messages are Conventional Commits with a scope — Ana, 2026-12-06';
  // A session of its own each time: what was refused once goes through after.
  const begin = () => {
    const root = host.project();
    add(root, host.mainFile, `\n${old}\n`);
    const s = host.session(root);
    s.says('Commit messages get a scope now.');
    return s;
  };
  quiet(begin().tries(edit(host.mainFile, old, now)), 'by hand');

  const s = begin();
  const { stdout } = ok(place(s, 'Commit messages are Conventional Commits with a scope'));
  const [, from] = /^old: (.+)$/m.exec(stdout), [, to] = /^new: (.+)$/m.exec(stdout);
  assert.equal(from, old);
  quiet(s.tries(edit(host.mainFile, from, to)), 'as sutarta place gave it');

  assert.match(begin().tries(edit(host.mainFile, old, `${old}\n${now}`)).refused, /two versions of one rule/, 'next to the old line');
  // The old line stands twice and one is replaced: the other is still there.
  const twice = begin();
  add(twice.root, host.mainFile, `\n${old}\n`);
  assert.match(twice.tries(edit(host.mainFile, old, now)).refused, /two versions of one rule/, 'one of two');
});
