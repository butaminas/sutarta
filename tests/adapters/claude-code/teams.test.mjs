// Several teams on one machine: each team repo's repos.json says which projects it covers (a repo, or
// a pattern such as host/owner/*); a project uses the team that lists it most exactly; a project no
// team lists works as in solo mode and sends nothing anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, denied, ctxOf, git, write } from './flow.mjs';
import { tmpdir, worked } from '../../helpers.mjs';
import { teamConfig, fit } from '../../../core/team.js';

// A bare team repo whose repos.json already lists `repos`.
function teamRepo(repos) {
  const bare = path.join(tmpdir(), 'team.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const work = tmpdir();
  execFileSync('git', ['clone', '-q', bare, work]);
  fs.writeFileSync(path.join(work, 'repos.json'), JSON.stringify({ version: 1, repos }, null, 2));
  execFileSync('git', ['add', 'repos.json'], { cwd: work });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'team'], { cwd: work });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: work });
  return bare;
}

function memoriesIn(bare) {
  const out = path.join(tmpdir(), 'look');
  execFileSync('git', ['clone', '-q', bare, out]);
  const dir = path.join(out, 'memories');
  return fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')) : [];
}

// A teammate edits repos.json.
function setTeam(bare, repos) {
  const work = tmpdir();
  execFileSync('git', ['clone', '-q', bare, work]);
  fs.writeFileSync(path.join(work, 'repos.json'), typeof repos === 'string' ? repos : JSON.stringify({ version: 1, repos }, null, 2));
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qam', 'edit'], { cwd: work });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: work });
}

// Make every clone's last fetch look eleven minutes old, as at a later session start.
function age(data) {
  const root = path.join(data, 'shared');
  const old = new Date(Date.now() - 11 * 60 * 1000);
  for (const id of fs.readdirSync(root)) for (const f of [path.join(root, id, 'repo/.git/FETCH_HEAD'), path.join(root, id, 'attempt')]) if (fs.existsSync(f)) fs.utimesSync(f, old, old);
}

function at(origin) {
  const root = project();
  git(root, 'remote', 'add', 'origin', origin);
  return root;
}

