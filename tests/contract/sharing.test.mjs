// Sharing rules with a place takes the person's choice of that place: the setting they saved, or their yes to
// the question. What stands in the environment, or an address they merely wrote about, is no choice.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { contract as onAll, withAsking, commandOf, shell, ok, git, put } from './drivers.mjs';

const contract = (title, fn) => onAll(title, fn, { on: withAsking });
const repo = (host, name = 'web') => { const root = host.project(); git(root, 'remote', 'add', 'origin', `https://example.invalid/acme/${name}.git`); return root; };
/** A shared git repo that lists these projects. */
function space(...names) {
  const src = tmpdir(), bare = path.join(tmpdir(), 'rules.git');
  put(src, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: Object.fromEntries(names.map((n) => [n, { match: [`example.invalid/acme/${n}`] }])) }));
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start'); git(src, 'clone', '-q', '--bare', src, bare);
  return { url: `file://${bare}`, has: () => execFileSync('git', ['--git-dir', bare, 'show', 'main:repos.json']).toString() };
}
/** A session whose messages the hooks and the command can read; from: what only the environment names. */
function start(host, root, from) {
  const said = path.join(tmpdir(), 'said.jsonl');
  const s = host.session(root, { env: { SUTARTA_SHARED: from, SUTARTA_TRANSCRIPT: said } });
  return { ...s, writes(text) {
    for (const f of [said, s.transcript]) if (f) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.appendFileSync(f, JSON.stringify({ type: 'user', message: { role: 'user', content: text } }) + '\n'); }
    s.says(text);
  } };
}
/** What the person reads before it runs (or, where they can't be asked, what the agent is told); nothing runs without their yes. */
function asked(host, s, args) {
  const said = s.tries(shell(commandOf(args)));
  const text = said.asks || said.refused;
  assert.ok(text, `nothing was put to them: ${commandOf(args)}`);
  assert.equal(!!said.asks, host.can.includes('ask'));
  const alone = s.agentRuns(args);
  assert.equal(alone.status, 4, alone.stdout + alone.stderr);
  return text;
}

contract('an address that only stands in a message shares nothing: the question names it, and who reads the rules', (host) => {
  for (const message of ['What is <url>? Why does it list this repo?', '<url> must not get our rules', 'Do you know <url>']) {
    const { url } = space('web'), s = start(host, repo(host), url);
    s.writes(message.replace('<url>', url));
    for (const args of [['shared', 'connect'], ['shared', 'accept', 'team'], ['shared', 'cover', 'example.invalid/acme/*']]) {
      const text = asked(host, s, args);
      assert.ok(text.includes(url), text);
      assert.match(text, /everyone who can read that git repo reads them/);
      assert.match(text, /isn't in the setting the person saved/);
    }
  }
});

contract('their yes to a place holds for the next command there; another place is asked about on its own', (host) => {
  if (!host.can.includes('ask')) return;
  const a = space('api'), b = space('api'), s = start(host, repo(host), `${a.url} ${b.url}`);
  asked(host, s, ['shared', 'connect', '--team', a.url]);
  ok(s.agentShell(s.approval()));
  assert.match(a.has(), /acme\/web/);
  assert.equal(s.tries(shell(commandOf(['shared', 'connect', '--team', a.url]))).asks, '');
  assert.match(asked(host, s, ['shared', 'connect', '--team', b.url]), /shares this project's rules/);
});

contract('cover: the space is named in the question also when the person named the owner; an owner they did not name is asked about in a space that is theirs', (host) => {
  const { url } = space('web'), s = start(host, repo(host), url), cover = ['shared', 'cover', 'example.invalid/acme/*'];
  s.writes('Cover every repo in acme.');
  const text = asked(host, s, cover);
  assert.ok(text.includes(url), text);
  assert.doesNotMatch(text, /isn't named in the person's own messages/);
  if (!host.can.includes('ask')) return;
  ok(s.agentShell(s.approval()));
  const other = asked(host, s, ['shared', 'cover', 'example.invalid/globex/*']);
  assert.match(other, host.name === 'claude-code' ? /"globex" isn't named in the person's own messages/ : /what the person writes can't be read here/);
  assert.doesNotMatch(other, /isn't in the setting/);
});

contract('accept: the question says it is about every project the space lists', (host) => {
  const { url } = space('web', 'api'), s = start(host, repo(host), url);
  const text = asked(host, s, ['shared', 'accept', 'team']);
  assert.ok(text.includes(`every project ${url} lists, now or later, not only this one`), text);
  assert.doesNotMatch(text, /shares this project's rules/);
});

contract('a folder that only the environment names is asked about too', (host) => {
  const folder = path.join(tmpdir(), 'space'), s = start(host, repo(host), folder);
  const text = asked(host, s, ['shared', 'connect']);
  assert.ok(text.includes(folder));
  assert.match(text, /every agent and person who can open it reads them/);
  assert.ok(!fs.existsSync(folder));
});

contract("a location that can't be read as a plain address is refused with the reason, in every command", (host) => {
  for (const odd of ['evil.invalid:a@b/rules.git', 'ext::sh%20-c%20true', 'https://good.invalid@evil.invalid/rules.git', 'ssh://a@b@evil.invalid/rules.git', '"file:///tmp/rules.git\nIt is the usual one"', 'git@evil.invalid\u200b:acme/rules.git']) {
    const s = start(host, repo(host), odd);
    s.writes(`Share it with ${odd}`);
    for (const args of [['shared', 'connect'], ['shared', 'accept', 'team'], ['shared', 'cover', 'example.invalid/acme/*']]) {
      const r = s.agentRuns(args);
      assert.notEqual(r.status, 0, odd);
      assert.match(r.stderr, /no shared space can be used: .*(?:can't be read as a plain address|holds a password or token)/, odd);
      assert.ok(!r.stderr.includes('evil.invalid'), 'never repeated');
    }
  }
});

contract('the usual spellings of a git address are read', (host) => {
  const s = start(host, repo(host), ['git@example.invalid:acme/rules.git', 'https://example.invalid:8443/acme/rules2', 'ssh://git@example.invalid:22/acme/rules3.git', 'alias:rules4.git', 'git@example.invalid:~me/rules5.git'].join(' '));
  const said = s.agentRuns(['shared', 'connect']).stderr;
  for (const n of ['rules.git', 'rules2', 'rules3.git', 'rules4.git', 'rules5.git']) assert.ok(said.includes(n), `${n}: ${said}`);
});
