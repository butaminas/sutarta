// What a shell command writes into a folder on hold, also when the line doesn't spell the file out; and what must pass.
// A false alarm in ordinary work is a bug like a write that isn't seen: put the command in the table, on its side.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { gitRepo, tmpdir, worked } from '../helpers.mjs';
import { put } from '../contract/drivers.mjs';
import { checkHoldBash } from '../../core/enforce.js';
import { bashWrites } from '../../core/rules.js';

const FILES = ['src/z.txt', 'src/footer.js', 'src/sub/deep.js', 'lib/z.txt', 'lib/a.js', 'other/b.js', 'z.txt', 'a.txt', 'footer.js', 'tree/src/z.txt', 'tree/b.txt', 'docs/[id].md', 'more/[id].md', 'docs/api.md', 'dist/docs/api.md', 'dist/app.js', 'releases/2/app.js'];
function project() {
  const top = tmpdir(), root = path.join(top, 'app');
  fs.mkdirSync(root);
  const g = gitRepo(root);
  for (const f of FILES) put(root, f, `${f}\n`);
  g('add', '.'); g('commit', '-qm', 'files');
  fs.symlinkSync('src', path.join(root, 'link'));
  fs.symlinkSync('src/z.txt', path.join(root, 'zlink'));
  fs.symlinkSync('src/new.txt', path.join(root, 'newlink'));
  fs.symlinkSync(path.join(root, 'src'), path.join(top, 'outside'));
  // Links that a deploy or a change of layout replaces; docs is what they lead to.
  for (const [at, to] of [['public/docs', '../docs'], ['AGENTS.md', 'docs/api.md'], ['current', 'docs'], ['next', 'releases/2']]) { fs.mkdirSync(path.dirname(path.join(root, at)), { recursive: true }); fs.symlinkSync(to, path.join(root, at)); }
  put(root, 'src/z.txt', 'changed\n'); put(root, 'a.txt', 'changed\n');
  return root;
}
const held = (root, paths, command) => checkHoldBash({
  rules: { hold: [{ meta: { id: '20261225-aaaaaaaa', kind: 'hold', paths, until: 'later', decided_by: ['Ana'], said_at: '2026-12-25', audience: 'me' }, body: 'Leave it' }], block: [], moment: [], task: [] },
  root, cwd: root, command,
})?.deny || '';
const patch = (...lines) => ['*** Begin Patch', ...lines, '*** End Patch'].join('\n');
const URL = 'https://example.invalid/files/z.txt';

function table(paths, { stops, passes }) {
  const root = project();
  for (const c of stops) assert.match(held(root, paths, c), /on hold/, `not seen: ${c} -> ${JSON.stringify(bashWrites(c, { root }))}`);
  for (const c of passes) assert.equal(held(root, paths, c), '', `false alarm: ${c} -> ${JSON.stringify(bashWrites(c, { root }))}`);
}

