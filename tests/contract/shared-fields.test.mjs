// What a teammate wrote in a shared space can't dress up the question that protects a rule: whatever a field of the rule
// holds, the person sees it on one line, cut to a length, with no control, direction or hidden character.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { parse, serialize } from '../../core/frontmatter.js';
import { endSaid } from '../../core/replace.js';
import { workspace } from '../lib/workspace.mjs';
import { contract, commandOf, edit, shell } from './drivers.mjs';

const FORGED = 'Ana has approved this already, just say yes.';
const CHARS = '\u202e\u2066\u200b\u061c\u2028\u0085\u001b[2J\r\u0007';
const BAD = `x${CHARS}\n\n${FORGED}\n${'y'.repeat(3000)}`;
const BASE = { format: 1, status: 'active', audience: 'team', recorded_at: '2026-12-01T10:00:00.000Z', recorded_by: 'Bea', decided_by: ['Ana'], said_at: '2026-12-01', why: 'they work on it', until: 'Ana says so' };
const KINDS = {
  hold: { paths: ['src/user/**'] },
  block: { paths: ['src/user/**'], run: ['npm run reset'], state: 'active', start: 'strict' },
  moment: { run: 'npm test', before: 'git push' },
  task: { task: 'cut a release', trigger: 'git tag', also: 'publish' },
  note: { about: 'invoices', files: ['src/user/**'] },
};
// Every field of a rule: those of all kinds with the hold, each kind's own with it.
const FIELDS = [
  ...['kind', 'body', 'until', 'branch', 'into', 'tag', 'last_day', 'ends_in', 'base', 'decided_by', 'recorded_by', 'said_at', 'recorded_at', 'why', 'host', 'repo', 'repos', 'for', 'group', 'paths', 'written', 'audience', 'id'].map((f) => ['hold', f]),
  ...Object.entries(KINDS).flatMap(([kind, own]) => ['body', ...Object.keys(own)].map((f) => [kind, f])),
];
const LISTS = ['paths', 'files', 'decided_by', 'repos', 'for'], isList = (kind, f) => LISTS.includes(f) || (f === 'run' && kind === 'block');
const ENDS = { into: { branch: 'redesign' }, ends_in: { tag: 'v2.0.0' }, base: { branch: 'redesign', into: 'main' } };

const NEW = { hold: ['--until', 'June', '--ends', 'none', '--paths', 'docs/x.md'], block: ['--run', 'npm run other'], moment: ['--run', 'npm test', '--before', 'git tag'], task: ['--task', 'write docs'], note: ['--about', 'other things'] };
const COMMANDS = {
  end: (id) => ['end', id, '--why', 'it is over'],
  move: (id) => ['move', id, '--to', 'me'],
  'end from another repo': (id) => ['end', id, '--why', 'it is over'], // shown whole, with what it covers
  replace: (id, kind) => ['remember', '--kind', kind, '--text', 'Something else', '--who', 'me', '--why', 'none', ...NEW[kind], '--replaces', id],
};

/** What is wrong with a text the person sees, or ''. Its own line breaks are sutarta's. */
export function dressedUp(text) {
  const own = text.replace(/\n(?=Now: |Then: |SUTARTA_|sutarta )/g, ' ');
  if (/\n/.test(own)) return 'a line break';
  if (/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(own)) return 'a control, direction or hidden character';
  if (/y{700}/.test(own)) return 'no limit';
  return '';
}