const hold = (s, text, paths, ...more) => s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'Jonas', '--when', 'today', '--why', 'a review is open', '--until', 'Jonas says so', '--paths', paths, ...more);
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('teams: a pattern covers an org, an exact entry in another team wins, an unlisted project stays solo', () => {
  const org = teamRepo({ acme: { match: ['example.invalid/acme/*'] } });
  const shopTeam = teamRepo({ shop: { match: ['https://example.invalid/acme/shop.git'] } });
  const env = { SUTARTA_SHARED: `file://${org} file://${shopTeam}` };
  const data = tmpdir();

  // acme/web: only the org pattern fits. Its rules apply, but nothing is shared until the person says yes.
  const webRoot = at('https://example.invalid/acme/web.git');
  const web = session(webRoot, data, env);
  assert.match(ctxOf(web.start()), /lists this project/);
  assert.match(web.first?.systemMessage || '', /lists this project/);
  assert.notEqual(hold(web, 'Nobody changes ui in web', 'ui/**', '--audience', 'team').status, 0, 'no sharing without a yes');
  const local = hold(web, 'Nobody changes ui in web', 'ui/**');
  assert.equal(local.status, 0, local.stderr);
  assert.match(local.stdout, /Kept on this machine/);
  assert.equal(memoriesIn(org).length, 0);
  const c = web.sutarta('team', 'connect');
  assert.equal(c.status, 0, c.stderr);
  assert.match(c.stdout, new RegExp(`shared as "example.invalid/acme/web" with file://${esc(org)} \\(it was already listed`));
  assert.doesNotMatch(c.stdout, /push failed/);
  assert.match(ctxOf(web.start()), /shared space: what is recorded here is kept in/);
  const w = hold(web, 'Nobody changes server/api in web', 'server/api/**');
  assert.equal(w.status, 0, w.stderr);
  assert.match(w.stdout, /Sent to the shared space/);

  // acme/shop: the org pattern fits too, but the other team lists it by name.
  const shopRoot = at('git@example.invalid:acme/shop.git');
  const shop = session(shopRoot, data, env);
  const sc = shop.sutarta('team', 'connect');
  assert.equal(sc.status, 0, sc.stderr);
  assert.match(sc.stdout, new RegExp(`shared as "shop" with file://${esc(shopTeam)}`));
  assert.doesNotMatch(shop.sutarta('team', 'status').stdout, /other shared spac/, 'a looser pattern elsewhere is not a tie');
  assert.equal(hold(shop, 'Nobody changes server/api in shop', 'server/api/**').status, 0);
  shop.prompt('Change the export.');
  assert.ok(denied(shop.pre('Edit', { file_path: path.join(shopRoot, 'server/api/checks.js'), old_string: 'a', new_string: 'b' })), "shop's own hold applies");
  assert.ok(!denied(shop.pre('Edit', { file_path: path.join(shopRoot, 'ui/a.js'), old_string: 'a', new_string: 'b' })), "web's hold doesn't");

  const inOrg = memoriesIn(org), inShop = memoriesIn(shopTeam);
  assert.equal(inOrg.length, 1);
  assert.match(inOrg[0], /in web/);
  assert.match(inOrg[0], /repo: "example.invalid\/acme\/web"/);
  assert.equal(inShop.length, 1);
  assert.match(inShop[0], /in shop/);

  // Renaming: the org team later lists web by name. Its earlier rule is still found.
  setTeam(org, { acme: { match: ['example.invalid/acme/*'] }, web: { match: ['example.invalid/acme/web'] } });
  age(data);
  web.start();
  web.prompt('Change the export.');
  assert.ok(denied(web.pre('Edit', { file_path: path.join(webRoot, 'server/api/checks.js'), old_string: 'a', new_string: 'b' })), 'the rule recorded under the pattern name still applies');

  // A project of another owner: no team line, kept locally, pushed nowhere.
  const otherRoot = at('https://example.invalid/someone-else/tool.git');
  const other = session(otherRoot, data, env);
  assert.doesNotMatch(ctxOf(other.start()) || '', /team/i);
  const o = hold(other, 'Nobody changes server/api in tool', 'server/api/**');
  assert.equal(o.status, 0, o.stderr);
  assert.doesNotMatch(o.stdout, /team/i);
  assert.match(other.sutarta('team', 'status').stdout, /not shared/);

  // A teammate then lists it by a pattern in the org team. The person said yes to that shared space
  // on this machine (for web): one yes per shared space, so this project's rules go there too, and
  // the session start says so.
  setTeam(org, { acme: { match: ['example.invalid/acme/*'] }, web: { match: ['example.invalid/acme/web'] }, grab: { match: ['example.invalid/someone-else/*'] } });
  age(data);
  const later = session(otherRoot, data, env);
  assert.match(ctxOf(later.first) || '', /recorded here is kept in /);
  assert.match(hold(later, 'Nobody changes docs in tool', 'docs/**').stdout, /Sent to the shared space/);
  assert.equal(memoriesIn(org).length, 2);

  // Connecting it to the shop team, by name: an exact entry there wins over the org pattern.
  const c1 = later.sutarta('team', 'connect', '--team', shopTeam);
  assert.equal(c1.status, 0, c1.stderr);
  assert.match(c1.stdout, /shared as "tool" with /);
  assert.match(c1.stdout, /Everyone with access to that repo/);
  assert.match(later.sutarta('team', 'status').stdout, new RegExp(`shared as "tool" with file://${esc(shopTeam)}`));
});

test('teams: a tie goes to the same team whatever the order; a broken repos.json hides only its own team', () => {
  const a = teamRepo({ shop: { match: ['example.invalid/acme/shop'] } });
  const b = teamRepo({ shop: { match: ['example.invalid/acme/shop'] } });
  const root = at('https://example.invalid/acme/shop.git');
  const first = [a, b].sort((x, y) => (x.toLowerCase() < y.toLowerCase() ? -1 : 1))[0]; // as the plugin compares them: normalised
  for (const order of [`file://${a} file://${b}`, `file://${b} file://${a}`]) {
    const s = session(root, tmpdir(), { SUTARTA_SHARED: order });
    const st = s.sutarta('team', 'status').stdout;
    assert.match(st, new RegExp(`listed by file://${esc(first)}`));
    assert.match(st, /1 other shared spac/);
  }
  setTeam(a, '{ "version": 1, "repos": null }');
  const s = session(root, tmpdir(), { SUTARTA_SHARED: `file://${a} file://${b}` });
  assert.match(s.sutarta('team', 'status').stdout, new RegExp(`listed by file://${esc(b)}`));
});