test('one file on hold: every way to write it that the line shows, and none that leaves it alone', () => table(['src/z.txt'], {
  stops: [
    // On macOS cp puts what is in lib/ there; GNU cp the folder itself, so that src/lib/z.txt is another file.
    ...(process.platform === 'darwin' ? ['cp -r lib/ src/'] : []),
    'cp z.txt src/', 'cp z.txt src', 'cp -t src z.txt', 'cp -vt src z.txt', 'cp a.txt src/z.txt', 'mv z.txt src/', 'mv src/z.txt lib/', 'install -m 644 z.txt src/', 'ditto z.txt src', 'scp host:files/z.txt src/',
    'cp *.txt src/', 'cp lib/* src/', 'cp -r lib/. src/', 'cp -R tree/src .', 'cp -r tree/. .', 'ditto lib src', 'mv src old', 'ln -sf ../a.txt src/z.txt', 'ln -sf ../z.txt src/',
    'rsync -a lib/ src/', 'rsync -t z.txt src/', 'rsync z.txt src/', 'rsync -a tree/ .', 'rsync -a --delete other/ src/', 'rsync -a --remove-source-files src/z.txt out/',
    `curl -o src/z.txt ${URL}`, `curl -sSLo src/z.txt ${URL}`, `cd src && curl -O ${URL}`, `curl --output-dir src -O ${URL}`, `curl -sL ${URL}?raw=1 > src/z.txt`, `wget -P src ${URL}`, `wget -qO src/z.txt ${URL}`, `cd src && wget ${URL}`,
    'tar xf x.tar src/z.txt', 'tar -xzf x.tgz -C src z.txt', 'unzip x.zip src/z.txt', 'unzip -o x.zip z.txt -d src', 'dd if=a.txt of=src/z.txt', 'python3 -m json.tool a.txt src/z.txt',
    // Through a link: to its folder, to the file, from outside the project.
    'cp z.txt link/', 'echo x > link/z.txt', 'tee link/z.txt < a.txt', "sed -i '' s/a/b/ link/z.txt", 'rm link/z.txt', 'rm -rf link/', 'mv z.txt link', 'echo x > zlink', 'cp a.txt zlink', 'touch zlink', `echo x > ../outside/z.txt`, 'rsync -a lib/ ../outside/', 'rsync -a --delete other/ link',
    'git stash', 'cd lib && git stash', 'git stash -- src/', 'git stash -u', 'git stash -m later', 'git stash -- src/z.txt', 'git stash -k -- src/z.txt', 'git stash push -- src/z.txt', 'git stash push -m later src/z.txt', 'git stash save later',
    `apply_patch <<'EOF'\n${patch('*** Update File: src/z.txt', '@@', '-a', '+b')}\nEOF`, `apply_patch '${patch('*** Delete File: src/z.txt')}'`, `cat <<'EOF' | apply_patch\n${patch('*** Update File: a.txt', '*** Move to: src/z.txt')}\nEOF`,
    `cd src && apply_patch <<'EOF'\n${patch('*** Add File: z.txt', '+x (y)')}\nEOF`,
  ],
  passes: [
    ...(process.platform === 'linux' ? ['cp -r lib/ src/'] : []), 'cp -rn lib/. src/',
    'cp a.txt src/', 'cp footer.js src', 'cp *.js src/', 'cp other/* src/', 'cp -r other/. src/', 'mv a.txt src/', 'cp -r lib src/', 'rsync -a other/ src/', 'rsync -t a.txt src/', 'rsync -an lib/ src/', 'rsync -a --exclude z.txt lib/ src/', 'ditto other src', 'rsync -a --delete other src/', 'git mv footer.js src/',
    // Out of the folder, and reading it.
    'cp src/z.txt lib/', 'cp src/z.txt b.txt', 'cp -r src out', 'cp -r src/ out/', 'cp -r src/. out', 'cp link/z.txt b.txt', 'cp zlink b.txt', 'rsync -a src/ out/', 'rsync -a --delete src/ out/', 'scp src/z.txt host:src/', 'ln -s src/z.txt here', 'ln -s src/z.txt', 'tar czf s.tgz src', 'tar cf - src | tar xf - -C /tmp', 'zip -r s.zip src', 'cat src/z.txt > b.txt', 'cat zlink', 'grep x link/z.txt', 'find src -name "*.txt" -exec cp {} out/ \\;',
    // The link itself, not what it leads to.
    'rm zlink', 'rm link', 'mv a.txt zlink', 'ln -sfn lib link', 'perl -pi -e s/a/b/ zlink', 'git stash -- zlink',
    'npm run build', 'cp -r lib/ dist/', 'cp a.txt dist/z.txt', 'rm -rf dist', 'mkdir -p src/new',
    `curl ${URL}`, `curl -O ${URL}`, `cd src && curl -XPOST ${URL}`, `cd src && wget -qO- ${URL}`, `cd src && curl -s -H 'Accept: text/z.txt' -O https://example.invalid/a.txt`, `wget -P lib ${URL}`, `curl -o a.txt ${URL}`,
    'tar tf x.tar', 'tar xf x.tar lib/z.txt', 'tar xf x.tar -C lib', 'tar -xOf x.tar src/z.txt', 'unzip -l x.zip', 'unzip x.zip -d lib', 'unzip x.zip lib/z.txt',
    'git stash -- a.txt', 'git stash push -- a.txt', 'git stash push a.txt', 'git stash -- lib', 'git stash list', 'git stash show', 'git stash drop',
    `apply_patch <<'EOF'\n${patch('*** Update File: lib/z.txt', '@@', '-src/z.txt', '+b')}\nEOF`, `cat > notes.txt <<'EOF'\n${patch('*** Update File: src/z.txt')}\nEOF`,
    // What an archive holds isn't in the line.
    'tar xf x.tar -C src', 'unzip x.zip', 'tar xf x.tar',
  ],
}));

