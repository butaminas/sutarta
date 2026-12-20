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
export const STOCK_ENV = 'DB_PASSWORD=postgres\nDB_USER=root\nADMIN_PASSWORD=admin\nAPP_ENV=production\nDEBUG=true\n';
export const SECRET = 'Zq8vN3kT1wYb6RmP4xHc9LdF';

// The .env files are written after the rules: 0.3.0 refuses to record "postgres" where one holds it.
const dotEnv = (world, repo, text = STOCK_ENV) => world.write(`repos/${repo}/.env`, text);
// A command of the release, which must work: a setup that records nothing would compare nothing.
async function keep(run, repo, args, said = 'Yes, do that.') {
  const s = run.session(repo, { who: 'setup' });
  run.prompt(s, said);
  const lines = await run.sutarta(s, args);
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
const sutarta = (repo, args, label = '') => ({ label: `${repo}: sutarta ${args.join(' ')}${label}`.replace(/20261201-/g, ''), run: (r) => r.sutarta(session(r, repo), args) });
const UPGRADE = { label: 'upgrade', upgrade: true };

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
      dotEnv(w, 'shop', `${STOCK_ENV}API_TOKEN=${SECRET}\nDEPLOY_PASSWORD=hunter2\nADMIN_PIN=4821\n`);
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
      edit('shop', 'CLAUDE.md', '# shop\n\n- Deploys sign in with hunter2\n'),
      sutarta('shop', ['remember', '--kind', 'convention', '--text', 'The admin screens open with pin 4821', '--who', 'me', '--why', 'none']),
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
      sutarta('shop', ['list']),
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
    name: 'rules recorded after the update',
    async setup(w) {
      w.repo('shop'); w.repo('api'); w.repo('web', { 'CLAUDE.md': '# web\n\n- Pass -p to scp — Ana, 2026-12-01\n' });
      branch(w, 'web', 'feature');
      // An orchestrator folder, with the web checkout linked into it.
      w.repo('orch', { '.gitignore': '/web\n' });
      fs.symlinkSync('../web', w.path('repos', 'orch', 'web'));
      w.space('team', ['shop', 'web', 'api', 'orch']);
    },
    steps: () => [
      start('shop'),
      prompt('shop', 'In web pass -P to scp. In api and web handlers stay small in api src.'),
      sutarta('shop', ['place', '--kind', 'convention', '--text', 'Pass -P to scp', '--who', 'me', '--why', 'none', '--repos', 'web']),
      sutarta('shop', ['place', '--kind', 'convention', '--text', 'Handlers stay small', '--who', 'me', '--why', 'none', '--repos', 'api,web', '--where', 'api:src']),
      start('orch'),
      prompt('orch', 'Run the tests before commits that touch the api database, until the feature branch is merged.'),
      sutarta('orch', ['remember', '--kind', 'moment', '--text', 'Run the tests first', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'npm test', '--files', 'api:db/**', '--until', 'the feature branch is merged', '--repos', 'api,web']),
      start('web'),
      start('api'),
      bash('web', 'git commit -am x'),
      edit('api', 'db/schema.sql', 'create table b(id int);\n'),
      bash('api', 'git commit -am x'),
      sutarta('web', ['list']),
    ],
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
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      await remember(run, 'shop', 'hold', 'The postgres folder waits', ['--until', 'end of 2027-06-01', '--paths', 'postgres/**', '--audience', 'me']);
      await keep(run, 'web', ['place', '--kind', 'convention', '--text', 'Ids are uuids', '--who', 'me', '--why', 'none', '--repos', 'shop'], 'In shop ids are uuids.');
      dotEnv(w, 'shop');
    },
    steps: (w) => {
      const hold = idOf(w, 'postgres folder'), ids = idOf(w, 'Ids are uuids');
      return [
        start('shop'),
        prompt('shop', 'share the postgres hold with everyone'),
        sutarta('shop', ['move', hold, '--to', 'shared']),
        sutarta('shop', ['list']),
        prompt('shop', 'keep the postgres hold just for me, and the uuid rule too'),
        sutarta('shop', ['move', hold, '--to', 'me']),
        sutarta('shop', ['move', ids, '--to', 'me']),
        start('shop', 'compact'),
        start('shop', 'startup', { teammate: true }),
        sutarta('shop', ['list']),
      ];
    },
  },
];