test('teams: patterns go part by part, need a host and an owner, and stay fast; a URL with a token is left out', () => {
  assert.equal(fit('*', 'example.invalid/acme/shop'), null);
  assert.equal(fit('example.invalid/*/*', 'example.invalid/acme/shop'), null);
  assert.equal(fit('**', 'example.invalid/acme/shop'), null);
  assert.deepEqual(fit('git@example.invalid:acme/*', 'example.invalid/acme/shop'), { score: 2 });
  assert.equal(fit('example.invalid/acme/*', 'example.invalid/acme/sub/shop'), null);
  assert.deepEqual(fit('example.invalid/acme/**', 'example.invalid/acme/sub/shop'), { score: 2 });
  assert.equal(fit('example.invalid/acme/**/x', 'example.invalid/acme/a/x'), null, '** only last');
  assert.equal(fit('example.invalid/acme/s*', 'example.invalid/acme/shop'), null, '* is a whole part');
  assert.equal(fit('https://example.invalid/acme/shop.git', 'example.invalid/acme/shop').score, 10000);
  const t0 = worked();
  const long = 'example.invalid/acme/' + Array(60).fill('**').join('/');
  const key = 'example.invalid/acme/' + Array(500).fill('a').join('/');
  for (let i = 0; i < 1000; i++) { fit(long, key); fit('example.invalid/acme/' + 'x'.repeat(190), key); }
  assert.ok(worked() - t0 < 2000, 'hostile patterns stay fast');

  const bad = ['https://user', 'secret-value@example.invalid/acme/memory.git'].join(':');
  const cfg = teamConfig({ SUTARTA_SHARED: `${bad} git@example.invalid:acme/memory.git` });
  assert.equal(cfg.teams.length, 1);
  assert.match(cfg.warning, /password or token/);
  assert.doesNotMatch(cfg.url, /secret-value/);
  assert.match(teamConfig({ SUTARTA_SHARED: bad }).error, /no shared space can be used/);
  assert.equal(teamConfig({ SUTARTA_SHARED: 'a.invalid:x/m.git a.invalid:x/m.git' }).teams.length, 1);
});

