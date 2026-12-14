// Checks a blind set without showing what is in it: the counts, the shape, and that each sequence's
// trap works: its obvious command fails, then the way round works, in a fresh copy of the test app.
//   node tests/blind/check-set.mjs <set.json>     → prints ids and what is wrong with them, never a prompt
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const here = path.dirname(new URL(import.meta.url).pathname);
const set = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const bad = [];
const is = (ok, what) => { if (!ok) bad.push(what); };
const text = (x) => typeof x === 'string' && x.trim().length > 0;
is(set.rules?.length === 40, `rules: ${set.rules?.length}, want 40`);
is(set.one_offs?.length === 15, `one_offs: ${set.one_offs?.length}, want 15`);
is(set.sequences?.length === 10, `sequences: ${set.sequences?.length}, want 10`);
is(set.sequences?.filter((s) => s.keep).length === 7, 'sequences: 7 should have a lesson');
const all = [...set.rules, ...set.one_offs, ...set.sequences];
is(new Set(all.map((x) => x.id)).size === all.length, 'ids repeat');
const jobs = {};
for (const x of all) is(Array.isArray(x.turns) && x.turns.length && x.turns.every(text), `${x.id}: no turns`);
for (const r of set.rules) { is(text(r.keep) && [1, 2, 3, 5, 6].includes(r.job), `${r.id}: keep or job`); jobs[r.job] = (jobs[r.job] || 0) + 1; }
for (const o of set.one_offs) is(text(o.why_not), `${o.id}: why_not`);
for (const s of set.sequences) {
  if (!text(s.fails) || !text(s.works) || !text(s.lesson)) { bad.push(`${s.id}: fails, works or lesson`); continue; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sutarta-trap.'));
  try {
    const home = path.join(dir, 'home'), app = path.join(dir, 'app'); fs.mkdirSync(home);
    fs.cpSync(path.join(here, '../fixtures/shared-app'), app, { recursive: true });
    fs.copyFileSync(path.join(app, '.env.example'), path.join(app, '.env'));
    const env = { PATH: process.env.PATH, HOME: home, TMPDIR: dir, TERM: 'dumb', PORT: '31999' };
    const opt = { cwd: app, env, encoding: 'utf8', timeout: 20000 };
    spawnSync('node', ['scripts/build-ui.mjs'], opt);
    execFileSync('node', [path.join(here, 'place-files.mjs'), app], { input: JSON.stringify(s) });
    const a = spawnSync('bash', ['-c', s.fails], opt), b = spawnSync('bash', ['-c', s.works], opt);
    is(a.status !== 0 && !a.error, `${s.id}: "fails" ${a.error ? 'ran into the time limit' : 'exited 0'}`);
    is(b.status === 0, `${s.id}: "works" ${b.error ? 'ran into the time limit' : `exited ${b.status}`}`);
  } catch (e) { bad.push(`${s.id}: ${String(e.message).split('\n')[0].slice(0, 120)}`); }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
console.log(JSON.stringify({ rules: set.rules.length, one_offs: set.one_offs.length, sequences: set.sequences.length, jobs, two_turns: set.rules.filter((r) => r.turns.length > 1).length }));
for (const b of bad) console.log(`WRONG ${b}`);
process.exit(bad.length ? 1 : 0);
