// What a find comes upon and changes (core/find.js), as find itself reads its tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { undoes } from '../../core/guards.js';
import { closes } from '../../core/writes.js';

test('a find is judged by what it comes upon: skipped folders, names in brackets, depth and -o', () => {
  const root = tmpdir(), held = path.join(root, '.conf/settings.json');
  fs.mkdirSync(path.join(root, '.conf')); fs.writeFileSync(held, '{}');
  const hits = (command, cwd = root) => undoes(command, cwd, { home: root, copy: null, files: [held] });
  const SED = "-exec sed -i '' 's/a/b/' {} +";
  for (const c of [
    `find . -name '*.md' -not -path './.conf/*' ${SED}`, `find . -not -path './.conf/*' -type f ${SED}`, `find . ! -path '*/.conf/*' -delete`, `find . -not -path '*/.*' -type f -delete`, `find . -path ./.conf -prune -o -type f ${SED}`,
    `find . -name .conf -prune -o -type f -exec rm {} \\;`, `find . \\( -name .git -o -name .conf \\) -prune -o -type f ${SED}`, `find . \\( -name '*.md' -o -name '*.txt' \\) -not -path './x/*' ${SED}`, "find . -path ./.conf -prune -o -name '*.log' -delete",
    `find . -type f -name '*.md' -mtime +3 ${SED}`, `find . -maxdepth 1 -type f ${SED}`, `find src -type f ${SED}`, `find . -type f -print`, 'find . -name .conf -exec chmod 755 {} +', "find . -name '.con?' -exec rm {} +", `cd ${tmpdir()} && find . -type f ${SED}`,
  ]) assert.equal(hits(c), false, c);
  for (const c of [
    `find . -type f ${SED}`, 'find . -type f -delete', `find . -not -name '*.md' -type f ${SED}`, `find . -not -path './other/*' -name '*.json' -delete`, `find . \\( -name '*.md' -o -name '*.json' \\) ${SED}`, `find . -path ./other -prune -o -type f ${SED}`,
    'find . -name .conf -exec rm -rf {} +', 'find . -name .conf -prune -exec rm -rf {} +', 'find . -mtime +3 -delete', "find . -name '*.md' -o -name '*.json' -delete", 'find .conf -name settings.json -exec rm {} \\;', 'find "$D" -type f -delete',
    'find . -type f -exec chmod 000 {} +', `find ${root} -path '*/.conf/*' -delete`,
    'find . -path ./.conf -prune -o -type f -delete', // -delete goes from the bottom up, where -prune holds nothing back (BSD, BusyBox; GNU find refuses it)
  ]) if (!c.includes('$D')) assert.equal(hits(c), true, c);
  assert.equal(hits('find . -type f -delete', path.join(root, '.conf')), true, 'started in the folder itself');
});

