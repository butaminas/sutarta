// Loaded into every Node process of a test run, the test's own too (NODE_OPTIONS, set in ../helpers.mjs): the clock runs
// as always, but it starts at one fixed moment. So a run that crosses midnight, UTC or local, has one day from its first
// line to its last, the same in every process and on both sides of the comparison with the last release.
// No time zone has its midnight between 12:01 and 12:59 UTC, so a test file has 54 minutes.
// File times move along: sutarta compares them with the clock (how old is this lock?). Only the calls that sutarta and
// the tests make are covered: the synchronous ones, without bigint. A shell's own `date` still tells the real day.
const START = Date.parse('2026-12-22T12:05:00Z');
const fs = require('node:fs');
const Real = Date, realNow = Real.now;
const ahead = Number(process.env.TEST_CLOCK_AHEAD ??= String(START - realNow())); // set by the first process, inherited by the rest
const now = () => realNow() + ahead;
Real.now = now;
globalThis.Date = new Proxy(Real, {
  construct: (target, args, as) => Reflect.construct(target, args.length ? args : [now()], as === globalThis.Date ? target : as),
  apply: () => new Real(now()).toString(),
});
Real.prototype.constructor = globalThis.Date;

const TIMES = ['atime', 'mtime', 'ctime', 'birthtime'];
for (const name of ['statSync', 'lstatSync', 'fstatSync']) {
  const real = fs[name];
  fs[name] = (...a) => {
    const st = real(...a);
    if (st && typeof st.mtimeMs === 'number') for (const t of TIMES) {
      const ms = st[`${t}Ms`] += ahead;
      Object.defineProperty(st, t, { value: new Real(ms), configurable: true, enumerable: true, writable: true });
    }
    return st;
  };
}
const back = (t) => (t instanceof Real ? t.getTime() : Number(t) * 1000) / 1000 - ahead / 1000;
for (const name of ['utimesSync', 'lutimesSync', 'futimesSync']) {
  const real = fs[name];
  fs[name] = (f, atime, mtime) => real(f, back(atime), back(mtime));
}
require('node:module').syncBuiltinESMExports();
