// 0.3.0 and this checkout, given the same data and the same work: whatever one tells the agent, stops
// or writes that the other doesn't has to be in tests/lib/intended.mjs, with why.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkoutBaseline, compare, without } from '../../lib/differential.mjs';
import { SCENARIOS } from '../../lib/corpus.mjs';
import { INTENDED } from '../../lib/intended.mjs';

const baseline = checkoutBaseline();
test.after(() => baseline.remove());

const used = new Set();
const fits = (when, text) => when === undefined || (when instanceof RegExp ? when.test(text) : when === text);

// What differs and isn't allowed: first the pairs that are the same line but for an intended
// rewording (the entry's `same`), then the lines an entry allows to be gone or new.
function unexplained(scenario, step, base, branch) {
  const here = INTENDED.filter((e) => fits(e.scenario, scenario) && fits(e.step, step));
  const gone = without(base, branch), fresh = without(branch, base);
  const reword = (side, line) => here.reduce((l, e) => (e.same?.[side] ? l.replace(...e.same[side]) : l), line);
  const left = [];
  for (const line of gone) {
    const i = fresh.findIndex((other) => reword('branch', other) === reword('base', line));
    if (i < 0) { left.push(['-', line]); continue; }
    for (const e of here) if (e.same && ((e.same.base && line.replace(...e.same.base) !== line) || (e.same.branch && fresh[i].replace(...e.same.branch) !== fresh[i]))) used.add(e.id);
    fresh.splice(i, 1);
  }
  for (const line of fresh) left.push(['+', line]);
  return left.filter(([side, line]) => !here.some((e) => {
    const i = (e.lines || []).findIndex(([s, re]) => s === side && re.test(line));
    if (i >= 0) used.add(`${e.id}:${i}`);
    return i >= 0;
  }));
}

const dump = [];
test.after(() => { if (process.env.DIFFERENTIAL_DUMP) fs.writeFileSync(process.env.DIFFERENTIAL_DUMP, JSON.stringify(dump, null, 1)); });

for (const scenario of SCENARIOS) {
  test(`against 0.3.0: ${scenario.name}`, async (t) => {
    for (const { label, base, branch } of await compare(scenario, baseline.dir)) {
      await t.test(label, () => {
        dump.push({ scenario: scenario.name, step: label, base, branch });
        const left = unexplained(scenario.name, label, base, branch).map(([side, l]) => `${side === '-' ? '0.3.0 only:' : 'this only: '} ${l}`);
        assert.equal(left.length, 0, `differs from 0.3.0 and tests/lib/intended.mjs doesn't say it should:\n${left.join('\n')}`);
      });
    }
  });
}

// An entry that no longer matches anything is a difference that is gone: it must go too.
test('every intended difference still happens', () => {
  const stale = INTENDED.flatMap((e) => [...(e.same && !used.has(e.id) ? [e.id] : []), ...(e.lines || []).flatMap(([side, re], i) => (used.has(`${e.id}:${i}`) ? [] : [`${e.id} ${side} ${re}`]))]);
  assert.deepEqual(stale, []);
  assert.equal(new Set(INTENDED.map((e) => e.id)).size, INTENDED.length, 'ids are distinct');
  // Anchored, so that an entry allows the lines it was written for and no others.
  for (const e of INTENDED) { assert.ok(e.id && e.reason, 'each entry says why'); for (const [, re] of e.lines || []) assert.match(re.source, /^\^.*\$$/, `${e.id}: ${re}`); }
});