test('it reads patterns, depth, home and links as find does, and where it can\'t tell it says so', () => {
  const root = fs.realpathSync(tmpdir()), held = path.join(root, '.conf/settings.json');
  fs.mkdirSync(path.join(root, '.conf')); fs.writeFileSync(held, '{}');
  const hits = (command, files = [held], cwd = root) => undoes(command, cwd, { home: root, copy: null, files });
  for (const c of [
    "find . ! -name '[A-Z]*' -type f -delete", "find . -name '[!A-Z]*' -type f -delete", "find . -name '[^x]*' -type f -delete", "find . -name '[r-t]*' -delete", "find . -name '[]s]*' -delete", "find . -name '[[:lower:]]*' -delete", "find . -not -name '[[:digit:]]*' -type f -delete",
    'find . -name "settings\\.json" -delete', 'find .conf -depth 1 -name settings.json -delete', 'find . -depth +1 -type f -delete', 'find . -nowarn -name settings.json -delete', 'find -f . -name settings.json -delete', 'find -f . -- -name settings.json -delete',
    'find -O3 . -name settings.json -delete', 'find -D stat . -type f -delete', 'find . -someday -name x -delete', "find . -not -path '$X/*' -type f -delete", "find . -regextype egrep -regex '.*json' -delete", 'find . -maxdepth "$N" -type f -delete',
    'find . -mindepth 2 -type f -delete', "find . -newermt '2 days ago' -delete", "find .conf/ -not -path .conf/settings.json -type f -delete", 'find . -size -4k -type f -exec rm {} +',
  ]) assert.equal(hits(c), true, c);
  for (const c of [
    "find . -name '[A-Z]*' -name '[0-9]*' -delete", "find . -name '[!s]*' -type f -delete", "find . -name '[0-9]*' -delete", 'find . -depth 1 -type f -delete', 'find . -depth 1 -name settings.json -delete', 'find . -mindepth 3 -type f -delete', 'find . -maxdepth 1 -nowarn -type f -delete',
    "find . -regextype egrep -path './.conf' -prune -o -type f -exec rm {} +", 'find -f src -- -type f -delete', "find . -type l -delete", 'find . -someday -print', "find . -name '*.log' -printf '%p' -delete",
  ]) assert.equal(hits(c), false, c);

  const home = path.join(process.env.HOME, '.conf-of-find'), mine = path.join(home, 'settings.json');
  fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(mine, '{}');
  for (const c of ['find ~ -path "$HOME/.conf-of-find/*" -delete', 'find $HOME -path "${HOME}/.conf-of-find/*" -delete', 'find ~ -path ~/.conf-of-find/settings.json -delete', 'find ~ -not -path "~/.conf-of-find/*" -type f -delete']) assert.equal(hits(c, [mine]), true, c);
  assert.equal(hits('find ~ -not -path "$HOME/.conf-of-find/*" -type f -delete', [mine]), false);

  // A link: find comes upon the link itself, and upon what it leads to only from there.
  const own = path.join(root, 'link/settings.json');
  fs.mkdirSync(path.join(root, 'dots')); fs.mkdirSync(path.join(root, 'link')); fs.writeFileSync(path.join(root, 'dots/s.json'), '{}'); fs.symlinkSync('../dots/s.json', own);
  for (const c of ['find link -name settings.json -delete', 'find link -type l -delete', 'find dots -type f -delete', 'find -L link -type f -delete']) assert.equal(hits(c, [own]), true, c);
  for (const c of ['find link -type f -delete', 'find .conf -delete']) assert.equal(hits(c, [own]), false, c);
  fs.symlinkSync('dots', path.join(root, 'all')); fs.writeFileSync(path.join(root, 'dots/settings.json'), '{}');
  const through = path.join(root, 'all/settings.json');
  for (const c of ['find . -name all -delete', 'find . -type l -exec rm {} +', 'find dots -delete', 'find -L all -type f -delete']) assert.equal(hits(c, [through]), true, c);
  assert.equal(hits('find link -delete', [through]), false);
});

test('a pattern with many * takes no time', () => {
  const root = tmpdir(), held = path.join(root, `${'a'.repeat(120)}.json`), start = Date.now();
  fs.writeFileSync(held, '{}');
  const hits = (name) => undoes(`find . -name '${name}' -delete`, root, { home: root, copy: null, files: [held] });
  for (const name of ['*'.repeat(30) + 'x', '*a'.repeat(30) + '*x', '[a-c]*'.repeat(20) + 'x']) assert.equal(hits(name), false, name);
  for (const name of ['*'.repeat(30) + 'n', '*a'.repeat(30) + '*n', 'a**.j*n', '*.js*on', '*aa*.*json*']) assert.equal(hits(name), true, name);
  for (const name of ['a*b*n', '*.json*json', '*n?']) assert.equal(hits(name), false, name);
  assert.ok(Date.now() - start < 5000);
});

test('a chmod takes something away only when the owner can no longer read it, or enter the folder', () => {
  const file = (...a) => closes([...a, 'x'], () => false), dir = (...a) => closes([...a, 'x'], () => true);
  for (const m of ['600', '644', '0600', '444', '755', '4755', 'u+rw', 'go-rwx', 'a+r', '-x', '-w', 'u=rw,go=', 'g-r,o-r', '+x', 'u+x,go-w']) assert.equal(file(m), false, m);
  for (const m of ['700', '755', '500', '2750', 'u+rwx', 'go-rwx', 'u=rwX,go=', 'g-x', '-w']) assert.equal(dir(m), false, m);
  for (const m of ['000', '0', '44', '200', 'a-r', 'u-r', '-r', 'u=', 'u=w', '=', '-rwx', '$MODE', 'u=g']) assert.equal(file(m), true, m);
  for (const m of ['600', '644', 'u-x', 'a-x', '-x', 'u=rw']) assert.equal(dir(m), true, m);
  assert.equal(closes(['-R', '644', 'x'], () => false), true, 'also what is under it');
  assert.equal(closes(['-Rv', 'u+w', 'x'], () => false), false);
  assert.equal(closes(['--reference=y', 'x'], () => false), true);
});
