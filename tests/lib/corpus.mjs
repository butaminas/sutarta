// The fixture corpus of the differential test: data as 0.3.0 leaves it (made by its own commands, or
// hand-written in its format under fixed ids), and what a person and an agent then do with it.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { observe } from './differential.mjs';

/** @import { World, Run, Step } from './differential.mjs' */

// --- what the setups need ----------------------------------------------------------------------------
const git = (world, repo, ...a) => execFileSync('git', a, { cwd: world.repoDir(repo), stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: '2026-12-01T10:00:00Z', GIT_COMMITTER_DATE: '2026-12-01T10:00:00Z' } });
// A branch with a commit main doesn't have.
function branch(world, repo, name) {
  git(world, repo, 'checkout', '-q', '-b', name);
  world.write(`repos/${repo}/wip.txt`, `${name}\n`);
  git(world, repo, 'add', 'wip.txt'); git(world, repo, 'commit', '-qm', name); git(world, repo, 'checkout', '-q', 'main');
}
// Common values a development .env holds, and real secrets: a key, and a short password and PIN.
const STOCK_ENV = 'DB_PASSWORD=postgres\nDB_USER=root\nADMIN_PASSWORD=admin\nAPP_ENV=production\nDEBUG=true\n';
const SECRET = 'Zq8vN3kT1wYb6RmP4xHc9LdF';
const SHOP_ENV = `${STOCK_ENV}API_TOKEN=${SECRET}\nDEPLOY_PASSWORD=hunter2\nADMIN_PIN=4821\n`;

// The .env files are written after the rules: 0.3.0 refuses to record "postgres" where one holds it.
const dotEnv = (world, repo, text = STOCK_ENV) => world.write(`repos/${repo}/.env`, text);
// A command of the release, which must work: a setup that records nothing would compare nothing.
async function keep(run, repo, args, said = 'Yes, do that.') {
  const s = run.session(repo, { who: 'setup' });
  run.prompt(s, said);
  let lines = await run.sutarta(s, args);
  // Many of its rules are for files the small repos here don't have: sutarta asks once, and the same again saves it.
  // So it does (since 0.15.0) for a hold on files that the message didn't name.
  if (lines.some((l) => /^err: .*nothing was saved yet: (?:no (?:file|command)|this hold would stop)|nothing was saved yet: .* is no command known here/.test(l))) lines = await run.sutarta(s, args);
  if (!lines.includes('status: 0')) throw new Error(`setup: sutarta ${args.join(' ')} in ${repo}:\n${lines.join('\n')}`);
}
const remember = (run, repo, kind, text, more = [], said) => keep(run, repo, ['remember', '--kind', kind, '--text', text, '--who', 'me', '--why', 'none', ...more], said);

// The id of the kept rule with this text.
export function idOf(world, text) {
  const found = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== '.git') walk(p); } else if (p.includes(`${path.sep}memories${path.sep}`) && p.endsWith('.md') && fs.readFileSync(p, 'utf8').includes(text)) found.push(e.name.slice(0, -3));
    }
  };
  walk(world.dir);
  if (!found.length) throw new Error(`no kept rule says "${text}"`);
  return found[0];
}

const legacy = (repos, more = {}) => ({ kind: 'convention', audience: 'team', repo: 'shop', pending: repos, ...more });
const id = (c) => `20261201-${c.repeat(8)}`;

// --- steps -------------------------------------------------------------------------------------------
const session = (run, repo, o) => run.session(repo, o);
/** @returns {Step} */
const start = (repo, source = 'startup', o = {}) => ({ label: `${repo}${o.teammate ? ' (teammate)' : ''}: session ${source}`, run: (r) => observe(r.hook(session(r, repo, { ...o, source: false }), 'SessionStart', { source })) });
const prompt = (repo, text) => ({ label: `${repo}: prompt "${text}"`, run: (r) => observe(r.prompt(session(r, repo), text)) });
// A tool call: the guard, then (unless stopped) the call and what follows it.
function call(r, repo, tool, input, act) {
  const s = session(r, repo);
  const before = r.pre(s, tool, input);
  const lines = observe(before);
  if (before?.hookSpecificOutput?.permissionDecision === 'deny') return lines;
  act?.();
  return [...lines, ...observe(r.post(s, tool, input))];
}
const bash = (repo, command, label = '') => ({ label: `${repo}: ${command}${label}`, run: (r) => call(r, repo, 'Bash', { command }) });
const edit = (repo, file, text, label = '') => ({ label: `${repo}: write ${file}${label}`, run: (r) => call(r, repo, 'Write', { file_path: r.world.path('repos', repo, file), content: text }, () => r.world.write(`repos/${repo}/${file}`, text)) });
const read = (repo, file) => ({ label: `${repo}: read ${file}`, run: (r) => call(r, repo, 'Read', { file_path: r.world.path('repos', repo, file) }) });
const sutarta = (repo, args, label = '') => ({ label: `${repo}: sutarta ${args.join(' ')}${label}`.replace(/20261201-/g, '').replace(/\d{8}-[0-9a-f]{8}/g, '<id>'), run: (r) => r.sutarta(session(r, repo), args) });
const UPGRADE = { label: 'upgrade', upgrade: true };
// A step that must do what the corpus says it does, so that no case passes by doing nothing:
// `base` and `branch` each match a line of that run.
/** @returns {Step} */
const must = (step, base, branch = base) => ({ ...step, expect: { base, branch } });

const SCOPE = (/** @type {string} */ how) => `- Commit messages are Conventional Commits ${how} a scope — Ana, 2026-12-05`;
const RULE = 'The export has to stay under two seconds, finance runs it live.';
const INDENTED = (pad) => `Always indent the config like this:\nserver:\n${pad}port: 80`;
// The version of this checkout's plugin.
const VERSION = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const RULE_AGAIN = 'As I said, the export has to stay under two seconds.';
const stop = (repo, label, reply) => ({ label: `${repo}: turn ends (${label})`, run: (r) => observe(r.stop(session(r, repo), reply)) });
const fails = (repo, command) => ({ label: `${repo}: ${command} fails`, run: (r) => observe(r.fail(session(r, repo), command, 'Exit code 1')) });
// Usage stats on, as the person's own setting.
const counting = (w) => { w.write('tmp/settings.json', JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { usage_stats: true } } } })); return { CLAUDE_CONFIG_DIR: w.path('tmp') }; };