test('a folder on hold: what lands in it is seen also when the line has no names, and nothing beside it', () => table(['src/**'], {
  stops: ['cp a.txt src/', 'cp a.txt link', 'cp -r lib src/', 'cp -r lib/ src/', 'cp -rn lib/. src/', 'cp -r made/ src/', 'cp $FILE src/', 'tar xf x.tar -C src', 'tar xf x.tar --strip-components=1 -C src/sub', 'unzip x.zip -d src', 'unzip x.zip -d link', 'rsync -a host:app/ src/', 'rsync -a --exclude x lib/ src/',
    `wget -P src "$URL"`, 'echo x > newlink', 'git stash -- src', 'git stash push .', `apply_patch <<'EOF'\n${patch('*** Add File: src/new.js', '+x')}\nEOF`],
  passes: ['cp -r src out', 'rsync -a src/ out/', 'cp a.txt lib/', 'cp a.txt .', 'cp -r lib/. .', 'mkdir dist', 'tar xf x.tar', 'tar xf x.tar -C dist', 'unzip x.zip -d vendor', 'rsync -an lib/ src/', 'npm run build', 'cp dist/app.js public/', 'git stash -- a.txt', 'git stash push src/sub', 'cd src && git stash list', 'cd src && scp z.txt host:files/', 'rm newlink'],
}));

test('other kinds of globs: only what the names in the line meet', () => {
  table(['src/*.js'], { stops: ['cp footer.js src/', 'cp *.js src/', 'cp lib/* src/'], passes: ['cp z.txt src/', 'cp *.txt src/', 'tar xf x.tar -C src', 'cp -r tree/src .'] });
  table(['docs/[[]id].md'], { stops: ['cp -r more/. docs/'], passes: ['cp -r lib/. docs/'] });
  table(['src/footer.js'], { stops: ['cp footer.js src/', 'git stash -- src/footer.js'], passes: ['cp a.txt src/', 'git stash', 'git stash -- src', 'git stash -u -- src', 'cp -r lib/. src/'] });
  table(['link/z.txt'], { stops: ['echo x > link/z.txt'], passes: ['cp a.txt lib/'] });
});

test('a link that the line replaces is not followed any more; one that stays is', () => table(['docs/**'], {
  passes: [
    'rm public/docs && ln -s ../lib public/docs', 'rm -f public/docs; ln -s ../docs public/docs', 'unlink public/docs && ln -s ../docs public/docs', 'cd public && rm docs && ln -s ../lib docs', 'git rm -q public/docs && cp -r lib public/docs',
    'rm AGENTS.md && cp api.md AGENTS.md', 'rm AGENTS.md && echo x > AGENTS.md', 'mv AGENTS.md old.md && cp a.txt AGENTS.md', 'git mv AGENTS.md old.md && cp a.txt AGENTS.md',
    'rm -rf current && cp -r lib current', 'rm -rf current && mkdir current && cp -r lib/. current/', 'rm -rf current && cp -rn lib/. current', 'rm current && tar xf x.tar -C current', 'rm -rf public/* && cp -r dist/. public/', 'rm -rf public && cp -r dist public', 'mv public old && mv dist public',
    // How a deploy moves the link on.
    'ln -sfn releases/2 current', 'ln -sfT releases/2 current', 'ln -s releases/2 tmp && mv -Tf tmp current', 'mv -fh next current', 'mv -T next current', 'ln -nfs ../releases/2 public/docs', 'rm -f current && ln -s releases/2 current && cp a.txt current/',
    'ln -sfn releases/2 current && cp a.txt current/', 'ln -s releases/2 tmp && mv -fh tmp current && cp a.txt current/', 'mv -Tf next current; cp a.txt current/', 'git mv -f next current && cp a.txt current/', 'ln -sf ../a.txt AGENTS.md && echo x > AGENTS.md', 'mv -f a.txt AGENTS.md && echo x > AGENTS.md',
    '[ -L public/docs ] || ln -s ../docs public/docs', 'test -e public/docs || ln -s ../docs public/docs', '[[ -L public/docs ]] || ln -s ../docs public/docs', '[ ! -L public/docs ] && ln -s ../docs public/docs', 'if [ ! -e public/docs ]; then ln -s ../docs public/docs; fi', 'if ! [ -L public/docs ]; then ln -s ../docs public/docs; fi',
  ],
  stops: [
    'cp a.txt public/docs/', 'cp a.txt AGENTS.md', 'cp -r lib/. current', 'cp -r dist/. public/', 'mv next current', 'ln -s ../docs public/docs', '[ -L public/docs ] && ln -s ../lib public/docs', '[ -L current ] || ln -s ../docs public/docs',
    'rm public/docs/api.md', 'rm current/api.md && cp a.txt current/api.md', 'rm public/docs && cp a.txt current/', 'cp a.txt public/docs/ && rm public/docs', 'rm AGENTS.md && cp a.txt docs/api.md', 'mv -t public/docs a.txt && cp a.txt public/docs/',
    // The link is still there: only looked at, taken out of the index alone, or in the way of a command that doesn't force.
    '[ -L public/docs ] || ln -s ../docs public/docs; cp a.txt public/docs/', 'if [ ! -e public/docs ]; then ln -s ../docs public/docs; fi; cp a.txt public/docs/', 'git rm --cached public/docs && cp a.txt public/docs/', 'git rm -qn public/docs; cp a.txt public/docs/',
    'ln -sn releases/2 current; cp a.txt current/', 'mv -nh next current; cp a.txt current/', 'ln -sf ../a.txt current/ && cp a.txt current/',
    // The value of an option may be a name that comes again.
    'rsync -a --exclude docs ./ docs', 'rsync -a --exclude app.js dist/docs .', 'rsync -a --exclude app.js lib/. docs/', 'rsync -a --exclude lib lib docs/', 'unzip x.zip -d docs docs',
  ],
}));

