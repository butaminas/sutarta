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