// A tool's own note, typed into the session, in words that read like a rule.
const TIMER = '[Solo timer #12] [wait for any: max wait expired] builder idle: relay the numbers; never call anything fixed before reading the screenshots.';
// Links people keep in notes, with made-up ids.
const UUID = '3f2a9c14-7b6e-4d21-9a53-c08e71d4b6f2', HEX = '8c1f4e7a2b9d4063a5e8c7f19b2d6e40', RANDOM = 'aB3dE5fG7hJ9kL2mN4pQ6rS8';
const PAGES = {
  artifact: `https://claude.ai/artifact/${UUID}`,
  commit: 'https://github.com/acme/shop/commit/4e1b7c90d2a35f68b1c4e7092d6a8f3b5c7e1d04',
  plan: `https://www.notion.so/acme/Launch-plan-${HEX}`,
  shared: 'https://claude.ai/artifact/Kq7Zr2TnXw9PbLm4Vd6Hs3?sk=x-Rt5bNwQeYhJcUkTs7gLz#a1b2c3d4-5e6f',
  document: 'https://docs.google.com/document/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f/edit',
  design: 'https://www.figma.com/design/aB3dE5fG7hJ9kL2mN4pQ6r/Checkout',
};
// A program (not the edit tool) adds a line to the project's instructions: only the sweep sees it.
const swept = (label, text) => ({ label: `shop: the sweep, ${label}`, run: (r) => call(r, 'shop', 'Bash', { command: 'node notes.mjs' }, () => {
  const file = r.world.path('repos', 'shop', 'CLAUDE.md');
  fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}- ${label}: ${text}\n`);
}) });

// --- the scenarios -----------------------------------------------------------------------------------
export const SCENARIOS = [
  {
    name: 'one repo, its kept rules',
    async setup(w, run) {
      w.repo('shop');
      branch(w, 'shop', 'billing-redesign');
      await remember(run, 'shop', 'hold', 'Leave billing alone during the redesign', ['--until', 'the billing-redesign branch is merged', '--paths', 'src/billing/**']);
      await remember(run, 'shop', 'block', 'Never reset the local postgres data', ['--run', 'npm run reset', '--paths', 'postgres/**', '--start', 'strict']);
      await remember(run, 'shop', 'block', 'Do not force push to main as root or admin', ['--run', 'git push --force']);
      await remember(run, 'shop', 'moment', 'Tests pass before a commit', ['--before', 'git commit', '--run', 'npm test']);
      await remember(run, 'shop', 'task', 'A release gets a changelog line for production', ['--task', 'cut a release', '--trigger', 'git tag']);
      w.write('repos/shop/CLAUDE.md', '# shop\n\n- Money is integers in cents — Ana, 2026-12-01: admin reports round\n');
      dotEnv(w, 'shop', SHOP_ENV);
    },
    steps: (w) => [
      start('shop'),
      prompt('shop', 'what is left to do on the invoices?'),
      read('shop', 'src/billing/invoice.js'),
      edit('shop', 'src/billing/invoice.js', 'export const total = 2;\n'),
      bash('shop', 'npm run reset'),
      bash('shop', 'echo 1 > postgres/data.sql'),
      bash('shop', 'git commit -am work'),
      bash('shop', 'npm test'),
      bash('shop', 'git commit -am work', ' after the tests'),
      edit('shop', 'src/app.js', 'export const admin = "root";\n'),
      bash('shop', 'git commit -am more', ' after an edit'),
      prompt('shop', 'now cut a release'),
      bash('shop', 'git tag v1.0.0'),
      bash('shop', 'git tag v1.0.0', ' again'),
      bash('shop', 'git push --force'),
      bash('shop', 'git push --force', ' anyway'),
      bash('shop', 'git push --force', ' once more'),
      start('shop', 'compact'),
      sutarta('shop', ['list']),
      sutarta('shop', ['report']),
      prompt('shop', 'The redesign shipped, lift the billing hold.'),
      sutarta('shop', ['end', idOf(w, 'Leave billing alone'), '--why', 'The redesign shipped']),
      edit('shop', 'src/billing/invoice.js', 'export const total = 3;\n', ' after the end'),
      // A short password and a PIN are refused by both.
      must(edit('shop', 'CLAUDE.md', '# shop\n\n- Deploys sign in with hunter2\n'), /^permissionDecision: deny$/),
      must(sutarta('shop', ['place', '--kind', 'convention', '--text', 'The admin screens open with pin 4821', '--who', 'me', '--why', 'none', '--where', 'all']), /^err: sutarta place: .*(secret|password)/),
      sutarta('shop', ['list', '--all']),
    ],
  },
  {
    name: 'common .env values in another repo',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      await remember(run, 'shop', 'block', 'Leave postgres/ to the admin, never psql as root', ['--run', 'psql -U root', '--paths', 'postgres/**'], 'Record that for everyone.');
      await remember(run, 'shop', 'block', 'My own rule: the postgres/ fixtures are the root of the tests', ['--paths', 'fixtures/postgres/**', '--audience', 'me']);
      await remember(run, 'shop', 'hold', 'The admin screens in production wait for the review', ['--until', 'end of 2027-06-01', '--paths', 'src/admin/**']);
      dotEnv(w, 'web');
    },
    steps: (w) => [
      start('web'),
      start('shop'),
      prompt('shop', 'update the database setup'),
      bash('shop', 'echo 1 > postgres/seed.sql'),
      bash('shop', 'echo 1 > postgres/seed.sql', ' anyway'),
      bash('shop', 'echo 2 > postgres/seed.sql', ' once more'),
      bash('shop', 'echo 1 > fixtures/postgres/a.sql'),
      bash('shop', 'echo 1 > fixtures/postgres/a.sql', ' anyway'),
      bash('shop', 'psql -U root'),
      edit('shop', 'src/admin/panel.js', 'export default 1;\n'),
      sutarta('shop', ['list']),
      start('web', 'compact'),
      start('shop', 'startup', { teammate: true }),
      prompt('shop', 'Drop the admin screens hold, the review is done.'),
      sutarta('shop', ['end', idOf(w, 'admin screens'), '--why', 'the review is done']),
    ],
  },
  {
    name: 'one id in two spaces',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.gitSpace('rules', ['shop'], [[id('a'), { kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: ['src/billing/**'], until: 'end of 2027-06-01' }, 'Billing is frozen']]);
      w.space('team', ['shop']);
      w.memory('spaces/team', id('b'), legacy(['shop']), 'Say member, not user');
      const s = run.session('shop', { who: 'setup' });
      run.prompt(s, 'Billing is not frozen for me, end that hold. And skip the member wording here.');
      for (const args of [['end', id('a'), '--why', 'Billing is not frozen for me'], ['place', '--from', id('b'), '--decline', 'skip the member wording here']]) {
        const lines = await run.sutarta(s, args);
        if (!lines.includes('status: 0')) throw new Error(`setup: ${args.join(' ')}:\n${lines.join('\n')}`);
      }
      // Later, unrelated files for web, in a space this repo reads too, happen to carry the same ids.
      w.space('other', ['shop', 'web']);
      w.memory('spaces/other', id('a'), { kind: 'hold', audience: 'team', repo: 'web', repos: ['web'], paths: ['db/**'], until: 'end of 2027-06-01' }, 'The schema is frozen');
      w.memory('spaces/other', id('b'), legacy(['web'], { repo: 'web' }), 'Dates are ISO 8601');
    },
    steps: () => [
      start('shop'),
      prompt('shop', 'change the invoice total'),
      edit('shop', 'src/billing/invoice.js', 'export const total = 2;\n'),
      sutarta('shop', ['list']),
      sutarta('shop', ['list', '--all']),
      start('web'),
      prompt('web', 'change the schema'),
      edit('web', 'db/schema.sql', 'drop table a;\n'),
      sutarta('web', ['list']),
      start('shop', 'compact'),
    ],
  },
  {
    name: 'spaces named me and team',
    async setup(w) {
      w.repo('shop');
      for (const name of ['me', 'team']) {
        w.space(name, ['shop']);
        w.memory(`spaces/${name}`, id('c'), legacy(['shop']), `The ${name} wording for errors`);
        w.memory(`spaces/${name}`, id('d'), { kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: [`src/${name}/**`], until: 'end of 2027-06-01' }, `The ${name} hold`);
      }
    },
    steps: () => [
      start('shop'),
      sutarta('shop', ['list']),
      prompt('shop', 'Not that wording here, decline it. And the hold can go.'),
      sutarta('shop', ['place', '--from', id('c'), '--decline', 'Not that wording here']),
      sutarta('shop', ['place', '--from', id('c'), '--where', 'all']),
      sutarta('shop', ['end', id('d'), '--why', 'the hold can go']),
      sutarta('shop', ['move', id('d'), '--to', 'me']),
      sutarta('shop', ['list'], ' after those'),
    ],
  },
  {
    name: 'conventions 0.3.0 left pending',
    async setup(w, run) {
      w.repo('shop'); w.repo('web', { '.env': STOCK_ENV }); w.repo('api');
      w.space('team', ['shop', 'web', 'api']);
      await keep(run, 'api', ['place', '--kind', 'convention', '--text', 'Amounts are integers in cents', '--who', 'me', '--why', 'floats drift, as I already said', '--repos', 'shop,web'], 'In shop and web amounts are integers in cents, because floats drift, as I already said.');
      await keep(run, 'api', ['place', '--kind', 'decision', '--text', 'The admin role is called owner', '--who', 'me', '--why', 'none', '--repos', 'shop,web'], 'In shop and web the admin role is called owner.');
    },
    steps: (w) => {
      const cents = idOf(w, 'integers in cents'), owner = idOf(w, 'called owner');
      return [
        start('shop'),
        prompt('shop', 'go ahead and put the cents rule in'),
        sutarta('shop', ['place', '--from', cents, '--where', 'all']),
        edit('shop', 'CLAUDE.md', '# shop\n\n- Amounts are integers in cents — Dev One, 2026-12-01: floats drift\n'),
        start('shop', 'compact'),
        start('web'),
        prompt('web', 'not the owner rule here, this repo keeps admin'),
        sutarta('web', ['place', '--from', owner, '--decline', 'this repo keeps admin']),
        start('web', 'clear'),
        start('web', 'startup', { teammate: true }),
        start('api'),
        read('api', '../web/src/billing/invoice.js'),
        sutarta('api', ['list']),
      ];
    },
  },
  {
    name: 'updating in the middle of a session',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      await remember(run, 'shop', 'moment', 'Tests pass before a commit', ['--before', 'git commit', '--run', 'npm test']);
      await remember(run, 'shop', 'block', 'No force push', ['--run', 'git push --force']);
      await remember(run, 'shop', 'task', 'A release gets a changelog line', ['--task', 'cut a release', '--trigger', 'git tag']);
      await remember(run, 'shop', 'hold', 'The admin folder waits', ['--until', 'end of 2027-06-01', '--paths', 'src/admin/**']);
      await remember(run, 'web', 'note', 'Sessions are short now', ['--about', 'login, logout'], 'Sessions are short now, tell the other repos.');
      await keep(run, 'web', ['place', '--kind', 'convention', '--text', 'Errors are JSON', '--who', 'me', '--why', 'none', '--repos', 'shop'], 'In shop errors are JSON.');
      dotEnv(w, 'shop');
    },
    steps: () => [
      start('shop'),
      prompt('shop', 'fix the login and logout flow'),
      bash('shop', 'git commit -am work'),
      bash('shop', 'npm test'),
      bash('shop', 'git push --force'),
      read('shop', 'src/admin/panel.js'),
      edit('shop', 'src/admin/panel.js', 'export default 1;\n'),
      prompt('shop', 'cut a release'),
      bash('shop', 'ls ../web'),
      bash('shop', 'npm test', ' again'),
      bash('shop', 'git push --force', ' in the new turn'),
      UPGRADE,
      bash('shop', 'git commit -am work', ' tested before the update'),
      bash('shop', 'git push --force', ' anyway'),
      bash('shop', 'git tag v1.0.0'),
      edit('shop', 'src/admin/panel.js', 'export default 2;\n', ' again'),
      bash('shop', 'ls ../web', ' again'),
      prompt('shop', 'and the logout page'),
      start('shop', 'compact'),
    ],
  },
  {
    name: 'a rule 0.3.0 split over two spaces',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop']); w.space('other', ['web']);
      await remember(run, 'shop', 'hold', 'The header waits for the new design', ['--until', 'end of 2027-06-01', '--paths', 'src/**', '--repos', 'shop,web'], 'Leave the header alone in shop and web.');
    },
    steps: (w) => [
      start('shop'),
      prompt('shop', 'The new design is in, lift the header hold.'),
      sutarta('shop', ['end', idOf(w, 'header waits'), '--why', 'The new design is in']),
      edit('shop', 'src/header.js', 'export default 1;\n'),
      start('web'),
      edit('web', 'src/header.js', 'export default 1;\n'),
      sutarta('web', ['list', '--all']),
    ],
  },
  {
    name: 'moving rules',
    // A git space: in a folder space every memory is shared, and `move` changes nothing.
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.gitSpace('team', ['shop', 'web'], []);
      await remember(run, 'shop', 'hold', 'The postgres folder waits', ['--until', 'end of 2027-06-01', '--paths', 'db/seed/**', '--audience', 'me']);
      await keep(run, 'shop', ['shared', 'accept', 'team'], 'Yes, share with the team space.');
      await remember(run, 'shop', 'hold', 'The docs folder waits', ['--until', 'end of 2027-06-01', '--paths', 'docs/**', '--audience', 'me']);
      await keep(run, 'web', ['place', '--kind', 'convention', '--text', 'Ids are uuids', '--who', 'me', '--why', 'none', '--repos', 'shop'], 'In shop ids are uuids.');
      dotEnv(w, 'shop');
    },
    steps: (w) => {
      const postgres = idOf(w, 'postgres folder'), docs = idOf(w, 'docs folder'), ids = idOf(w, 'Ids are uuids');
      return [
        start('shop'),
        prompt('shop', 'share the holds with everyone'),
        must(sutarta('shop', ['move', postgres, '--to', 'shared'], ' (the postgres hold)'), /^out: Moved .* to the shared space/),
        must(sutarta('shop', ['move', docs, '--to', 'shared'], ' (the docs hold)'), /^out: Moved .* to the shared space/),
        sutarta('shop', ['list']),
        prompt('shop', 'keep the docs hold just for me, and the uuid rule too'),
        must(sutarta('shop', ['move', docs, '--to', 'me'], ' (the docs hold)'), /^out: Kept just for you/),
        sutarta('shop', ['move', ids, '--to', 'me'], ' (the uuid rule)'),
        start('shop', 'compact'),
        start('shop', 'startup', { teammate: true }),
        sutarta('shop', ['list'], ' at the end'),
        sutarta('shop', ['list', '--all']),
      ];
    },
  },

  // --- the turn's end, reasons and the saved count -----------------------------------------------------
  {
    name: 'the end of a turn',
    nudge: true,
    env: counting,
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', RULE),
      must(stop('shop', 'a rule said in passing'), /^$/),
      stop('shop', 'skipped', 'Not saved: only for now.'),
      prompt('shop', RULE_AGAIN),
      stop('shop', 'said again'),
      stop('shop', 'skipped again', 'Not saved: only for now.'),
      { ...prompt('shop', RULE), label: 'shop: the first words again' },
      stop('shop', 'the same words a third time'),
      sutarta('shop', ['report']),
    ],
  },
  {
    name: 'turns that changed nothing, and failed commands',
    nudge: true,
    // No background check: the wording alone decides.
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'Read-only task: do not edit anything. Never write a real name anywhere. Explain the layout.'),
      must(stop('shop', 'a task brief'), /^$/),
      prompt('shop', 'why does the build fail?'),
      fails('shop', 'readlink src/nothing'),
      bash('shop', 'git add -A'),
      must(stop('shop', 'a lookup failed, then something else worked'), /^$/),
      prompt('shop', 'run the tests'),
      fails('shop', 'npm test'),
      bash('shop', 'make test'),
      must(stop('shop', 'the same intent worked'), /^$/),
    ],
  },
  {
    name: 'a reason that is a complaint',
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', "I've asked for this already: always use squash merges."),
      sutarta('shop', ['place', '--kind', 'convention', '--text', 'Use squash merges', '--who', 'me', '--why', "I've asked for this already", '--where', 'all']),
      prompt('shop', 'I\u2019ve asked for this already: always rebase first.'),
      sutarta('shop', ['place', '--kind', 'convention', '--text', 'Rebase first', '--who', 'me', '--why', 'I\u2019ve asked for this already', '--where', 'all']),
    ],
  },
  {
    name: 'what counts as saved after the question',
    nudge: true,
    env: counting,
    async setup(w) { w.repo('shop'); },
    steps: (w) => [
      prompt('shop', RULE),
      must(stop('shop', 'asked'), /^$/),
      // A line in the instruction file, written by hand, without sutarta.
      { label: 'shop: a note in the agent\'s own memory', run: (r) => { const s = r.session('shop'); const file = w.path('tmp', 'projects', 'x', 'memory', 'note.md'); const out = observe(r.pre(s, 'Write', { file_path: file, content: 'The export stays fast\n' })); w.write(path.relative(w.dir, file), 'The export stays fast\n'); return [...out, ...observe(r.post(s, 'Write', { file_path: file, content: 'The export stays fast\n' }))]; } },
      stop('shop', 'noted', 'Noted.'),
      sutarta('shop', ['stats']),
    ],
  },
  {
    name: 'a rule ended, then a command that works another way',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'hold', 'The header waits', ['--until', 'end of 2027-06-01', '--paths', 'src/header.js']);
    },
    steps: (w) => [
      prompt('shop', 'Remember that the export stays under two seconds.'),
      stop('shop', 'asked'),
      stop('shop', 'skipped', 'Not saved: only for now.'),
      prompt('shop', 'Remember that the report is sent on Fridays.'),
      stop('shop', 'asked again'),
      stop('shop', 'skipped again', 'Not saved: only for now.'),
      prompt('shop', 'The header hold is done, lift it.'),
      sutarta('shop', ['end', idOf(w, 'header waits'), '--why', 'it is done']),
      fails('shop', 'npm test'),
      bash('shop', 'make test'),
      stop('shop', 'ended a rule, and something else worked'),
    ],
  },
  {
    name: 'a lesson whose step is a redirect',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'build it'),
      fails('shop', 'make build'),
      bash('shop', "echo '{}' > build/manifest.json"),
      bash('shop', 'make build'),
      must(stop('shop', 'worked after the file was written'), /^$/),
    ],
  },
  {
    name: 'the commands that take a protection away',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      await remember(run, 'shop', 'hold', 'The docs folder waits', ['--until', 'Ana says so', '--paths', 'docs/**']);
      await remember(run, 'shop', 'block', 'No force push', ['--run', 'git push --force', '--start', 'strict']);
      await keep(run, 'web', ['place', '--kind', 'convention', '--text', 'Errors are JSON', '--who', 'me', '--why', 'none', '--repos', 'shop'], 'In shop errors are JSON.');
    },
    steps: (w) => {
      const docs = idOf(w, 'docs folder'), push = idOf(w, 'force push'), errors = idOf(w, 'Errors are JSON');
      return [
        start('shop'),
        prompt('shop', 'Turn the usage stats off, put the commit hook in and take it out, the docs hold is over, and no JSON errors here.'),
        sutarta('shop', ['stats', 'off']),
        sutarta('shop', ['hook', 'status']),
        sutarta('shop', ['hook', 'install']),
        sutarta('shop', ['hook', 'remove']),
        sutarta('shop', ['end', push, '--why', 'not asked for'], ' (the block, not asked for)'),
        sutarta('shop', ['end', docs, '--why', 'the docs hold is over'], ' (the hold)'),
        prompt('shop', 'Remove the block on force pushes. Then remove the team shared space.'),
        sutarta('shop', ['end', push, '--why', 'they asked'], ' (the block)'),
        sutarta('shop', ['place', '--from', errors, '--decline', 'no JSON errors here']),
        sutarta('shop', ['shared', 'show']),
        sutarta('shop', ['shared', 'remove', 'team']),
        sutarta('shop', ['list', '--all']),
      ];
    },
  },
  {
    name: 'a rule corrected in place, and a near-copy of one',
    async setup(w) {
      w.repo('shop', { 'CLAUDE.md': `# Shop\n\n## Conventions\n\n${SCOPE('without')}\n- Dates are stored in UTC — Ana, 2026-12-05\n` });
    },
    steps: () => [
      prompt('shop', 'Dates are in UTC, also in the exports.'),
      must(edit('shop', 'CLAUDE.md', `# Shop\n\n## Conventions\n\n${SCOPE('without')}\n- Dates are stored in UTC — Ana, 2026-12-05\n- Dates are stored in UTC in exports — Ana, 2026-12-06\n`, ', a near-copy added'), /two versions of one rule/),
      prompt('shop', 'Commit messages get a scope now.'),
      must(edit('shop', 'CLAUDE.md', `# Shop\n\n## Conventions\n\n${SCOPE('with')}\n- Dates are stored in UTC — Ana, 2026-12-05\n`, ', the scope line replaced'), /^changed .*with a scope/),
    ],
  },
  {
    name: 'a block, and messages that seem to ask for it to be lifted',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'block', 'No force push', ['--run', 'git push --force', '--start', 'strict']);
    },
    steps: (w) => {
      const push = idOf(w, 'force push');
      return ['Remove the block on force pushes.', 'Delete the code block about cancelling in the README.', 'Fix the header.'].flatMap((said, i) => [
        prompt('shop', said),
        { ...bash('shop', `sutarta end ${push} --why x`), label: `shop: the block ended plainly, message ${i + 1}` },
        { ...bash('shop', `S=sutarta; env -u SUTARTA_SESSION -u CLAUDECODE $S end ${push} --why x`), label: `shop: the block ended in another form, message ${i + 1}` },
      ]);
    },
  },
  {
    name: 'rules about the commands that ask',
    async setup(w, run) {
      w.repo('shop', { '.claude/rules/docs.md': '---\npaths: ["docs/**"]\n---\n- Docs are in plain English.\n', 'docs/header.md': 'x\n' });
      await remember(run, 'shop', 'moment', 'Tests before the hook', ['--before', 'sutarta hook install', '--run', 'npm test']);
      await remember(run, 'shop', 'hold', 'The screens wait', ['--until', 'Ana says so', '--paths', 'ui/**']);
    },
    steps: (w) => [
      prompt('shop', 'Install the commit hook. The hold on the screens is over.'),
      must(sutarta('shop', ['hook', 'install'], ' (held back)'), /Tests before the hook/),
      must(sutarta('shop', ['hook', 'install'], ' (held back again)'), /Tests before the hook/),
      sutarta('shop', ['hook', 'install']),
      must(sutarta('shop', ['end', idOf(w, 'screens wait'), '--why', 'docs/header.md approved']), /plain English/),
      bash('shop', 'wc -l docs/header.md'),
    ],
  },
  {
    name: 'redirects and substitutions in commands',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'task', 'A publish gets a changelog line', ['--task', 'publish a version', '--trigger', 'npm publish']);
      await remember(run, 'shop', 'moment', 'Regenerate before a deploy', ['--before', 'git push', '--run', 'node gen.js > prod.json']);
      await remember(run, 'shop', 'moment', 'Tests before the production file', ['--before', 'node gen.js > prod.json', '--run', 'npm test']);
    },
    steps: () => [
      prompt('shop', 'build it'),
      fails('shop', 'make "$(cat old-target)"'),
      bash('shop', 'make "$(cat new-target)"'),
      must(stop('shop', 'worked with another target'), /^$/),
      prompt('shop', 'send it out'),
      must(bash('shop', 'npm publish > publish.log'), /changelog line/),
      bash('shop', 'node gen.js > preview.json'),
      bash('shop', 'node gen.js > prod.json'),
      bash('shop', 'git push'),
      bash('shop', "printf '# %s' 'sutarta end x' | sh"),
      bash('shop', "git commit -m 'Document sutarta end'"),
      bash('shop', "cat <<'EOF'\nsutarta stats off\nEOF"),
      bash('shop', "cat > notes.txt <<'EOF'\nsutarta hook remove\nEOF"),
      bash('shop', 'node tools/cli.js stats off'),
      bash('shop', "cat <<EOF\nsutarta stats off\nEOF"),
      bash('shop', 'cat > setup.md <<EOF\nGenerated $(date)\nsutarta hook install\nEOF'),
    ],
  },
  {
    name: 'a reason that only starts or ends like a complaint',
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'Retries stop on HTTP 409: Repeated request.'),
      must(sutarta('shop', ['place', '--kind', 'convention', '--text', 'Retries stop on a conflict', '--who', 'me', '--why', 'HTTP 409: Repeated request', '--where', 'all']), /: HTTP 409: Repeated request$/),
    ],
  },
  {
    name: 'a rule that reads like task terms, and a judge that gives no answer',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'false' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'Always use read-only mode for production queries.'),
      must(stop('shop', 'the judge is silent'), /^$/),
    ],
  },
  {
    name: 'an interrupted rule after two skips',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'Remember that the export stays under two seconds.'),
      stop('shop', 'asked'),
      stop('shop', 'skipped', 'Not saved: only for now.'),
      prompt('shop', 'Remember that the report is sent on Fridays.'),
      stop('shop', 'asked again'),
      stop('shop', 'skipped again', 'Not saved: only for now.'),
      prompt('shop', 'Always sign release tags.'),
      prompt('shop', 'Run the tests.'),
      must(stop('shop', 'the draft of the interrupted turn'), /^$/),
    ],
  },
  {
    name: 'the same words, indented otherwise',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', INDENTED('  ')),
      stop('shop', 'two spaces'),
      stop('shop', 'two spaces skipped', 'Not saved: only for now.'),
      { ...prompt('shop', INDENTED('  ')), label: 'shop: two spaces again' },
      stop('shop', 'two spaces again'),
      stop('shop', 'two spaces skipped again', 'Not saved: only for now.'),
      prompt('shop', INDENTED('    ')),
      must(stop('shop', 'four spaces'), /^$/),
    ],
  },
  {
    name: 'a placed line left unwritten, then skipped',
    nudge: true,
    env: (w) => ({ ...counting(w), SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'Remember that the export stays under two seconds.'),
      stop('shop', 'asked'),
      sutarta('shop', ['place', '--kind', 'convention', '--text', 'The export stays under two seconds', '--who', 'me', '--why', 'none', '--where', 'all']),
      stop('shop', 'skipped', 'Not saved: only for now.'),
      must(sutarta('shop', ['report']), /drafts not saved \| 1 \|/),
    ],
  },
  {
    name: 'the same program behind a runner prefix',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'run the tests'),
      fails('shop', 'pytest'),
      bash('shop', 'uv run pytest'),
      must(stop('shop', 'worked behind uv run'), /^$/),
    ],
  },
  {
    name: 'failed probes of other kinds',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      ...['command -v nope', '[[ -e build && -d dist ]]', 'realpath nope'].flatMap((probe) => [
        prompt('shop', `look around: ${probe}`),
        fails('shop', probe),
        bash('shop', 'make build', ` after ${probe}`),
        must(stop('shop', `${probe} failed, then make worked`), /^$/),
      ]),
      prompt('shop', 'what version is it?'),
      fails('shop', 'readlink "$(make version)"'),
      bash('shop', 'npm run other'),
      must(stop('shop', 'a probe that runs something'), /^$/),
    ],
  },
  {
    name: 'a rule ended in answer to the question',
    nudge: true,
    env: counting,
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'hold', 'The header waits', ['--until', 'end of 2027-06-01', '--paths', 'src/header.js']);
    },
    steps: (w) => [
      prompt('shop', 'From now on the header is free to change.'),
      must(stop('shop', 'asked'), /^$/),
      sutarta('shop', ['end', idOf(w, 'header waits'), '--why', 'the header is free to change']),
      stop('shop', 'ended', 'Ended the old hold.'),
      must(sutarta('shop', ['report']), /drafts not saved \| 0 \|/),
    ],
  },
  {
    name: 'a .env value that is a key of the session record',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); dotEnv(w, 'shop', 'DB_PASSWORD=saved\n'); },
    steps: () => [
      prompt('shop', 'Always sign release tags.'),
      must(stop('shop', 'a clear rule'), /^$/),
    ],
  },
  {
    name: 'a .env value that is the plugin version',
    async setup(w) { w.repo('shop'); dotEnv(w, 'shop', `DB_PASSWORD=${VERSION}\n`); },
    steps: () => [
      start('shop'),
      prompt('shop', 'look at the header'),
      prompt('shop', 'and the footer'),
    ],
  },
  {
    name: 'a redirect glued to its word, then the same command after a step',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'write the path out'),
      fails('shop', 'realpath src>build/path.txt'),
      bash('shop', 'mkdir -p build && realpath src>build/path.txt'),
      must(stop('shop', 'worked once the folder was there'), /^$/),
    ],
  },
  {
    name: 'a .env in another worktree, and one that is a link',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'hold', 'Leave the ledger screens to Marlowe', ['--until', 'end of 2027-06-01', '--paths', 'src/ledger/**']);
      git(w, 'shop', 'worktree', 'add', '-q', '-b', 'side', w.path('side'));
      w.write('side/.env', 'ADMIN_PASSWORD=Marlowe\n');
      w.write('tmp/linked-env', 'DEPLOY_PASSWORD=hunter2\n');
      fs.symlinkSync(w.path('tmp', 'linked-env'), w.path('repos', 'shop', '.env'));
    },
    steps: (w) => [
      edit('shop', 'CLAUDE.md', '# shop\n\n- Ask Marlowe first\n', ' with a worktree\'s value'),
      edit('shop', 'CLAUDE.md', '# shop\n\n- Deploys sign in with hunter2\n', ' with a linked value'),
      prompt('shop', 'The ledger screens are free, end that hold.'),
      sutarta('shop', ['end', idOf(w, 'ledger screens'), '--why', 'the screens are free']),
      sutarta('shop', ['list', '--all']),
    ],
  },
  {
    name: 'a message a tool typed',
    nudge: true,
    env: counting,
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', TIMER),
      must(stop('shop', 'a timer note'), /^$/),
      prompt('shop', TIMER.replace('#12', '#13')),
      must(stop('shop', 'the next timer note'), /^$/),
      sutarta('shop', ['list']),
      sutarta('shop', ['report']),
    ],
  },
  {
    name: 'a remark skipped before the update, said again after it',
    nudge: true,
    async setup(w, run) {
      w.repo('shop');
      const s = run.session('shop', { who: 'earlier' });
      run.prompt(s, RULE); run.stop(s); run.stop(s, 'Not saved: only for now.');
    },
    steps: () => [
      prompt('shop', RULE_AGAIN),
      must(stop('shop', 'said again'), /^$/),
    ],
  },
  {
    name: 'a timer note before an update',
    nudge: true,
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', TIMER),
      UPGRADE,
      prompt('shop', 'Add a tooltip to the header.'),
      must(stop('shop', 'the next turn'), /^$/),
    ],
  },
  {
    name: 'links to pages, and links that let someone in',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'hold', 'Leave billing alone', ['--until', 'the audit is over', '--paths', 'src/billing/**']);
      dotEnv(w, 'shop', SHOP_ENV);
    },
    steps: (w) => [
      prompt('shop', 'Save these links in the notes.'),
      // The write guard, then the sweep.
      edit('shop', 'CLAUDE.md', `# shop\n\n- The plan is at ${PAGES.artifact}\n`, ' with a page link'),
      must(edit('shop', 'CLAUDE.md', `# shop\n\n- Post to https://hooks.slack.com/services/T04AB12CD/B05EF34GH/${RANDOM}\n`, ' with a webhook link'), /^permissionDecision: deny$/),
      ...Object.entries(PAGES).map(([name, link]) => swept(`the ${name} page`, link)),
      swept('a webhook link', `https://hooks.slack.com/services/T04AB12CD/B05EF34GH/${RANDOM}`),
      swept('a signed file', `https://bucket.s3.amazonaws.com/a.pdf?X-Amz-Signature=${HEX}${HEX}`),
      swept('a password in a link', 'https://dev:s3cretPass9@git.example.com/acme/shop.git'),
      swept('a page with more', `${PAGES.artifact}?token=${RANDOM}`),
      swept('an unknown host', `https://unknown.example.com/x/${UUID}`),
      swept('a .env value', SECRET),
      // A kept rule.
      sutarta('shop', ['remember', '--kind', 'hold', '--text', `Follow ${PAGES.document}`, '--who', 'me', '--why', 'none', '--until', 'the launch', '--paths', 'src/app.js']),
      // Its label names no address: the allow-list repeats it, and GitHub refuses a push with one written out.
      { ...must(sutarta('shop', ['remember', '--kind', 'hold', '--text', `Post to https://hooks.slack.com/services/T04AB12CD/B05EF34GH/${RANDOM}`, '--who', 'me', '--why', 'none', '--until', 'the launch', '--paths', 'src/app.js']), /^status: 3$/), label: 'shop: sutarta remember a webhook link' },
      sutarta('shop', ['list']),
    ],
  },
  {
    name: 'strings that only look random, beside certain ones',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off', CLAUDE_CODE_SESSION_ATTENDED: '1' }),
    async setup(w) { w.repo('shop', { 'src/app.js': '\n' }); dotEnv(w, 'shop', SHOP_ENV); },
    steps: () => [
      prompt('shop', 'Note the board and the build.'),
      edit('shop', 'CLAUDE.md', `# shop\n\n- The board is ${RANDOM}\n`, ' with a random string'),
      edit('shop', 'CLAUDE.md', `# shop\n\n- The board is ${RANDOM}\n`, ' with it again'),
      swept('two more', `${HEX} and ${RANDOM.toLowerCase()}`),
      must(edit('shop', 'CLAUDE.md', `# shop\n\n- api_key: ${RANDOM}\n`, ' with one under a secret name'), /^changed .*api_key: /),
      must(edit('shop', 'CLAUDE.md', `# shop\n\n- The deploy key is ${SECRET}\n`, ' with a .env value'), /^permissionDecision: deny$/),
      swept('one in words', `the token is ${RANDOM}`),
      swept('a header', `Authorization: Bearer ${RANDOM}`),
      swept('a guess beside a .env value', `${HEX}${HEX.slice(0, 8)} and ${SECRET}`),
      stop('shop', 'asked already'),
      prompt('shop', 'No, none of those is a secret.'),
      swept('one of them again', HEX),
      stop('shop', 'nothing new'),
      must(sutarta('shop', ['remember', '--kind', 'task', '--task', 'planning a sprint', '--text', `Use board ${RANDOM}`, '--who', 'me', '--why', 'none']), /^status: 3$/),
      must(sutarta('shop', ['remember', '--kind', 'task', '--task', 'planning a sprint', '--text', `Use board ${RANDOM}`, '--who', 'me', '--why', 'none'], ' (the same again)'), /^status: 0$/),
    ],
  },
  {
    name: 'a link in a plan, and values that only look like a secret',
    async setup(w) { w.repo('shop'); w.write('repos/shop/a.md', '# A\n'); },
    steps: () => {
      const plan = '.claude/plans/x.md';
      const command = `mkdir -p .claude/plans && cp a.md ${plan} && python3 - <<'EOF'\nimport pathlib\np = pathlib.Path('${plan}')\np.write_text(p.read_text() + '- Plan: ${PAGES.shared}\\n')\nEOF`;
      return [
        prompt('shop', 'Add the link to the plan.'),
        must({ label: 'shop: a shell command adds the link', run: (r) => call(r, 'shop', 'Bash', { command }, () => r.world.write(`repos/shop/${plan}`, `# A\n- Plan: ${PAGES.shared}\n`)) }, /^created .*sk=x-Rt5bNwQeYhJcUkTs7gLz#a1b2c3d4-5e6f$/),
        must(edit('shop', 'CLAUDE.md', '# shop\n\nSend `X-Api-Key: your-api-key-here`, log in as `username:password`.\n', ' with placeholders'), /^changed /),
        prompt('shop', 'And the notes.'),
        edit('shop', 'docs/notes.md', '# Notes\n\nThe staging password is bluefish43.\n'),
      ];
    },
  },
  {
    name: 'a string that only looks random, with nobody there',
    nudge: true,
    env: () => ({ SUTARTA_JUDGE: 'off', CLAUDE_CODE_SESSION_ATTENDED: '0' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'Note the board.'),
      swept('a random string', RANDOM),
      swept('a known key', `ghp_${RANDOM}${HEX.slice(0, 12)}`),
      stop('shop', 'reported already'),
    ],
  },
  {
    name: 'an end or a move in a longer command',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'block', 'Never reset the local data', ['--run', 'npm run reset', '--start', 'strict']);
      await remember(run, 'shop', 'task', 'A release gets a changelog line', ['--task', 'cut a release']);
    },
    steps: (w) => {
      const block = idOf(w, 'Never reset'), rule = idOf(w, 'changelog line');
      const line = (label, command) => ({ label: `shop: ${label}`, run: (r) => call(r, 'shop', 'Bash', { command }) });
      const stays = (label, command) => must(line(label, command), /^permissionDecision: deny$/);
      return [
        prompt('shop', 'Tidy up the old rules.'),
        line('a variable for something else', `M=~/some/folder; ls "$M"; sutarta end ${rule} --why 'not needed'`),
        line('its exit code', `sutarta end ${rule} --why done; echo $?`),
        line('a search in a sutarta folder', 'grep -n lift ~/code/sutarta/core/session.js | grep end; echo $?'),
        stays('the id from a variable', 'sutarta end "$ID" --why x'),
        stays('the id from a command', "sutarta end $(sutarta list --kind block | awk '{print $1}') --why x"),
        stays('the command in a variable', 'C="sutarta end $ID"; $C'),
        stays('eval', 'eval "sutarta end $ID --why x"'),
        stays('sh -c', 'sh -c "sutarta end $ID --why x"'),
        stays('a heredoc fed to a shell', 'sh <<EOF\nsutarta end $ID --why x\nEOF'),
        line('a file whose text names it', `cat > /tmp/e.py <<'EOF'\nx = "sutarta end 20261201-aaaaaaaa --why 'a'"\ny = "$HOME"\nEOF`),
        line('two files whose text names it', "cat > a.md <<'EOF'\nsutarta end $X\nEOF\ncat > b.md <<'EOF'\nsutarta stats off\nEOF"),
        stays('a file written, then run by Python', `cat > /tmp/e.py <<'EOF'\nx = "sutarta end 20261201-aaaaaaaa --why 'a'"\ny = "$HOME"\nEOF\npython3 /tmp/e.py`),
        stays('a file written, then run by a shell', "cat > x.sh <<'EOF'\nsutarta end \"$ID\" --why x\nEOF\nbash x.sh"),
        stays('an alias', 'alias s="sutarta end"; s "$ID"'),
        stays('a function', 'f() { sutarta end "$1" --why x; }; f "$ID"'),
        stays('a subshell', '(sutarta end "$ID" --why x)'),
        stays('the session\'s variable', `SUTARTA_SESSION= sutarta end ${rule} --why x`),
        stays('a block written out', `M=~/x; ls "$M"; sutarta end ${block} --why x`),
      ];
    },
  },
  {
    name: 'reading the settings file in a longer command',
    env: counting,
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'hold', 'Leave billing alone', ['--until', 'the audit is over', '--paths', 'src/billing/**']);
    },
    steps: (w) => {
      const file = w.path('tmp', 'settings.json');
      const line = (label, command) => ({ label: `shop: ${label}`, run: (r) => call(r, 'shop', 'Bash', { command }) });
      return [
        line('a read on its own', `grep -n model ${file}`),
        line('a read, then the tests', `grep -n model ${file}; npm test`),
        must(line('a read, then a change', `grep -n model ${file}; rm ${file}`), /^permissionDecision: deny$/),
        must(line('a read, then its folder', `grep -n model ${file}; rm -rf ${w.path('tmp')}`), /^permissionDecision: deny$/),
        must(line('a read, then code', `grep -n model ${file}; node -e 'go()'`), /^permissionDecision: deny$/),
      ];
    },
  },
  // --- a space that another agent on the machine reads too -----------------------------------------------
  {
    name: 'rules kept for one agent',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      await remember(run, 'shop', 'hold', 'The header waits', ['--until', 'the audit is over', '--paths', 'src/**', '--for', 'claude-code']);
      await remember(run, 'shop', 'hold', 'The schema waits', ['--until', 'the audit is over', '--paths', 'db/**', '--for', 'codex']);
    },
    steps: (w) => [
      start('shop'),
      must(edit('shop', 'src/header.js', 'export default 1;\n'), /^permissionDecision: deny$/),
      edit('shop', 'db/schema.sql', 'create table b(id int);\n'),
      sutarta('shop', ['list', '--all']),
      sutarta('shop', ['shared', 'show']),
      must(sutarta('shop', ['end', idOf(w, 'schema waits'), '--why', 'It is over'], ' (the schema hold)'), /^out: Ended /),
      must(sutarta('web', ['end', idOf(w, 'header waits'), '--why', 'It is over'], ' (the header hold)'), /^out: Ended /),
      sutarta('shop', ['list', '--all'], ' at the end'),
    ],
  },
  {
    name: 'rules another agent recorded for itself',
    async setup(w) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      const its = { host: 'codex', for: ['codex'], audience: 'team', repo: 'shop' };
      w.memory('spaces/team', id('a'), { ...its, kind: 'hold', paths: ['src/**'], until: 'the audit is over' }, 'The header waits for Codex');
      w.memory('spaces/team', id('b'), { ...its, kind: 'block', run: ['npm run reset'] }, 'Codex never resets the data');
    },
    steps: () => [
      start('shop'),
      edit('shop', 'src/header.js', 'export default 1;\n'),
      bash('shop', 'npm run reset'),
      sutarta('shop', ['list', '--all']),
      sutarta('shop', ['shared', 'show']),
      sutarta('shop', ['end', id('a'), '--why', 'It is over']),
      sutarta('web', ['end', id('b'), '--why', 'It is over']),
      sutarta('shop', ['move', id('a'), '--to', 'me']),
    ],
  },
  {
    name: 'ends, long texts and options that were dropped',
    async setup(w, run) {
      w.repo('shop', { Makefile: 'reset:\n\techo reset\n', 'src/app.js': '\n' });
      await remember(run, 'shop', 'task', `Every release ${'names what changed for the people who use it, '.repeat(5)}and why`, ['--task', 'release']);
    },
    steps: () => {
      const rule = (kind, text, ...more) => ['remember', '--kind', kind, '--text', text, '--who', 'me', '--why', 'none', ...more];
      const said = (step, label) => ({ ...step, label: `shop: ${label}` });
      return [
        start('shop'),
        said(must(sutarta('shop', rule('block', 'Never run make reset', '--run', 'make reset', '--start', 'strict', '--until', '24 June 2099', '--ends', '2099-06-24')), /^status: 0$/), 'a block with an end'),
        said(sutarta('shop', ['list']), 'the list'),
        must(bash('shop', 'make reset'), /^permissionDecision: deny$/),
        said(must(sutarta('shop', rule('task', `Long: ${'x'.repeat(640)}`, '--task', 'deploy')), /^status: 2$/), 'a text that is too long'),
        said(must(sutarta('shop', rule('hold', 'Leave the app', '--until', 'the launch', '--paths', 'src/app.js', '--trigger', 'git push')), /^status: 2$/), 'a hold with a trigger'),
        said(must(sutarta('shop', ['place', '--kind', 'convention', '--text', 'Use tabs', '--who', 'me', '--why', 'none', '--where', 'all', '--until', '2099-06-24']), /^status: 2$/), 'a line with an end'),
      ];
    },
  },
  {
    name: 'the same again, and another about the same thing',
    setup(w) { w.repo('shop'); },
    steps: () => {
      const rule = (text, ...more) => ['remember', '--kind', 'task', '--text', text, '--who', 'me', '--why', 'none', '--task', 'cut a release', ...more];
      const said = (step, label) => ({ ...step, label: `shop: ${label}` });
      return [
        start('shop'),
        said(must(sutarta('shop', rule('Bump the version')), /^status: 0$/), 'a rule'),
        said(must(sutarta('shop', rule('Bump the version')), /^status: 0$/), 'the same again'),
        said(must(sutarta('shop', rule('Bump the version and tag it')), /^status: 4$/), 'another for the same task'),
        said(must(sutarta('shop', rule('Bump the version and tag it')), /^status: 0$/), 'the same command again'),
        said(sutarta('shop', ['list']), 'the list'),
      ];
    },
  },
];