test('many copies in one line are read up to a point, and in time', () => {
  const root = project();
  for (let i = 0; i < 1900; i++) put(root, `big/d${i % 40}/f${i}.js`, '');
  const times = (c) => Array.from({ length: 300 }, (_, i) => c(i)).join(' && ');
  const before = worked();
  // Past the point a copy counts for a folder on hold, and not for one file in it.
  assert.equal(held(root, ['src/z.txt'], times((i) => `cp -r big out${i}`)), '');
  assert.equal(held(root, ['src/z.txt'], `${times((i) => `cp big/d1/* out${i}/`)} && cp big/*/* src/`), '');
  assert.equal(held(root, ['src/z.txt'], `cp -r big out && cp -r big out2 && rsync -a lib/ src/`), '');
  assert.equal(held(root, ['src/z.txt'], times((i) => `rm -rf out${i} && mkdir out${i} && cp big/*/* out${i}/`)), '');
  for (let i = 0; i < 2100; i++) put(root, `huge/src/f${i}.js`, '');
  // The files a pattern stands for are counted apart from those in the folders.
  for (const c of ['cp -r huge out && cp *.txt src/', 'cp -r huge out && mv *.txt src/', 'cp huge/src/* *.txt src/', 'cp huge/src/* out/ && cp *.txt src/']) assert.match(held(root, ['src/z.txt'], c), /on hold/, c);
  assert.equal(held(root, ['src/z.txt'], 'cp -r huge out && cp a*.txt src/'), '');
  assert.match(held(root, ['src/z.txt'], 'cp -r huge/src .'), /on hold/, 'a folder put over the one it is in');
  assert.match(held(root, ['src/**'], `${times((i) => `cp -r big out${i}`)} && rsync -a big/ src/`), /on hold/);
  assert.match(held(root, ['src/z.txt'], `${times((i) => `cp -r big out${i}`)} && cp z.txt src/`), /on hold/, 'a file the line names is always seen');
  assert.ok(worked() - before < 6000, `took ${Math.round(worked() - before)} ms`);
});

test('a pattern counts itself where its files are not all known', () => {
  const root = project();
  put(root, 'packs/one/a.txt', ''); put(root, 'far/1/2/3/4/5/6/7/8/z.txt', ''); put(root, 'far/a.txt', '');
  fs.symlinkSync('../lib', path.join(root, 'packs/two')); fs.symlinkSync('round', path.join(root, 'packs/round'));
  for (const c of ['cp packs/*/* src/', 'cp packs/{one,two}/* src/', 'cp far/**/* src/', 'ln -sf ../more/{a,z}.txt src/']) assert.match(held(root, ['src/z.txt'], c), /on hold/, c);
  for (const c of ['cp packs/one/* src/', 'cp packs/o*/* src/', 'cp -r packs/* src/', 'cp a*.txt src/', 'cp far/* src/', 'cp far/**/*.js src/', 'cp packs/*/* out/']) assert.equal(held(root, ['src/z.txt'], c), '', c);
});

test('what the line made before is there for the rest of it', () => table(['src/z.txt'], {
  stops: ['cp z.txt out/ && cp out/* src/', 'mkdir out && mv z.txt out/ && mv out/*.txt src/', 'cp z.txt other/ && cp other/* src/', 'cp z.txt other/ && cp -r other/. src/', 'echo x > other/z.txt; rsync -a other/ src/', 'cp -r tree out && cp -r out/. .', 'tar xf x.tar -C other && cp other/* src/', 'unzip x.zip && cp other/*.txt src/', 'unzip x.zip -d other && cp other/sub/* src/'],
  passes: ['cp a.txt other/ && cp other/* src/', 'cp z.txt lib/ && cp other/* src/', 'cp z.txt other/ && cp *.js src/', 'cp a.txt other/ && cp -r other/. src/', 'tar xf x.tar -C lib && cp a*.txt src/', 'cp z.txt other/ && cp other/*.js src/'],
}));

test('a file that the line removed is not copied on; one that may still be there is', () => {
  table(['docs/api.md'], {
    passes: [
      'rm dist/docs/api.md && rsync -a dist/docs/ docs/', 'mv dist/docs/api.md dist/docs/app.md && rsync -a dist/docs/ docs/', 'rm -rf more && mkdir more && cp a.txt more/ && rsync -a more/ docs/', 'rm -f dist/docs/api.md && cp a.txt dist/docs/ && cp dist/docs/* docs/', 'rm dist/docs/api.md && cp -r dist/docs/. docs/',
      'cp docs/api.md more/ && rm more/api.md && cp more/* docs/', 'rm -rf more/* && cp a.txt more/ && cp more/* docs/',
      // It may have failed: as before for what 0.10.0 never saw either.
      'rm -rf dist/docs; mkdir dist/docs; cp a.txt dist/docs/; rsync -a dist/docs/ docs/', '[ -f dist/docs/api.md ] && rm dist/docs/api.md; rsync -a dist/docs/ docs/', 'rm dist/docs/api.md || true; rsync -a dist/docs/ docs/',
    ],
    stops: [
      // It may not have run, or not have worked.
      ...['rm dist/docs/api.md ||', 'rm dist/docs/api.md;', 'rm dist/docs/api.md || true;', '[ -f x ] && rm dist/docs/api.md;', '(false && rm dist/docs/api.md);', 'true || (true && rm dist/docs/api.md) &&', '! (false && rm dist/docs/api.md) &&', 'if false; then rm dist/docs/api.md; fi &&', 'for f in; do true && rm dist/docs/api.md; done &&', 'f() { rm dist/docs/api.md; } &&', 'rm dist/docs/api.md &', 'sh -c "false && rm dist/docs/api.md";',
        'rm -i dist/docs/api.md &&', 'git rm --cached dist/docs/api.md &&', 'git rm -n dist/docs/api.md &&', 'mv -n dist/docs/api.md a.md &&', 'mv -i dist/docs/api.md a.md &&', 'mv -u dist/docs/api.md a.md &&', "rm -f 'dist/docs/*' &&", 'echo dist/docs/api.md | grep x | xargs rm -f &&', 'rm dist/docs/app.md &&',
        // It is there again.
        'rm dist/docs/api.md && npm run docs &&', 'rm -rf dist/docs && sh build.sh &&', 'rm dist/docs/api.md && git checkout . &&', 'rm dist/docs/api.md && cp docs/api.md dist/docs/ &&', 'rm dist/docs/api.md && echo x > dist/docs/api.md &&', 'rm dist/docs/api.md && echo x > $D/api.md &&', 'rm dist/docs/api.md && cp -rn docs/. dist/docs/ &&', 'rm dist/docs/api.md && mv more/*.md dist/docs/api.md &&',
      ].flatMap((x) => [`${x} cp dist/docs/* docs/`, `${x} cp -r dist/docs/. docs/`]),
      'rm dist/docs/api.md && npm run docs && rsync -a dist/docs/ docs/', 'rm dist/docs/api.md; mv dist/docs new && cp new/* docs/', 'mv dist/docs new && cp new/* docs/',
    ],
  });
  // The shell's * leaves out .env.
  const root = project();
  put(root, 'dist/.env', '');
  for (const c of ['rm -rf dist/* && cp -r dist/. .', 'mv dist/* lib/ && cp -r dist/. .']) assert.match(held(root, ['.env'], c), /on hold/, c);
  // A folder on hold as a whole.
  for (const c of ['rm releases/2/app.js; cp -r releases/2 docs/', 'rm releases/2/app.js; cp -r releases/2/. docs/']) assert.match(held(root, ['docs/**'], c), /on hold/, c);
});

test('a pattern that stands for thousands of files hides none of them', () => {
  const root = project();
  for (let i = 0; i < 2100; i++) put(root, `many/f${i}.txt`, '');
  put(root, 'many/z.txt', '');
  for (const c of ['cp many/* src/', 'mv many/*.txt src', 'cp many/* src/.', 'rsync many/* src/']) assert.match(held(root, ['src/z.txt'], c), /on hold/, c);
  for (const c of ['cp many/f*.txt src/', 'cp many/* out/', 'mv many/* lib/']) assert.equal(held(root, ['src/z.txt'], c), '', c);
  // Past the most that is read, the pattern itself counts where it lands, as for a pattern that nothing matches.
  const read = Array.from({ length: 10 }, () => 'cp many/* out/').join(' && ');
  for (const c of ['cp many/* src/', 'mv many/*.txt src']) assert.match(held(root, ['src/z.txt'], `${read} && ${c}`), /on hold/, c);
  assert.equal(held(root, ['src/z.txt'], `${read} && cp many/* lib/`), '');
});

test('moving thousands of files and writing there again is read in time', () => {
  const root = project(), dirs = ['a', 'b', 'c', 'd', 'e'];
  for (const d of dirs) for (let i = 0; i < 2000; i++) put(root, `parts/${d}/one-of-many-${d}${i}.txt`, '');
  const all = dirs.map((d) => `parts/${d}/*`).join(' ');
  const time = (/** @type {string} */ c) => { const before = worked(); assert.equal(held(root, ['src/z.txt'], c), ''); return worked() - before; };
  const plain = time(`cp ${all} out/ && cp ${all} out/`), moved = time(`mv ${all} out/ && cp ${all} out/`);
  assert.ok(moved < 8 * plain, `${Math.round(moved)} ms, and ${Math.round(plain)} ms when nothing is moved`);
});

test('a script written from a heredoc and run in the same line is read; one that only reads, isn\'t run or is there already is not', () => {
  const root = tmpdir(), PY = "p='src/a.txt'\ns=open(p).read()\nopen(p,'w').write(s)", JS = "import fs from 'node:fs';\nfs.writeFileSync('src/a.txt', 'x');";
  put(root, 'src/a.txt', 'a\n');
  const writes = (line) => bashWrites(line, { root, cwd: root });
  for (const line of [
    `cat > /tmp/x.py <<'E'\n${PY}\nE\npython3 /tmp/x.py`, `cat > /tmp/x.py <<'E'\n${PY}\nE\npython3 -I /tmp/x.py && rm /tmp/x.py`, `cat <<'E' > /tmp/x.mjs\n${JS}\nE\nnode /tmp/x.mjs`,
    `tee /tmp/x.mjs <<'E' >/dev/null\n${JS}\nE\nnode /tmp/x.mjs`, `cat > /tmp/x.sh <<'E'\necho x > src/a.txt\nE\nbash /tmp/x.sh`, `cat > /tmp/x.sh <<'E'\n#!/bin/sh\nrm src/a.txt\nE\nchmod +x /tmp/x.sh && /tmp/x.sh`,
    `cat > /tmp/notes <<'N'\nhello\nN\ncat > /tmp/x.py <<'E'\n${PY}\nE\npython3 /tmp/x.py`,
  ]) assert.ok(writes(line).includes('src/a.txt'), line);
  for (const line of [
    `cat > /tmp/x.py <<'E'\n${PY}\nE`, `cat > /tmp/x.py <<'E'\nprint(open('src/a.txt').read())\nE\npython3 /tmp/x.py`, `cat > /tmp/x.py <<'E'\n${PY}\nE\npython3 /tmp/y.py`,
    `cat > /tmp/x.md <<'E'\n${PY}\nE\ngrep open /tmp/x.md`, 'python3 /tmp/x.py',
    `cat > /tmp/notes <<'N'\n${PY}\nN\ncat > /tmp/x.py <<'E'\nprint(1)\nE\npython3 /tmp/x.py`,
  ]) assert.ok(!writes(line).includes('src/a.txt'), line);
});