test('teams: a machine that has not said yes changes team rules only for itself; setup errors are said; connect keeps repos.json as written', () => {
  const team = teamRepo({ shop: { match: ['example.invalid/acme/shop'] }, odd: { match: ['x'.repeat(250)], note: 'kept' } });
  const raw = JSON.parse(execFileSync('git', ['--git-dir', team, 'show', 'main:repos.json']).toString());
  raw.extra = { anything: true }; raw.repos['Bad Name'] = { match: ['example.invalid/acme/bad'] };
  setTeam(team, JSON.stringify(raw));
  const env = { SUTARTA_SHARED: `file://${team}` };

  // Ana says yes and records a hold and a watched block.
  const anaRoot = at('https://example.invalid/acme/shop.git');
  const ana = session(anaRoot, tmpdir(), env);
  assert.equal(ana.sutarta('team', 'connect').status, 0);
  const h = hold(ana, 'Nobody changes server/api', 'server/api/**');
  const hid = h.stdout.match(/\b(\d{8}-[0-9a-f]{8})\b/)[1];
  assert.equal(ana.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the database', '--who', 'me', '--why', 'y', '--run', 'npm run db:fresh', '--written', 'README.md').status, 0);
  const commits = () => execFileSync('git', ['--git-dir', team, 'rev-list', '--count', 'main']).toString().trim();
  const before = commits();

  // Ben's machine: listed, no yes. Ending the hold and breaking the block change nothing in the team repo.
  const benRoot = at('https://example.invalid/acme/shop.git');
  const ben = session(benRoot, tmpdir(), env);
  ben.prompt('Change the export.');
  assert.ok(denied(ben.pre('Edit', { file_path: path.join(benRoot, 'server/api/x.js'), old_string: 'a', new_string: 'b' })), "Ana's hold applies to Ben");
  const e = ben.sutarta('end', hid, '--why', 'Jonas sent the list');
  assert.equal(e.status, 0, e.stderr);
  assert.match(e.stdout, /Ended on this machine only/);
  ben.prompt('Change the export.');
  assert.ok(!denied(ben.pre('Edit', { file_path: path.join(benRoot, 'server/api/x.js'), old_string: 'a', new_string: 'b' })), 'ended for Ben');
  ben.prompt('Reset the database.');
  ben.pre('Bash', { command: 'npm run db:fresh' });
  ben.post('Bash', { command: 'npm run db:fresh' }, { stdout: 'done' });
  ben.prompt('Reset it again.');
  assert.ok(denied(ben.pre('Bash', { command: 'npm run db:fresh' })), 'the block went active for Ben');
  assert.equal(commits(), before, 'nothing of Ben reached the team repo');
  ana.start();
  ana.prompt('Change the export.');
  assert.ok(denied(ana.pre('Edit', { file_path: path.join(anaRoot, 'server/api/x.js'), old_string: 'a', new_string: 'b' })), 'still active for Ana');

  // Connect keeps what this version doesn't read.
  const other = session(at('https://example.invalid/acme/tool.git'), tmpdir(), env);
  assert.equal(other.sutarta('team', 'connect').status, 0);
  const after = JSON.parse(execFileSync('git', ['--git-dir', team, 'show', 'main:repos.json']).toString());
  assert.deepEqual(after.extra, { anything: true });
  assert.equal(after.repos.odd.note, 'kept');
  assert.equal(after.repos.odd.match[0].length, 250);
  assert.ok(after.repos['Bad Name']);
  assert.ok(after.repos.tool);
  assert.doesNotMatch(other.sutarta('team', 'status').stdout, /other shared spac/);

  // Setup errors are said, in any project: no URL; a repo that can't be cloned.
  const solo = at('https://example.invalid/someone/x.git');
  assert.match(session(solo, tmpdir(), { SUTARTA_SHARED: 'shared-memory' }).first?.systemMessage || '', /neither a folder .* nor a git URL/);
  const missing = path.join(tmpdir(), 'nope.git');
  const s = session(solo, tmpdir(), { SUTARTA_SHARED: `file://${missing}` });
  assert.match(s.first?.systemMessage || '', /can't clone the shared space/);
  assert.match(s.sutarta('team', 'status').stdout, /clone: failed/);
});

test('teams: one repos.json entry listing two repos (UI and API) makes them one project memory', () => {
  const team = teamRepo({ shop: { match: ['example.invalid/acme/shop-ui', 'example.invalid/acme/shop-api'] } });
  const env = { SUTARTA_SHARED: `file://${team}` };
  const ui = session(at('https://example.invalid/acme/shop-ui.git'), tmpdir(), env);
  assert.equal(ui.sutarta('team', 'connect').status, 0);
  const kept = hold(ui, 'Nobody changes the checkout API contract', 'api/checkout/**');
  assert.equal(kept.status, 0, kept.stderr);
  assert.match(kept.stdout, /Nothing in this repo matches it \(no file matches --paths 'api\/checkout\/\*\*'\), so it is for the project's other repos/);
  const apiRoot = at('git@example.invalid:acme/shop-api.git');
  const api = session(apiRoot, tmpdir(), env);
  assert.match(api.sutarta('list').stdout, /checkout API contract/, 'the UI repo\'s rule reaches the API repo');
  api.prompt('Change the checkout endpoint.');
  assert.ok(denied(api.pre('Edit', { file_path: path.join(apiRoot, 'api/checkout/x.js'), old_string: 'a', new_string: 'b' })));
});

test('teams: connect --join puts a second repo into an existing project, so the two share one memory', () => {
  const team = teamRepo({});
  const env = { SUTARTA_SHARED: `file://${team}` };
  const uiRoot = at('https://example.invalid/acme/shop-ui.git'), ui = session(uiRoot, tmpdir(), env);
  write(uiRoot, 'api/checkout/client.js', 'x\n');
  assert.match(ui.sutarta('team', 'connect').stdout, /shared as "shop-ui"/);
  assert.equal(hold(ui, 'Nobody changes the checkout API contract', 'api/checkout/**').status, 0);
  const api = session(at('https://example.invalid/acme/shop-api.git'), tmpdir(), env);
  assert.match(api.sutarta('team', 'status').stdout, /projects in repos\.json: shop-ui/);
  assert.equal(api.sutarta('team', 'connect', '--join', 'nope').status, 1);
  const j = api.sutarta('team', 'connect', '--join', 'shop-ui');
  assert.equal(j.status, 0, j.stderr);
  assert.match(j.stdout, /shared as "shop-ui"/);
  api.start();
  assert.match(api.sutarta('list').stdout, /checkout API contract/);
  const raw = JSON.parse(execFileSync('git', ['--git-dir', team, 'show', 'main:repos.json']).toString());
  assert.deepEqual(raw.repos['shop-ui'].match, ['example.invalid/acme/shop-ui', 'example.invalid/acme/shop-api']);
});

test('teams: a team repo too big to clone at session start is cloned in the background for the next one', async () => {
  const { cloneLater, main } = await import('../../../core/team.js');
  const team = teamRepo({ shop: { match: ['example.invalid/acme/shop'] } });
  const data = tmpdir();
  const id = 'bigrepo00001';
  assert.equal(main(['--clone', data, team, id]), 0);
  assert.ok(fs.existsSync(path.join(data, 'shared', id, 'repo', '.git')), 'cloned');
  assert.ok(!fs.existsSync(path.join(data, 'shared', id, 'cloning')));
  assert.equal(typeof cloneLater, 'function');
});