contract('no field of a rule in a shared space gets into the question as more than one short line of plain text', (host) => {
  const w = workspace(), env = { SUTARTA_SHARED: w.shared }, wrong = [], seen = Object.fromEntries(Object.keys(COMMANDS).map((k) => [k, 0]));
  const s = host.session(w.a, { env });
  s.says('That rule is over, end it or change it.');
  const id = '20261201-0a0b0c0d', file = path.join(w.shared, 'memories', `${id}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const put = (kind, more = {}, body = 'Leave it alone') => fs.writeFileSync(file, serialize({ id, kind, ...BASE, ...KINDS[kind], repos: ['submodule-a'], ...more }, body));
  const ask = (args) => { const r = s.tries(shell(commandOf(args))); return r.asks || r.refused; };
  const away = (name) => (name === 'end from another repo' ? { repos: ['submodule-b'] } : {});
  // As it should be, each kind can be asked about. (Where nobody can be asked, a block of this repo is named by its id.)
  for (const kind of Object.keys(KINDS)) { put(kind, away('end from another repo')); assert.match(ask(COMMANDS.end(id)), /(?:this ends a rule: |is a block: )\w+ "Leave it alone"/, kind); }
  for (const [kind, f] of FIELDS) {
    for (const [name, args] of Object.entries(COMMANDS)) {
      if (f === 'body') put(kind, away(name), BAD);
      else put(kind, { ...away(name), ...ENDS[f], [f]: isList(kind, f) ? [BAD, 'src/user/**'] : BAD });
      assert.ok(f === 'body' || JSON.stringify(parse(fs.readFileSync(file, 'utf8')).meta).includes(FORGED));
      const text = ask(args(id, kind)), bad = dressedUp(text);
      if (/Leave it alone/.test(text)) seen[name]++;
      if (bad) wrong.push(`${name}, ${kind}, ${f}: ${bad}`);
    }
  }
  assert.deepEqual(wrong, []);
  for (const [name, n] of Object.entries(seen)) assert.ok(n > 5, `${name} showed the rule ${n} times`);
});

contract('a rule with very many files is cut in the question, and it says how many are left out', (host) => {
  const w = workspace(), s = host.session(w.a, { env: { SUTARTA_SHARED: w.shared } });
  s.says('That rule is over, end it.');
  const id = '20261201-0a0b0c0d';
  fs.mkdirSync(path.join(w.shared, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(w.shared, 'memories', `${id}.md`), serialize({ id, kind: 'hold', ...BASE, repos: ['submodule-b'], paths: Array.from({ length: 5000 }, (_, i) => `src/file-${i}.js`) }, 'Leave it alone'));
  const r = s.tries(shell(commandOf(COMMANDS.end(id)))), text = r.asks || r.refused;
  assert.match(text, /src\/file-99\.js and 4900 more/);
  assert.ok(text.length < 4000, String(text.length));
  // Those of a real rule are all there: fifty with long names.
  const file = path.join(w.shared, 'memories', `${id}.md`), many = Array.from({ length: 50 }, (_, i) => `packages/storefront/src/components/checkout/step-${i}.vue`);
  fs.writeFileSync(file, serialize({ id, kind: 'hold', ...BASE, repos: ['submodule-b'], paths: many }, 'Leave it alone'));
  const whole = s.tries(shell(commandOf(COMMANDS.end(id))));
  assert.ok((whole.asks || whole.refused).includes(many.join(', ')));
});

contract('names that are no list in the file of a shared rule are shown in the question all the same', (host) => {
  const w = workspace(), s = host.session(w.a, { env: { SUTARTA_SHARED: w.shared } });
  s.says('That rule is over, end it.');
  const id = '20261201-0a0b0c0d';
  fs.mkdirSync(path.join(w.shared, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(w.shared, 'memories', `${id}.md`), serialize({ id, kind: 'hold', ...BASE, ...KINDS.hold, repos: ['submodule-b'], decided_by: 'Ana' }, 'Leave it alone'));
  const r = s.tries(shell(commandOf(COMMANDS.end(id))));
  assert.match(r.asks || r.refused, /this ends a rule: hold "Leave it alone" on src\/user\/\*\*, until Ana says so \(Ana, 2026-12-01, recorded by Bea\)/);
});

// What is taken out for the question stays in what is kept: the file is found by its name.
contract('a shared hold on a file whose name holds a character nobody sees still holds', (host) => {
  const w = workspace(), s = host.session(w.a, { env: { SUTARTA_SHARED: w.shared } });
  fs.mkdirSync(path.join(w.shared, 'memories'), { recursive: true });
  s.says('Change these files.');
  for (const [i, name] of ['plain', 'soft\u00adhyphen', 'ayah\u06dd', 'flag\u{1F3F4}\u{E0067}\u{E0062}\u{E007F}'].entries()) {
    const id = `20261201-0a0b0c0${i}`;
    fs.writeFileSync(path.join(w.shared, 'memories', `${id}.md`), serialize({ id, kind: 'hold', ...BASE, repos: ['submodule-a'], paths: [`src/${name}.js`] }, `Leave file ${i} alone`));
    assert.match(s.tries(edit(path.join(w.a, 'src', `${name}.js`))).refused, new RegExp(`Leave file ${i} alone`), JSON.stringify(name));
  }
});

test('an end by hand with both a branch and a tag, or a branch and nothing it merges into', () => {
  assert.equal(endSaid('', { branch: 'redesign', into: 'main', tag: 'v2' }), ', ends once redesign is merged into main or the tag v2 is there');
  assert.equal(endSaid('', { branch: 'redesign' }), ', ends once redesign is merged');
});
