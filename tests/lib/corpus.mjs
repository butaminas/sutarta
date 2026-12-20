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
const SHOP_ENV = `${STOCK_ENV}API_TOKEN=${SECRET}\nDEPLOY_PASSWORD=hunter2\nADMIN_PIN=4821\n`;
// Every `.env` of the corpus, and two that look harmless by their names or length.
export const DOTENVS = [STOCK_ENV, SHOP_ENV, 'API_KEY=abc\nAPP_CODE=hunter2\n'];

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
const sutarta = (repo, args, label = '') => ({ label: `${repo}: sutarta ${args.join(' ')}${label}`.replace(/20261201-/g, '').replace(/\d{8}-[0-9a-f]{8}/g, '<id>'), run: (r) => r.sutarta(session(r, repo), args) });
const UPGRADE = { label: 'upgrade', upgrade: true };
const RULE = 'The export has to stay under two seconds, finance runs it live.';
const RULE_AGAIN = 'As I said, the export has to stay under two seconds.';
// Usage stats on, as the person's own setting.
const counting = (w) => { w.write('tmp/settings.json', JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { usage_stats: true } } } })); return { CLAUDE_CONFIG_DIR: w.path('tmp') }; };
// With `nudge`, the turn's end and a failed command.
const stop = (repo, label, reply) => ({ label: `${repo}: turn ends (${label})`, run: (r) => observe(r.stop(session(r, repo), reply)) });
const fails = (repo, command) => ({ label: `${repo}: ${command} fails`, run: (r) => observe(r.fail(session(r, repo), command, 'Exit code 1')) });
// Whether a session record holds these words.
function kept(words) {
  return {
    label: `what the sessions keep on disk about "${words}"`,
    run: (r) => {
      const found = [];
      const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) walk(p);
          else if (p.includes(`${path.sep}sessions${path.sep}`) && fs.readFileSync(p, 'utf8').includes(words)) found.push(p);
        }
      };
      walk(r.world.data);
      return [`"${words}" in a session record: ${found.length ? 'yes' : 'no'}`];
    },
  };
}
// A step that must do what the corpus says it does, so that no case passes by doing nothing:
// `base` and `branch` each match a line of that run.
/** @returns {Step} */
const must = (step, base, branch = base) => ({ ...step, expect: { base, branch } });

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
        // The .env now holds "postgres": 0.3.0 moved the rule with the word cut out of it and ended
        // the original; this refuses.
        must(sutarta('shop', ['move', postgres, '--to', 'shared'], ' (the postgres hold)'), /^out: Moved .* to the shared space/, /^status: 3$/),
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
  {
    // Both say every repo; only space "a" lists this one.
    name: 'one id for every repo, in a space that lists this repo and one that does not',
    async setup(w) {
      w.repo('shop'); w.repo('web');
      w.space('a', ['shop']); w.space('b', ['web']);
      w.memory('spaces/a', id('e'), legacy(['*']), 'Say member, not user');
      w.memory('spaces/b', id('e'), legacy(['*'], { repo: 'web' }), 'Dates are ISO 8601');
    },
    steps: () => [
      start('shop'),
      prompt('shop', 'Not wanted here, decline it.'),
      sutarta('shop', ['place', '--from', id('e'), '--decline', 'Not wanted here', '--in', 'b']),
      start('shop', 'compact'),
      sutarta('shop', ['place', '--from', id('e'), '--where', 'all'], ' after it'),
    ],
  },
  {
    // The repo's own space is a git one; the hold is the person's own, kept in a second folder.
    name: 'sharing a personal hold of a second shared space',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.gitSpace('team', ['shop', 'web'], []);
      w.space('second', ['shop'], 'second', () => 'example.invalid/acme/*');
      w.memory('spaces/second', id('f'), { kind: 'hold', audience: 'me', repo: 'example.invalid/acme/shop', repos: ['*'], paths: ['src/**'], until: 'end of 2027-06-01' }, 'The sources wait');
      await keep(run, 'shop', ['shared', 'accept', 'team'], 'Yes, share with the team space.');
    },
    steps: () => [
      start('shop'),
      prompt('shop', 'share the sources hold with everyone'),
      must(sutarta('shop', ['move', id('f'), '--to', 'shared']), /^out: Moved .* to the shared space/),
      sutarta('shop', ['list']),
      start('shop', 'startup', { teammate: true }),
    ],
  },
  {
    name: 'a step another repo\'s .env names',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      await remember(run, 'shop', 'moment', 'Build before a commit', ['--before', 'git commit', '--run', 'make billing']);
      dotEnv(w, 'web', 'DB_PASSWORD=billing\n');
    },
    steps: () => [
      start('web'),
      start('shop'),
      prompt('shop', 'commit the change'),
      must(bash('shop', 'git commit -am work', ' before the build'), /^permissionDecision: deny$/),
      bash('shop', 'make billing'),
      bash('shop', 'git commit -am work', ' after the build'),
    ],
  },
  {
    name: 'a listing before the tag a task rule is about',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'task', 'A release gets a changelog line', ['--task', 'cut a release', '--trigger', 'git tag']);
    },
    steps: () => [
      start('shop'),
      bash('shop', 'git tag -l'),
      bash('shop', 'git tag'),
      bash('shop', 'git tag', ' again'),
      must(bash('shop', 'git tag v1.0.0'), /^permissionDecision: deny$/),
      bash('shop', 'git tag v1.0.0', ' again'),
      bash('shop', 'git tag', ' after the tag'),
    ],
  },
  {
    name: 'a reason about a second time',
    async setup(w) { w.repo('shop'); },
    steps: () => [
      start('shop'),
      prompt('shop', 'Leave src/db alone until June, and always take the lock once: the lock fails when acquired for the second time.'),
      must(sutarta('shop', ['remember', '--kind', 'hold', '--text', 'Leave src/db alone', '--who', 'me', '--why', 'the lock fails when acquired for the second time', '--until', 'end of 2027-06-01', '--paths', 'src/db/**']), /^status: 0$/),
      must(sutarta('shop', ['place', '--kind', 'convention', '--text', 'Take the lock once', '--who', 'me', '--why', 'the lock fails when acquired for the second time', '--where', 'all']), /^status: 0$/),
      sutarta('shop', ['list']),
    ],
  },
  {
    // Stored text stays as written; what is shown is what 0.3.0 showed, which rewrote it.
    name: 'rules changed after a value of theirs became secret',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'block', 'Seed rows belong to admin', ['--run', 'psql -U admin', '--paths', 'db/admin/**']);
      await remember(run, 'shop', 'hold', 'The admin pages wait for the audit', ['--until', 'end of 2027-06-01', '--paths', 'src/admin/**']);
      dotEnv(w, 'shop', 'DB_PASSWORD=admin\n');
    },
    steps: (w) => [
      start('shop'),
      edit('shop', 'db/admin/seed.sql', 'select 1;\n'),
      edit('shop', 'db/admin/seed.sql', 'select 1;\n', ' anyway'),
      start('shop', 'compact'),
      sutarta('shop', ['list']),
      prompt('shop', 'The audit is done, end that hold.'),
      sutarta('shop', ['end', idOf(w, 'admin pages wait'), '--why', 'The audit is done']),
      sutarta('shop', ['list', '--all']),
      sutarta('shop', ['why', 'db/admin/seed.sql']),
    ],
  },
  {
    name: 'redirects tell commands apart',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'moment', 'Lint passes before a commit', ['--before', 'git commit', '--run', 'node < lint.js']);
      await remember(run, 'shop', 'block', 'Never drop the tables', ['--run', 'psql < drop.sql', '--start', 'strict']);
    },
    steps: () => [
      prompt('shop', 'commit the work'),
      bash('shop', 'node < format.js'),
      must(bash('shop', 'git commit -am work', ' after the formatter'), /^permissionDecision: deny$/),
      bash('shop', 'node < lint.js'),
      must(bash('shop', 'git commit -am work', ' after the linter'), /^$/),
      must(bash('shop', 'psql < keep.sql'), /^$/),
      must(bash('shop', 'psql < drop.sql'), /^permissionDecision: deny$/),
    ],
  },
  {
    name: 'a command named like a value of a linked .env',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'moment', 'Billing builds before a commit', ['--before', 'git commit', '--run', 'make billing']);
      w.write('tmp/linked-env', 'DB_PASSWORD=billing\n');
      fs.symlinkSync(w.path('tmp', 'linked-env'), w.path('repos', 'shop', '.env'));
    },
    steps: () => [
      prompt('shop', 'commit the work'),
      bash('shop', 'make billing'),
      must(bash('shop', 'git commit -am work'), /^$/),
    ],
  },
  {
    // The same with the value in a plain .env, which 0.3.0 read too: it kept the value off disk.
    name: 'a command named like a value of .env',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'moment', 'Billing builds before a commit', ['--before', 'git commit', '--run', 'make billing']);
      dotEnv(w, 'shop', 'DB_PASSWORD=billing\n');
    },
    steps: () => [
      prompt('shop', 'commit the work'),
      bash('shop', 'make billing'),
      must(kept('make billing'), /: no$/),
      bash('shop', 'git commit -am work'),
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
      must(stop('shop', 'worked after the file was written'), /a lesson/),
    ],
  },
  {
    // 0.3.0 removed the file the metadata named: another rule's.
    name: 'moving a file whose metadata names another',
    async setup(w, run) {
      w.repo('shop');
      w.gitSpace('team', ['shop'], []);
      await remember(run, 'shop', 'hold', 'The first folder waits', ['--until', 'end of 2027-06-01', '--paths', 'first/**', '--audience', 'me']);
      await remember(run, 'shop', 'hold', 'The second folder waits', ['--until', 'end of 2027-06-01', '--paths', 'second/**', '--audience', 'me']);
      await keep(run, 'shop', ['shared', 'accept', 'team'], 'Yes, share with the team space.');
      const [first, second] = [idOf(w, 'first folder'), idOf(w, 'second folder')];
      const file = w.path(w.ownStore(), 'memories', `${first}.md`);
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(first, second));
      w.files = { first, second };
    },
    steps: (w) => [
      prompt('shop', 'share the first hold with everyone'),
      sutarta('shop', ['move', w.files.first, '--to', 'shared']),
      must({ label: 'shop: what is left', run: () => [`second is ${fs.existsSync(w.path(w.ownStore(), 'memories', `${w.files.second}.md`)) ? 'there' : 'gone'}`] }, /gone$/, /there$/),
    ],
  },
  {
    // The automatic end of an expired hold reaches that hold, not a note that carries the same id.
    name: 'an expired hold and a note with one id',
    async setup(w) {
      w.repo('shop');
      w.space('alpha', ['shop']);
      w.space('omega', ['shop']);
      w.memory('spaces/alpha', id('c'), { kind: 'note', audience: 'team', repo: 'shop', repos: ['shop'], about: 'invoices' }, 'Invoices go out through billing');
      w.memory('spaces/omega', id('c'), { kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: ['ledger/**'], until: 'end of 2026-12-01', last_day: '2026-12-01' }, 'The ledger folder waits');
      dotEnv(w, 'shop', 'DB_PASSWORD=billing\n');
    },
    steps: () => [
      start('shop'),
      sutarta('shop', ['list', '--all']),
    ],
  },
  {
    name: 'rules from a repo named like a .env value',
    async setup(w) {
      w.repo('shop');
      w.space('team', ['shop', 'billing']);
      w.memory('spaces/team', id('d'), { kind: 'note', audience: 'team', repo: 'billing', repos: ['shop', 'billing'], about: 'invoices' }, 'Retries send an invoice twice');
      w.memory('spaces/team', id('a'), legacy(['shop'], { repo: 'billing', repos: ['shop', 'billing'] }), 'Amounts are in cents');
      dotEnv(w, 'shop', 'DB_PASSWORD=billing\n');
    },
    steps: () => [
      must(start('shop'), /from \[removed\]/),
      must(prompt('shop', 'fix the invoices export'), /from \[removed\]/),
      sutarta('shop', ['list']),
      sutarta('shop', ['why', 'src/billing/invoice.js']),
      sutarta('shop', ['report']),
    ],
  },
  {
    name: 'a write to another descriptor is another command',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'moment', 'The schema is written before a tag', ['--before', 'git tag', '--run', 'node gen.js > schema.json']);
    },
    steps: () => [
      prompt('shop', 'tag the release'),
      bash('shop', 'node gen.js 2> schema.json'),
      must(bash('shop', 'git tag v1', ' after the errors went to the file'), /^permissionDecision: deny$/),
      bash('shop', 'node gen.js 1> schema.json 2> errors.log'),
      must(bash('shop', 'git tag v1', ' after the output went to the file'), /^permissionDecision: deny$/, /^$/),
    ],
  },
  {
    // Refused while the value is in .env, and only while it is.
    name: 'a move refused, then the value leaves .env',
    async setup(w, run) {
      w.repo('shop');
      w.gitSpace('team', ['shop'], []);
      await remember(run, 'shop', 'hold', 'The postgres folder waits', ['--until', 'end of 2027-06-01', '--paths', 'db/seed/**', '--audience', 'me']);
      await keep(run, 'shop', ['shared', 'accept', 'team'], 'Yes, share with the team space.');
      dotEnv(w, 'shop');
    },
    steps: (w) => {
      const hold = idOf(w, 'postgres folder');
      return [
        prompt('shop', 'share the hold with everyone'),
        must(sutarta('shop', ['move', hold, '--to', 'shared']), /^out: Moved /, /^status: 3$/),
        { label: 'the value leaves .env', run: () => { fs.rmSync(w.path('repos', 'shop', '.env')); } },
        prompt('shop', 'try sharing it again'),
        must(sutarta('shop', ['move', hold, '--to', 'shared'], ' again'), /is already in the shared space/, /^out: Moved /),
      ];
    },
  },
  {
    name: 'the end of a turn',
    nudge: true,
    env: counting,
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', RULE),
      must(stop('shop', 'a rule said in passing'), /save or skip/),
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
      must(stop('shop', 'a task brief'), /save or skip/, /^$/),
      prompt('shop', 'why does the build fail?'),
      fails('shop', 'readlink src/nothing'),
      bash('shop', 'git add -A'),
      must(stop('shop', 'a lookup failed, then something else worked'), /a lesson/, /^$/),
      prompt('shop', 'run the tests'),
      fails('shop', 'npm test'),
      bash('shop', 'make test'),
      must(stop('shop', 'the same intent worked'), /a lesson/),
    ],
  },
  {
    name: 'a reason that is a complaint',
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', "I've asked for this already: always use squash merges."),
      sutarta('shop', ['place', '--kind', 'convention', '--text', 'Use squash merges', '--who', 'me', '--why', "I've asked for this already", '--where', 'all']),
      prompt('shop', 'Never retry a charge blindly. Repeated request IDs cause duplicate payments.'),
      must(sutarta('shop', ['place', '--kind', 'convention', '--text', 'Never retry a charge blindly', '--who', 'me', '--why', 'Repeated request IDs cause duplicate payments', '--where', 'all']), /^out: - Never retry a charge blindly.*Repeated request IDs/),
    ],
  },
  {
    name: 'what counts as saved after the question',
    nudge: true,
    env: counting,
    async setup(w) { w.repo('shop'); },
    steps: (w) => [
      prompt('shop', RULE),
      must(stop('shop', 'asked'), /save or skip/),
      // A line in the instruction file, written by hand, without sutarta.
      { label: 'shop: a note in the agent\'s own memory', run: (r) => { const s = r.session('shop'); const file = w.path('tmp', 'projects', 'x', 'memory', 'note.md'); const out = observe(r.pre(s, 'Write', { file_path: file, content: 'The export stays fast\n' })); w.write(path.relative(w.dir, file), 'The export stays fast\n'); return [...out, ...observe(r.post(s, 'Write', { file_path: file, content: 'The export stays fast\n' }))]; } },
      stop('shop', 'noted', 'Noted.'),
      sutarta('shop', ['stats']),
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
    name: 'counts kept while usage stats are off',
    nudge: true,
    env: counting,
    async setup(w) { w.repo('shop'); },
    steps: (w) => [
      prompt('shop', RULE),
      stop('shop', 'asked'),
      stop('shop', 'skipped', 'Not saved: only for now.'),
      { label: 'the person turns usage stats off in the settings', run: () => { w.write('tmp/settings.json', '{}'); } },
      start('shop', 'compact'),
      sutarta('shop', ['report'], ' while off'),
      { label: 'the person turns usage stats on again', run: () => { counting(w); } },
      must(sutarta('shop', ['stats'], ' after'), /asked to save or skip +0 /, /asked to save or skip +1 /),
    ],
  },
  {
    name: 'usage stats asked for by the environment alone',
    env: (w) => ({ CLAUDE_CONFIG_DIR: w.path('tmp'), SUTARTA_STATS: 'on', CLAUDE_PLUGIN_OPTION_USAGE_STATS: 'true' }),
    async setup(w) { w.repo('shop'); },
    steps: () => [
      prompt('shop', 'how did we do?'),
      sutarta('shop', ['stats']),
    ],
  },
  {
    name: 'rules kept for another agent',
    env: counting,
    async setup(w, run) {
      w.repo('shop');
      w.space('team', ['shop']);
      await remember(run, 'shop', 'hold', 'The ledger folder waits', ['--until', 'end of 2027-06-01', '--paths', 'ledger/**']);
      w.memory('spaces/team', id('e'), { kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: ['other/**'], until: 'end of 2027-06-01', for: ['codex'], status: 'ended', ended_at: '2026-12-02T10:00:00.000Z', ended_by: 'Ana' }, 'Only for the other agent, ended');
      w.memory('spaces/team', id('f'), { kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: ['other/**'], until: 'end of 2027-06-01', for: ['codex'] }, 'Only for the other agent');
    },
    steps: () => [
      start('shop'),
      sutarta('shop', ['report']),
      sutarta('shop', ['stats', '--all']),
      prompt('shop', 'end the other hold, and stop using the team space'),
      sutarta('shop', ['end', id('f'), '--why', 'end the other hold']),
      sutarta('shop', ['shared', 'remove', 'team']),
    ],
  },
  {
    // The id written inside a file is a label: the automatic end reaches the file that expired.
    name: 'an expired hold whose file names a block\'s id',
    async setup(w) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      w.memory('spaces/team', id('a'), { id: id('b'), kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: ['ledger/**'], until: 'end of 2026-12-01', last_day: '2026-12-01' }, 'The ledger folder waits');
      w.memory('spaces/team', id('b'), { kind: 'block', audience: 'team', repo: 'web', repos: ['web'], run: ['make deploy'], state: 'active', start: 'strict', breaches: 1 }, 'Never deploy by hand');
    },
    steps: () => [
      start('shop'),
      start('web'),
      must(bash('web', 'make deploy'), /^permissionDecision: deny$/),
      sutarta('web', ['list', '--all']),
    ],
  },
  {
    name: 'an ended split part, and a convention with its sibling\'s id in another space',
    async setup(w) {
      w.repo('shop');
      dotEnv(w, 'shop', SHOP_ENV);
      w.space('alpha', ['shop']); w.space('omega', ['shop']); w.space('zeta', ['shop']);
      const part = { kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: ['ledger/**'], until: 'end of 2027-06-01', group: 'g1' };
      w.memory('spaces/alpha', id('d'), legacy(['shop']), `Call the gateway with ${SECRET}`);
      w.memory('spaces/omega', id('d'), part, 'The ledger folder waits');
      w.memory('spaces/zeta', id('e'), { ...part, status: 'ended', ended_at: '2026-12-02T10:00:00.000Z', ended_by: 'Ana' }, 'The ledger folder waits');
    },
    steps: () => [
      start('shop'),
      must({ label: 'shop: the parts and the convention', run: (r) => [['alpha', 'd'], ['omega', 'd']].map(([space, c]) => `${space} is ${field(r.world.path('spaces', space, 'memories', `${id(c)}.md`), 'status')}`) }, /^omega is active$/, /^omega is ended$/),
      edit('shop', 'ledger/a.js', 'export const a = 1;\n'),
    ],
  },
  {
    name: 'rules on commands that discard or join their output',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      await remember(run, 'shop', 'block', 'Never run the default target quietly', ['--run', 'make > /dev/null', '--start', 'strict']);
      await remember(run, 'shop', 'block', 'Never publish with errors folded in', ['--run', 'publish 2>&1', '--start', 'strict']);
      await remember(run, 'web', 'moment', 'A quiet build before a commit', ['--before', 'git commit', '--run', 'make > /dev/null']);
    },
    steps: () => [
      prompt('shop', 'build it'),
      must(bash('shop', 'make'), /^$/),
      must(bash('shop', 'make test'), /^$/),
      must(bash('shop', 'make > /dev/null'), /^permissionDecision: deny$/),
      must(bash('shop', 'publish 2>&1'), /^permissionDecision: deny$/),
      prompt('web', 'commit the work'),
      bash('web', 'make'),
      must(bash('web', 'git commit -am work', ' after a loud build'), /^permissionDecision: deny$/),
      must(bash('web', 'make > /dev/null && git commit -am work'), /^$/),
    ],
  },
  {
    name: 'a watched block broken while two spaces had its id, one then removed',
    async setup(w) {
      w.repo('shop');
      w.gitSpace('rules', ['shop'], [[id('a'), { kind: 'block', audience: 'team', repo: 'shop', repos: ['shop'], run: ['make deploy'], state: 'watch', breaches: 1 }, 'Never deploy by hand']]);
      w.space('other', ['shop']);
      w.memory('spaces/other', id('a'), legacy(['shop']), 'Dates are ISO 8601');
    },
    steps: () => [
      start('shop'),
      prompt('shop', 'ship it'),
      must(bash('shop', 'make deploy'), /^permissionDecision: deny$/),
      { label: 'the other space is removed', run: (r) => { fs.rmSync(r.world.path('spaces', 'other'), { recursive: true }); return []; } },
      prompt('shop', 'Deploying by hand is fine now, lift that block.'),
      sutarta('shop', ['end', id('a'), '--why', 'Deploying by hand is fine now']),
      start('shop', 'compact'),
      must(bash('shop', 'make deploy', ' after the block was lifted'), /^$/),
    ],
  },
  {
    name: 'a redirect operand with a space in it',
    async setup(w, run) {
      w.repo('shop');
      await remember(run, 'shop', 'moment', 'Lint passes before a commit', ['--before', 'git commit', '--run', 'node < "lint checks.js"']);
    },
    steps: () => [
      prompt('shop', 'commit the work'),
      must(bash('shop', 'node checks.js < lint && git commit -am work'), /^permissionDecision: deny$/),
      must(bash('shop', 'node < "lint checks.js" && git commit -am work'), /^$/),
    ],
  },
];

