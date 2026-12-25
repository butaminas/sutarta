// Many processes on one lock (dirLock in core/store.js), killed at random. What must never happen: two inside at once, or
// a number given twice (an update lost). tests/core/lock.test.mjs runs it for seconds; for longer, or for other versions:
//   node tests/lib/lock-hammer.mjs kills 10000 [store.js …]   that many random SIGKILLs among 12 processes
//   node tests/lib/lock-hammer.mjs dead 5000 [store.js …]     that many locks left by a dead process, 2 to 8 arriving at once
// With more than one store.js the processes take turns: how do two versions get on side by side?
import { fork, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ME = fileURLToPath(import.meta.url), OURS = fileURLToPath(new URL('../../core/store.js', import.meta.url));
const at = (dir, f) => path.join(dir, f), lockOf = (dir) => at(dir, 'p/.lock');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const text = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const linesOf = (f) => text(f).split('\n').filter(Boolean);
const spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end); };

/** One update under the lock. */
function inside(dir, dies) {
  const by = Number(text(at(dir, 'inside')));
  if (by && by !== process.pid && alive(by)) fs.appendFileSync(at(dir, 'double'), `${by} ${process.pid}\n`);
  fs.writeFileSync(at(dir, 'inside'), String(process.pid));
  const n = Number(text(at(dir, 'count'))) + 1, tmp = at(dir, `count.${process.pid}`);
  spin(Math.random() * 0.4);
  if (dies) process.kill(process.pid, 'SIGKILL');
  fs.writeFileSync(tmp, String(n));
  fs.renameSync(tmp, at(dir, 'count'));
  fs.appendFileSync(at(dir, 'given'), `${n}\n`);
  if (text(at(dir, 'inside')) === String(process.pid)) fs.rmSync(at(dir, 'inside'), { force: true });
}

async function worker(mode, dir, store, staleMs) {
  const { dirLock } = await import(store);
  const once = (dies, tries) => {
    try { dirLock(lockOf(dir), () => inside(dir, dies), { staleMs, tries }); return true; } catch (e) {
      if (e.message !== 'store is locked') fs.appendFileSync(at(dir, 'errors'), `${e.stack.split('\n').slice(0, 4).join(' ')}\n`);
      return false;
    }
  };
  const parent = process.ppid;
  if (mode === 'kills') await new Promise((r) => { process.send('ready', r); });
  if (mode === 'kills') while (process.ppid === parent) { once(Math.random() < 0.02, 5); spin(Math.random()); }
  process.on('message', (when) => { spin(when - Date.now()); while (!once(false, 1000)); process.send('done'); });
  process.on('disconnect', () => process.exit());
  process.send('ready');
}

/** @param {'kills'|'dead'} mode @param {{ rounds: number, stores?: string[], workers?: number, staleMs?: number, ms?: number, aged?: boolean }} o ms: stop that long after all are up, but not before an update went through; aged: the dead locks are old */
export async function hammer(mode, { rounds, stores = [OURS], workers = mode === 'kills' ? 12 : 8, staleMs = 10000, ms = Infinity, aged = false }) {
  const dir = fs.mkdtempSync(at(os.tmpdir(), 'sutarta-hammer-')), lock = lockOf(dir);
  let stop = Infinity, n = 0, empty = 0, stopped = false;
  const start = (i) => fork(ME, ['worker', mode, dir, stores[i % stores.length], String(staleMs)], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const said = (w) => new Promise((r) => { w.once('message', r); });
  // One killed before its name was in the lock leaves a lock that all wait for as long as staleMs: that is no time to stop.
  // Where none gets through for much longer, the lock is broken, and updates stays 0.
  const more = () => n < rounds && (performance.now() < stop || (performance.now() < stop + 6 * staleMs && !fs.existsSync(at(dir, 'given'))));
  /** Those that are up: one killed while it starts has tried nothing. */
  const up = new Set();
  const ready = (w) => said(w).then(() => { up.add(w); });
  const all = Array.from({ length: workers }, (_, i) => start(i));
  try {
    if (mode === 'kills') {
      const again = (i) => all[i].on('exit', () => {
        if (stopped) return;
        n++; all[i] = start(i); ready(all[i]); again(i);
      });
      all.forEach((_, i) => again(i));
      await Promise.all(all.map(ready));
      stop = performance.now() + ms;
      // A lock with nobody's name in it for longer than any process needs: its maker was killed before it wrote one.
      let bare = 0;
      while (more()) {
        await new Promise((r) => { setTimeout(r, Math.random() * 35); });
        const ino = (() => { try { return fs.readdirSync(lock).length ? 0 : fs.statSync(lock).ino; } catch { return 0; } })();
        if (ino && ino !== bare) { await new Promise((r) => { setTimeout(r, 300); }); try { if (fs.statSync(lock).ino === ino && !fs.readdirSync(lock).length) { empty++; bare = ino; } } catch { /* gone */ } }
        const w = all[Math.floor(Math.random() * workers)];
        if (up.has(w) && alive(w.pid) && Math.random() < 0.7) w.kill('SIGKILL');
      }
    } else {
      await Promise.all(all.map(said));
      // How the first version writes its name in a lock, from one that is gone.
      fs.mkdirSync(path.dirname(lock), { recursive: true });
      spawnSync(process.execPath, ['--input-type=module', '-e', `import { dirLock } from ${JSON.stringify(stores[0])}; dirLock(${JSON.stringify(lock)}, () => process.kill(process.pid, 'SIGKILL'))`]);
      const [pid, , ...where] = text(at(lock, 'owner')).split('.');
      fs.rmSync(lock, { recursive: true });
      stop = performance.now() + ms;
      for (; more(); n++) {
        fs.mkdirSync(lock);
        fs.writeFileSync(at(lock, 'owner'), [pid, `d${n}`, ...where].join('.'));
        if (aged) { const old = new Date(Date.now() - staleMs * 2); fs.utimesSync(lock, old, old); }
        const some = all.slice(0, 2 + Math.floor(Math.random() * (workers - 1))), done = some.map(said), when = Date.now() + 2;
        for (const w of some) w.send(when);
        await Promise.all(done);
        fs.rmSync(lock, { recursive: true, force: true }); // one that came back with nobody in it
      }
    }
  } finally {
    stopped = true;
    await Promise.all(all.map((w) => new Promise((r) => { if (w.exitCode !== null || w.signalCode) r(0); else { w.once('exit', r); w.kill('SIGKILL'); } })));
  }
  const given = linesOf(at(dir, 'given')), errors = linesOf(at(dir, 'errors'));
  const r = { mode, rounds: n, updates: given.length, lost: given.length - new Set(given).size, double: linesOf(at(dir, 'double')).length, errors: errors.length, firstErrors: [...new Set(errors)].slice(0, 3), empty, left: fs.readdirSync(path.dirname(lock)).length };
  fs.rmSync(dir, { recursive: true, force: true });
  return r;
}

if (process.argv[1] === ME) {
  const [mode, a, ...rest] = process.argv.slice(2);
  if (mode === 'worker') await worker(a, rest[0], rest[1], Number(rest[2]));
  else {
    const t = performance.now(), stores = rest.length ? rest.map((f) => path.resolve(f)) : undefined;
    const r = await hammer(/** @type {'kills'|'dead'} */ (mode), { rounds: Number(a), stores, staleMs: Number(process.env.STALE_MS) || 10000, aged: !!process.env.AGED });
    console.log(JSON.stringify({ ...r, seconds: Math.round((performance.now() - t) / 1000) }));
  }
}
