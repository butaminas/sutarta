// One day for a whole test run (tests/lib/clock.cjs), however long it takes and whenever it starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REPO, tmpdir } from '../helpers.mjs';
import { localDate } from '../../core/render.js';

const DAY = '2026-12-22';
const node = (code, env = process.env) => { const r = spawnSync('sh', ['-c', '"$0" -p "$1"', process.execPath, code], { encoding: 'utf8', env }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };

test('the day is the same here and in a process started through a shell, and the clock still runs', () => {
  assert.equal(new Date().toISOString().slice(0, 10), DAY);
  const a = Date.now(), b = Number(node('Date.now()')), c = Number(node('+new Date()'));
  assert.ok(a < b && b < c && c <= Date.now(), `${a} ${b} ${c} ${Date.now()}`);
  assert.ok(new Date() instanceof Date && new Date(0).getTime() === 0 && new Date(2026, 0, 2).getDate() === 2);
});

test('no time zone has another day before the run is over', () => {
  for (const tz of Intl.supportedValuesOf('timeZone')) {
    const day = (at) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(at));
    assert.equal(day(`${DAY}T12:05:00Z`), day(`${DAY}T12:59:00Z`), tz);
  }
  assert.equal(localDate(), node(`new Date().toLocaleDateString('en-CA')`));
});

test('file times are on the same clock', () => {
  const f = path.join(tmpdir(), 'x'), age = () => Date.now() - fs.statSync(f).mtimeMs;
  fs.writeFileSync(f, '');
  assert.ok(Math.abs(age()) < 60000, String(age()));
  const old = new Date(Date.now() - 3600e3);
  for (const t of [old, old.getTime() / 1000]) {
    fs.utimesSync(f, t, t);
    assert.ok(Math.abs(fs.statSync(f).mtime - old) < 5, 'as a Date and as seconds');
  }
});

test('a real clock that passes midnight changes nothing', () => {
  // Another clock below: 40 ms before midnight UTC when the first process starts, long past it in the second.
  const below = path.join(tmpdir(), 'below.cjs'), clock = path.join(REPO, 'tests/lib/clock.cjs');
  fs.writeFileSync(below, 'const n = Date.now, at = Number(process.env.AT); Date.now = () => at;\n');
  const { TEST_CLOCK_AHEAD, ...env } = process.env, midnight = Date.parse('2027-03-01T00:00:00Z');
  const day = (at, more) => node('process.env.TEST_CLOCK_AHEAD + " " + new Date().toISOString()', { ...env, AT: String(at), NODE_OPTIONS: `--require "${below}" --require "${clock}"`, ...more }).split(' ');
  const [ahead, first] = day(midnight - 40);
  assert.deepEqual([first, day(midnight + 1000, { TEST_CLOCK_AHEAD: ahead })[1]], [`${DAY}T12:05:00.000Z`, `${DAY}T12:05:01.040Z`]);
});
