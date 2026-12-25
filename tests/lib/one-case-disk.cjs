// Preloaded (node --require): the disk ignores case and the form an accented letter is written in, as macOS does. A
// name that isn't there is looked up among its neighbours, and the real path gives it as they have it. For Linux, where
// CI runs; on a disk that does so itself it changes nothing. git and the shell still see the disk as it is.
const fs = require('node:fs'), path = require('node:path');
const real = { readdirSync: fs.readdirSync, lstatSync: fs.lstatSync, native: fs.realpathSync.native };
const there = (p) => { try { return !!real.lstatSync(p, { throwIfNoEntry: false }); } catch { return false; } };
const one = (s) => s.normalize('NFC').toLowerCase();
function find(p) {
  if (typeof p !== 'string' || !path.isAbsolute(p) || there(p)) return p;
  const up = path.dirname(p);
  if (up === p) return p;
  const dir = find(up), name = path.basename(p);
  let names = [];
  try { names = real.readdirSync(dir); } catch { /* not there, or a file */ }
  return path.join(dir, names.includes(name) ? name : names.find((n) => one(n) === one(name)) || name);
}
for (const name of ['lstatSync', 'statSync', 'existsSync', 'readFileSync', 'readdirSync']) { const was = fs[name]; fs[name] = (p, ...a) => was(find(p), ...a); }
fs.realpathSync.native = (p, ...a) => real.native(find(p), ...a);
require('node:module').syncBuiltinESMExports();
