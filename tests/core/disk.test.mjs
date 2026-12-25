// Which spellings of a path are one file: what the disk under the test says, compared with what core/disk.js says of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { asSpelled, meets, realPath, spellingAt } from '../../core/disk.js';
import { onOneCaseDisk } from '../lib/one-case.mjs';
import { matches, reaches } from '../../core/glob.js';

const same = (a, b) => a === b;
const PAIRS = [['footer', 'Footer'], ['caf\u00e9', 'cafe\u0301'], ['caf\u00e9', 'CAF\u00c9'], ['cafe\u0301', 'CAF\u00c9'], ['\u03bf\u03b4\u03bf\u03c3', '\u039f\u0394\u039f\u03a3'], ['\u03c3x', '\u03c2x'], ['\u0131s\u0131', 'isi'], ['\u0130x', 'ix'], ['\u0436', '\u0416'], ['a', 'b'], ['cafe', 'caf\u00e9'], ['stra\u00dfe', 'STRASSE'], ['\u212a', 'k']];

test('two names are one file exactly when this disk finds one under the other', () => {
  for (const [a, b] of PAIRS) {
    const dir = tmpdir(), one = path.join(dir, a), two = path.join(dir, b);
    fs.writeFileSync(one, '');
    const found = fs.existsSync(two);
    assert.equal(meets(two, a, b, same), found, `${a} and ${b}`);
    assert.equal(asSpelled(two), found ? fs.realpathSync.native(two) : two);
    assert.equal(matches(`${a}/**`, `${b}/new/file`, dir), found);
    assert.equal(reaches(`${a}/x/**`, b, dir), found, 'a folder that holds what the rule covers');
  }
});

test('both files there: they stay two', { skip: spellingAt(tmpdir())('A') === 'a' }, () => {
  const dir = tmpdir();
  for (const f of ['src/footer.js', 'SRC/Footer.js', 'src/Footer.js']) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), ''); }
  assert.equal(matches('src/footer.js', 'src/footer.js', dir), true);
  for (const f of ['SRC/Footer.js', 'src/Footer.js', 'SRC/footer.js', 'Src/new.js']) assert.equal(matches('src/**', f, dir) && !f.startsWith('src/'), false, f);
  assert.equal(matches('src/footer.js', 'src/Footer.js', dir), false);
});

test('a path not there yet is read by its nearest folder, a link is followed, and a path that meets nothing asks nothing', () => {
  const dir = tmpdir('Real-'), link = path.join(tmpdir(), 'link');
  fs.mkdirSync(path.join(dir, 'src')); fs.symlinkSync(dir, link);
  assert.equal(realPath(path.join(link, 'src/new/x.js')), path.join(dir, 'src/new/x.js'));
  assert.equal(asSpelled(path.join(link, 'src')), path.join(link, 'src'), 'a link is another path, not another spelling');
  const was = fs.lstatSync; let asked = 0;
  fs.lstatSync = (...a) => { asked++; return was(...a); };
  try { matches('docs/**', 'src/a.js', dir); matches('src/**', 'src/a.js', dir); assert.equal(asked, 0); matches('SRC/**', 'src/a.js', dir); assert.ok(asked > 0); } finally { fs.lstatSync = was; }
});

test('ẞ, ß and ss are one letter where the disk ignores case', () => onOneCaseDisk(() => {
  const dir = tmpdir();
  fs.mkdirSync(path.join(dir, 'legal'));
  assert.equal(matches('legal/stra\u00dfe/**', 'legal/STRA\u1e9eE/x.md', dir), true);
  assert.equal(matches('legal/STRA\u1e9eE/**', 'legal/stra\u00dfe/x.md', dir), true);
}));

test('[...] is about the letters as they are written, on a disk that ignores case too', () => onOneCaseDisk(() => {
  const dir = tmpdir();
  for (const d of ['comp', 'caf\u00e9']) fs.mkdirSync(path.join(dir, d));
  for (const [glob, file, is] of [
    ['comp/[A-Z]*.tsx', 'comp/index.tsx', false], ['comp/[A-Z]*.tsx', 'comp/Index.tsx', true], ['comp/[A-Z]*.tsx', 'COMP/Index.TSX', true],
    ['Comp/[!A-Z]*.tsx', 'comp/Index.tsx', false], ['Comp/[!A-Z]*.tsx', 'comp/index.tsx', true], ['caf\u00e9/[a-c]*/**', 'CAFE\u0301/b/x', true], ['caf\u00e9/[a-c]*/**', 'CAFE\u0301/B/x', false],
  ]) assert.equal(matches(glob, file, dir), is, `${glob} and ${file}`);
}));

test('a folder on which another disk begins: what is in it tells, not the disk above', () => {
  // Above, case doesn't count; on the disk that begins at repo it does.
  const dir = tmpdir(), repo = path.join(dir, 'repo'), was = { lstatSync: fs.lstatSync, readdirSync: fs.readdirSync };
  const files = { [repo]: 2, [path.join(repo, '.git')]: 3, [path.join(dir, 'REPO')]: 2 };
  fs.lstatSync = (p, ...a) => {
    if (!p.startsWith(dir) || p === dir) return was.lstatSync(p, ...a);
    if (!files[p]) throw Object.assign(new Error('none'), { code: 'ENOENT' });
    return { dev: 7, ino: files[p], isDirectory: () => true };
  };
  try {
    assert.equal(matches('src/footer.js', 'src/footer.js', repo), true);
    assert.equal(matches('src/footer.js', 'SRC/Footer.js', repo), false);
    assert.equal(spellingAt(repo)('A'), 'A');
  } finally { Object.assign(fs, was); }
});

test('many files in one folder: the disk is asked once for the folder', () => {
  const dir = tmpdir();
  fs.mkdirSync(path.join(dir, 'src'));
  for (let i = 0; i < 50; i++) fs.writeFileSync(path.join(dir, 'src', `f${i}.js`), '');
  const was = fs.lstatSync; let asked = 0;
  fs.lstatSync = (...a) => { asked++; return was(...a); };
  try { for (let i = 0; i < 50; i++) matches('SRC/**', `src/f${i}.js`, dir); } finally { fs.lstatSync = was; }
  assert.ok(asked < 100, `${asked} questions for 50 files`);
});
