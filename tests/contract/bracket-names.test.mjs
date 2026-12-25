// Nuxt, Next and SvelteKit name files and folders with brackets: pages/users/[id].vue, app/[slug]/page.tsx. A rule on one
// is about that file, everywhere rules and paths are compared; a set of letters (file[12].js) goes on being one. Both count at
// once, whatever is on the disk, so files that the letters match (LETTERS) are held too, and never hide the named one.
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { add, contract, edit, get, git, idIn, ok, put, quiet, read, shell, write } from './drivers.mjs';

const VUE = 'pages/users/[id].vue', PAGE = 'app/[slug]/page.tsx', REST = 'app/docs/[[...rest]]/page.tsx', KIT = 'src/routes/[user-id]/+page.svelte';
const NEAR = ['pages/users/index.vue', 'app/about/page.tsx'], LETTERS = ['pages/users/i.vue', 'app/s/page.tsx', 'app/docs/r/page.tsx'];
function site(host) {
  const root = host.project();
  for (const f of [VUE, PAGE, REST, KIT, ...NEAR, ...LETTERS, 'a.txt', 'file1.js', 'file3.js']) put(root, f, 'a\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'site');
  return root;
}
const args = (paths, ...more) => ['remember', '--kind', 'hold', '--text', `Leave ${paths} alone`, '--who', 'Ana', '--why', 'none', '--until', 'she says so', '--paths', paths, ...more];
const hold = (s, paths, ...more) => ok(s.sutarta(...args(paths, ...more)));
const stopped = (s, call, message) => assert.match(s.tries(call).refused, /on hold/, message);

for (const [paths, file] of [[VUE, VUE], [PAGE, PAGE], ['app/[slug]/**', PAGE], ['app/[slug]', PAGE], ['app/docs/[[...rest]]/**', REST], ['src/routes/[user-id]/**', KIT], ['**/[id].vue', VUE]]) {
  contract(`brackets in a name: a hold on ${paths} stops the tools and the shell, and nothing beside it`, (host) => {
    const s = host.session(site(host));
    assert.doesNotMatch(hold(s, paths).stdout, /covers nothing/);
    stopped(s, edit(file)); stopped(s, write(file, 'x'));
    const escaped = file.replace(/[[\]]/g, '\\$&');
    for (const c of [`rm '${file}'`, `rm "${file}"`, `rm ${escaped}`, `rm ${file}`, `echo x > '${file}'`, `sed -i '' s/a/b/ '${file}'`, `cd '${path.dirname(file)}' && rm '${path.basename(file)}'`, `git rm '${file}'`]) stopped(s, shell(c), c);
    const dir = path.dirname(file);
    for (const c of [`cp a.txt '${file}'`, `cp a.txt "${file}"`, `install -m 644 a.txt '${file}'`, `rsync a.txt '${file}'`, `ln -sf a.txt '${file}'`, `ditto a.txt '${file}'`, `mv a.txt '${file}'`, `mv '${file}' b.txt`, `curl -o '${file}' https://example.invalid/a`, `cd '${dir}' && cp ${dir.split('/').map(() => '..').join('/')}/a.txt '${path.basename(file)}'`]) stopped(s, shell(c), c);
    for (const f of NEAR) { assert.equal(s.tries(edit(f)).refused, '', f); assert.equal(s.tries(shell(`rm ${f}`)).refused, '', f); }
    add(s.root, file, 'b\n');
    stopped(s, shell('git checkout .'), 'a change in it that git would discard');
  });
}

contract('brackets in a name: with the folder on hold, a command that names such a file is stopped too', (host) => {
  const s = host.session(site(host));
  hold(s, 'pages/**');
  for (const c of [`rm '${VUE}'`, 'rm pages/users/\\[id\\].vue', `rm ${VUE}`, "cd pages/users && rm '[id].vue'", "touch 'pages/users/[new].vue'"]) stopped(s, shell(c), c);
  for (const c of [`rm '${PAGE}'`, `cat '${VUE}'`]) assert.equal(s.tries(shell(c)).refused, '', c);
});

contract('brackets in a name: something copied into such a folder, with another one there that the letters match', (host) => {
  const s = host.session(site(host));
  put(s.root, 'src/new/x.ts', 'a\n');
  hold(s, 'app/[slug]/**');
  for (const c of ["cp a.txt 'app/[slug]'", "cp a.txt 'app/[slug]/new.txt'", "cp -r src/. 'app/[slug]'", "rsync -a src/ 'app/[slug]/'", "mv a.txt 'app/[slug]/'", "tar xf x.tar -C 'app/[slug]'", "ln -s ../../a.txt 'app/[slug]/l.txt'", "touch 'app/[slug]/new.txt'"]) stopped(s, shell(c), c);
  for (const c of ['cp a.txt app/about', "cp 'app/[slug]/page.tsx' b.tsx", 'cp -r src/. app/about/']) assert.equal(s.tries(shell(c)).refused, '', c);
});

contract('a rule saved as a set of letters does not lapse when something of that very name appears', (host) => {
  const s = host.session(site(host));
  put(s.root, 'pkg1/a.js', 'a\n'); put(s.root, 'pkg2/a.js', 'a\n'); put(s.root, 'pkg3/a.js', 'a\n'); git(s.root, 'add', '-A'); git(s.root, 'commit', '-qm', 'pkgs');
  const id = idIn(hold(s, 'pkg[12]/**,file[12].js'));
  const holds = () => {
    for (const f of ['pkg1/a.js', 'pkg2/a.js', 'file1.js']) { stopped(s, edit(f), f); stopped(s, shell(`rm ${f}`), f); stopped(s, shell(`cp a.txt ${f}`), f); }
    for (const c of ['rm -r pkg[12]', 'rm file[12].js']) stopped(s, shell(c), c);
    for (const f of ['pkg3/a.js', 'file3.js']) assert.equal(s.tries(edit(f)).refused, '', f);
  };
  holds();
  put(s.root, 'pkg[12]/b.js', 'a\n'); put(s.root, 'file[12].js', 'a\n'); // the person did it
  holds();
  stopped(s, edit('pkg[12]/b.js')); stopped(s, edit('file[12].js')); stopped(s, shell("cp a.txt 'pkg[12]/b.js'"));
  add(s.root, 'pkg1/a.js', 'b\n'); git(s.root, 'add', 'pkg1');
  assert.equal(s.sutarta('check', '--staged').status, 5);
  stopped(s, shell('git checkout HEAD -- .'), 'a change in pkg1 that git would discard');
  assert.match(s.sutarta('why', 'pkg1/a.js').stdout, new RegExp(id));
});

contract('a set of letters goes on being one, in a rule and in the shell', (host) => {
  const s = host.session(site(host));
  hold(s, 'file[12].js');
  stopped(s, edit('file1.js')); stopped(s, write('file2.js', 'x')); stopped(s, shell('rm file[13].js')); stopped(s, shell('rm file1.js'));
  quiet(s.tries(edit('file3.js'))); quiet(s.tries(shell('rm file3.js'))); quiet(s.tries(shell('rm file[34].js')));
});

contract('brackets in a name: a block, why, the check before a commit, and what a new rule covers', (host) => {
  const s = host.session(site(host)), id = idIn(hold(s, 'app/[slug]/**'));
  assert.match(ok(s.sutarta('why', PAGE)).stdout, /On hold/);
  assert.doesNotMatch(s.sutarta('why', 'app/about/page.tsx').stdout, /On hold/);
  add(s.root, PAGE, 'b\n'); git(s.root, 'add', '-A');
  assert.equal(s.sutarta('check', '--staged').status, 5);
  git(s.root, 'commit', '-qnm', 'x'); add(s.root, 'app/about/page.tsx', 'b\n'); git(s.root, 'add', '-A');
  assert.equal(s.sutarta('check', '--staged').status, 0);
  const swap = (paths) => s.tries(shell(`sutarta ${args(paths, '--replaces', id).map((a) => `'${a}'`).join(' ')}`));
  for (const less of [PAGE, 'app/s/**']) { const r = swap(less); assert.ok(r.refused || r.asks, less); }
  for (const more of ['app/[slug]/**', 'app/**']) { const r = swap(more); assert.equal(r.refused + r.asks, '', more); }
  ok(s.sutarta('remember', '--kind', 'block', '--text', 'Never touch the user page', '--who', 'Ana', '--why', 'none', '--start', 'strict', '--paths', VUE));
  assert.match(s.tries(edit(VUE)).refused, /Never touch the user page/);
  assert.match(s.tries(shell(`rm '${VUE}'`)).refused, /Never touch the user page/);
});

contract('brackets in a name: a read of the file is told of the hold', (host) => {
  const s = host.session(site(host));
  hold(s, 'app/[slug]/**');
  assert.match(s.tries(read(PAGE)).context, /on hold/);
}, { needs: 'read' });

contract('brackets in a name: a shared space, and a note about such a file', (host) => {
  const root = site(host), space = tmpdir();
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/web.git');
  put(space, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
  const env = { SUTARTA_SHARED: space }, s = host.session(root, { env });
  hold(s, PAGE);
  ok(s.sutarta('remember', '--kind', 'note', '--text', 'The user page sends a code', '--who', 'Ana', '--why', 'none', '--about', 'zebra crossing', '--files', VUE));
  const t = host.session(root, { data: s.data, env });
  stopped(t, edit(PAGE)); stopped(t, shell(`rm '${PAGE}'`));
  assert.match(t.tries(edit(VUE)).context, /sends a code/);
});

contract('brackets in a name: a rule for such a folder is placed in it', (host) => {
  const s = host.session(site(host));
  s.says('Pages in app/[slug] load their data on the server.');
  const { stdout } = ok(s.sutarta('place', '--kind', 'convention', '--text', 'Pages here load their data on the server', '--who', 'me', '--why', 'none', '--where', 'app/[slug]/**'));
  assert.match(stdout, /app\/\[slug\]|app\/\?slug\?/);
  assert.equal(get(s.root, PAGE), 'a\n');
});
