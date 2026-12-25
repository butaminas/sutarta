// A rule on a file holds however the file is spelled, where the disk takes the spellings for one file: SRC/Footer.js is
// src/footer.js on most disks of macOS and Windows, and é is one name written as one character or as two. Where they are
// two files, a rule on one leaves the other alone. What the disk does decides (core/disk.js), not the system's name.
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { CASES, onOneCaseDisk } from '../lib/one-case.mjs';
import { add, contract, edit, git, ok, put, quiet, read, shell, write } from './drivers.mjs';

const hold = (s, paths, text = `Leave ${paths} alone`) => ok(s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'Ana', '--why', 'none', '--until', 'she says so', '--paths', paths));
const block = (s, ...more) => ok(s.sutarta('remember', '--kind', 'block', '--text', 'Never touch it', '--who', 'Ana', '--why', 'none', '--start', 'strict', ...more));
const FOOTER = 'server/footer.js';
function app(host) { const root = host.project(); put(root, FOOTER, 'a\n'); put(root, 'docs/caf\u00e9/a.md', 'a\n'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'more'); return root; }

for (const kind of ['hold', 'block']) contract(`one case: a ${kind} on a file stops every spelling of it, by the tools and by the shell`, (host) => onOneCaseDisk(() => {
  const root = app(host), s = host.session(root), other = path.join(path.dirname(root), path.basename(root).toUpperCase());
  const rule = (...paths) => (kind === 'hold' ? hold(s, paths.join()) : block(s, '--paths', paths.join()));
  rule(FOOTER, 'docs/caf\u00e9/**', 'server/new/**');
  for (const f of ['SERVER/Footer.js', 'server/FOOTER.JS', 'docs/cafe\u0301/a.md', 'docs/CAF\u00c9/new.md', 'server/New/a.js']) {
    assert.ok(s.tries(edit(f)).refused, `edit ${f}`);
    assert.ok(s.tries(write(f, 'x')).refused, `write ${f}`);
    assert.ok(s.tries(shell(`echo x > ${f}`)).refused, `shell ${f}`);
  }
  for (const c of ['cd SERVER && rm Footer.js', 'rm SERVER/*.js', `sed -i '' s/a/b/ ${other}/server/footer.js`, `rm ${other}/server/*.js`, 'rm -r Server']) assert.ok(s.tries(shell(c)).refused, c);
  assert.ok(s.tries(write(path.join(other, FOOTER), 'x')).refused, "the project folder's own spelling");
  for (const f of ['SERVER/Footer.jsx', 'server/other.js', 'docs/cafe/a.md']) quiet(s.tries(write(f, 'x')), f);
}));

contract('one case: a rule written in another spelling than the file has holds for the file', (host) => onOneCaseDisk(() => {
  const s = host.session(app(host));
  hold(s, 'Server/**');
  assert.ok(s.tries(edit(FOOTER)).refused);
  add(s.root, FOOTER, 'b\n');
  assert.ok(s.tries(shell('git checkout .')).refused || !CASES, 'a change in it that git would discard'); // git asks the real disk
}));

contract('one case: a session started in another spelling of the folder has its rules', (host) => onOneCaseDisk(() => {
  const root = app(host), s = host.session(root), other = path.join(path.dirname(root), path.basename(root).toUpperCase());
  hold(s, FOOTER);
  if (CASES) assert.ok(host.session(other, { data: s.data }).tries(edit(FOOTER)).refused);
  assert.ok(s.tries(shell(`cd ${other} && rm ${FOOTER}`)).refused);
}));

contract('one case: a read of the file under another spelling is told of the hold', (host) => onOneCaseDisk(() => {
  const s = host.session(app(host));
  hold(s, `${FOOTER},docs/caf\u00e9/**`);
  for (const f of ['SERVER/Footer.js', 'docs/cafe\u0301/a.md']) assert.match(s.tries(read(f)).context, /on hold/, f);
}), { needs: 'read' });