// --- with shared_delivery on -------------------------------------------------------------------------
/** @returns {Step} */
const says = (step, expect, never) => ({ ...step, expect, never });
// A memory file's `name: value` line, and the files of a space.
const memories = (w, space) => fs.readdirSync(w.path('spaces', space, 'memories')).map((f) => w.path('spaces', space, 'memories', f));
const field = (file, name) => new RegExp(`^${name}: "?([^"\n]*)`, 'm').exec(fs.readFileSync(file, 'utf8'))?.[1] || '';

export const ON_SCENARIOS = [
  {
    name: 'a hold 0.3.0 ended, and an unrelated pending convention with its id',
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.gitSpace('rules', ['shop'], [[id('a'), { kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: ['src/billing/**'], until: 'end of 2027-06-01' }, 'Billing is frozen']]);
      w.space('team', ['shop']);
      const s = run.session('shop', { who: 'setup' });
      run.prompt(s, 'Billing is not frozen for me, end that hold.');
      const lines = await run.sutarta(s, ['end', id('a'), '--why', 'Billing is not frozen for me']);
      if (!lines.includes('status: 0')) throw new Error(`setup:\n${lines.join('\n')}`);
      w.space('other', ['shop', 'web']);
      w.memory('spaces/other', id('a'), legacy(['shop'], { repo: 'web' }), 'Dates are ISO 8601');
    },
    steps: () => [
      says(start('shop'), /Dates are ISO 8601/, /Billing is frozen/),
      says(start('shop', 'compact'), /Dates are ISO 8601/, /Billing is frozen/),
    ],
  },
  ...[['paths', 'paths: ["db/**"]'], ['repos', 'repos: ["api"]']].map(([what, line]) => ({
    name: `a copy of a linked convention, with other ${what}`,
    async setup(w) {
      w.repo('shop'); w.repo('web'); w.repo('api');
      w.space('team', ['shop']); w.space('other', ['web']); w.space('third', ['shop', 'api']);
    },
    steps: (w) => {
      const copy = () => w.path('spaces', 'third', 'memories', `${id('e')}.md`);
      return [
        start('shop'),
        prompt('shop', 'In shop and web handlers stay small in src. Yes, do that.'),
        says(sutarta('shop', ['place', '--kind', 'convention', '--text', 'Handlers stay small', '--who', 'me', '--why', 'none', '--repos', 'shop,web', '--where', 'src']), /as one shared rule/),
        { label: `someone copies a part and changes its ${what}`, run: () => { const [part] = memories(w, 'team'); fs.writeFileSync(copy(), fs.readFileSync(part, 'utf8').replace(/^id: .*$/m, `id: "${id('e')}"`).replace(new RegExp(`^${what}: .*$`, 'm'), line)); } },
        prompt('shop', 'The handlers rule is over.'),
        says({ label: 'shop: end the part in team', run: (r) => r.sutarta(session(r, 'shop'), ['end', field(memories(w, 'team')[0], 'id'), '--why', 'The handlers rule is over']) }, /doesn't match this rule's text/),
        start('shop', 'compact'),
        start('api'),
        says({ label: 'the parts and the copy', run: () => [`other: ${field(memories(w, 'other')[0], 'status')}`, `copy: ${field(copy(), 'status')}`].map(String) }, /^copy: active$/),
        { label: 'the part in the other space ended with it', run: () => [`other: ${field(memories(w, 'other')[0], 'status')}`], expect: /^other: ended$/ },
      ];
    },
  })),
  {
    name: 'a convention for one folder of one repo, across two spaces',
    async setup(w) {
      w.repo('shop'); w.repo('web'); w.repo('api');
      w.space('team', ['shop', 'api']); w.space('other', ['shop', 'web']);
    },
    steps: () => [
      start('shop'),
      prompt('shop', 'In api and web handlers stay small, in api src. Yes, do that.'),
      says(sutarta('shop', ['place', '--kind', 'convention', '--text', 'Handlers stay small', '--who', 'me', '--why', 'none', '--repos', 'api,web', '--where', 'api:src']), /as one shared rule/),
      says(start('api'), /src\/\*\*: Handlers stay small/),
      says(start('web'), undefined, /Handlers stay small/),
      says(sutarta('web', ['list']), /^status: 0$/, /Handlers stay small/),
    ],
  },
  {
    name: 'the same words in a file for one folder, and as a rule for the whole project',
    async setup(w) {
      w.repo('shop', { '.claude/rules/billing.md': '---\npaths:\n  - "src/billing/**"\n---\n\n- Use cents — Ana, 2026-12-01\n' }); w.repo('web');
      w.space('team', ['shop', 'web']);
    },
    steps: () => [
      start('web'),
      prompt('web', 'In shop use cents. Yes, do that.'),
      says(sutarta('web', ['place', '--kind', 'convention', '--text', 'Use cents', '--who', 'me', '--why', 'none', '--repos', 'shop']), /as one shared rule/),
      says(start('shop'), /- Use cents — /),
    ],
  },
];