contract('one case: a block on a command stops it with its script spelled another way', (host) => onOneCaseDisk(() => {
  const s = host.session(app(host));
  block(s, '--run', 'node scripts/db.mjs fresh');
  for (const c of ['node Scripts/DB.mjs fresh', 'cd SCRIPTS && node db.mjs fresh', 'node ./scripts/DB.mjs fresh']) assert.ok(s.tries(shell(c)).refused, c);
  quiet(s.tries(shell('node Scripts/DB.mjs check')));
}));

contract('one case: why, the check before a commit, and what a new rule covers', (host) => onOneCaseDisk(() => {
  const s = host.session(app(host));
  const id = /\d{8}-[0-9a-f]{8}/.exec(hold(s, 'Server/Footer.js').stdout)[0];
  assert.match(ok(s.sutarta('why', 'SERVER/footer.js')).stdout, /On hold/);
  add(s.root, FOOTER, 'b\n'); git(s.root, 'add', '-A');
  assert.equal(s.sutarta('check', '--staged').status, 5);
  const again = (paths) => s.tries(shell(`sutarta remember --kind hold --text 'Leave it alone' --who Ana --why none --until 'she says so' --paths '${paths}' --replaces ${id}`));
  assert.ok(again('ui/**').refused || again('ui/**').asks, 'one that covers less waits for the person');
  const same = again('server/**');
  assert.equal(same.refused + same.asks, '', 'the same file in another spelling is covered');
}));

contract('one case: a hold on [A-Z]*.js is about the files that begin with a capital', (host) => onOneCaseDisk(() => {
  const root = app(host), s = host.session(root);
  put(root, 'comp/index.js', 'a\n'); put(root, 'comp/Menu.js', 'a\n'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'comp');
  const id = /\d{8}-[0-9a-f]{8}/.exec(hold(s, 'comp/[A-Z]*.js').stdout)[0];
  quiet(s.tries(edit('comp/index.js')));
  for (const f of ['comp/Menu.js', 'COMP/Menu.js', 'Comp/New.js']) assert.ok(s.tries(write(f, 'x')).refused, f);
  add(root, 'comp/index.js', 'b\n');
  assert.equal(s.tries(shell('git checkout .')).refused, '', 'the change that goes is in another file');
  const other = s.tries(shell(`sutarta remember --kind hold --text 'Leave comp/[A-Z]*.js alone' --who Ana --why none --until 'she says so' --paths 'comp/[a-z]*.js' --replaces ${id}`));
  assert.ok(other.refused || other.asks, 'it covers other files');
}));

contract('one case: a shared space, and a note about a file', (host) => onOneCaseDisk(() => {
  const root = app(host), space = tmpdir();
  put(root, 'server/auth/login.js', 'a\n');
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  put(space, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
  const env = { SUTARTA_SHARED: space }, s = host.session(root, { env });
  hold(s, FOOTER);
  ok(s.sutarta('remember', '--kind', 'note', '--text', 'The login sends a code', '--who', 'Ana', '--why', 'none', '--about', 'zebra crossing', '--files', 'server/auth/**'));
  const t = host.session(root, { data: s.data, env });
  assert.ok(t.tries(edit('SERVER/Footer.js')).refused);
  assert.match(t.tries(edit('Server/Auth/x.js')).context, /sends a code/);
}));

if (!CASES) contract('two files that differ only in case are two: a rule on one leaves the other alone', (host) => {
  const root = app(host), s = host.session(root);
  put(root, 'SERVER/Footer.js', 'a\n');
  hold(s, FOOTER); block(s, '--run', 'node scripts/db.mjs fresh');
  for (const f of ['SERVER/Footer.js', 'server/Footer.js', 'SERVER/new.js']) { quiet(s.tries(edit(f)), f); quiet(s.tries(shell(`echo x > ${f}`)), f); }
  quiet(s.tries(shell('node scripts/DB.mjs fresh')));
  assert.ok(s.tries(edit(FOOTER)).refused);
  assert.doesNotMatch(s.sutarta('why', 'SERVER/Footer.js').stdout, /On hold/);
});