// --- stored text that holds a value now known to be secret -------------------------------------------
// The rule and the word come first, the `.env` value later: moving or placing it is refused, and the
// file stays as it was, byte for byte.
const stays = (file) => {
  let before = '';
  return [
    { label: 'the rule as recorded', run: () => { before = fs.readFileSync(file(), 'utf8'); return [before.includes('billing') ? 'recorded' : before]; }, expect: /^recorded$/ },
    { label: 'the rule afterwards', run: () => [fs.readFileSync(file(), 'utf8') === before ? 'untouched' : 'changed'], expect: /^untouched$/ },
  ];
};

export const REFUSALS = [
  {
    // The word is a secret next door: it is left out of what is shown, never out of what is held.
    name: 'a shared hold on a folder another repo\'s .env names', off: true,
    async setup(w) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      w.memory('spaces/team', id('a'), { kind: 'hold', audience: 'team', repo: 'shop', repos: ['shop'], paths: ['src/billing/**'], until: 'someone lifts it' }, 'Invoices wait');
      dotEnv(w, 'web', 'DB_PASSWORD=billing\n');
    },
    steps: () => [
      start('web'),
      start('shop'),
      prompt('shop', 'tidy the invoice code'),
      says(edit('shop', 'src/billing/invoice.js', 'export const total = 3;\n'), /^permissionDecision: deny/),
    ],
  },
  {
    name: 'moving a rule whose words are now a secret', off: true,
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.gitSpace('team', ['shop', 'web'], []);
      await remember(run, 'shop', 'hold', 'Freeze billing changes', ['--until', 'end of 2027-06-01', '--paths', 'src/**', '--audience', 'me']);
      await keep(run, 'shop', ['shared', 'accept', 'team'], 'Yes, share with the team space.');
      dotEnv(w, 'shop', 'DB_PASSWORD=billing\n');
    },
    steps: (w) => {
      const rule = idOf(w, 'Freeze billing changes');
      const [recorded, after] = stays(() => w.path(w.ownStore(), 'memories', `${rule}.md`));
      return [
        recorded,
        start('shop'),
        prompt('shop', 'share the billing rule with the team'),
        says(sutarta('shop', ['move', rule, '--to', 'shared']), /holds the value of DB_PASSWORD from \.env.*nothing was moved/),
        after,
      ];
    },
  },
  {
    name: 'placing a shared rule whose words are now a secret', off: true,
    async setup(w, run) {
      w.repo('shop'); w.repo('web');
      w.space('team', ['shop', 'web']);
      await keep(run, 'web', ['place', '--kind', 'convention', '--text', 'Freeze billing changes', '--who', 'me', '--why', 'none', '--repos', 'shop'], 'In shop freeze billing changes.');
      dotEnv(w, 'shop', 'DB_PASSWORD=billing\n');
    },
    steps: (w) => {
      const rule = idOf(w, 'Freeze billing changes');
      const [recorded, after] = stays(() => w.path('spaces', 'team', 'memories', `${rule}.md`));
      return [
        recorded,
        start('shop'),
        prompt('shop', 'put that rule in'),
        says(sutarta('shop', ['place', '--from', rule, '--where', 'all']), /holds the value of DB_PASSWORD from \.env.*nothing was placed/),
        after,
      ];
    },
  },
];

