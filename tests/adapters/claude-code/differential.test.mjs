// The last release and this checkout, given the same data and the same work: whatever one tells the agent, stops
// or writes that the other doesn't has to be in tests/lib/intended.mjs, with why.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { BASELINE, checkoutBaseline, compare, without } from '../../lib/differential.mjs';
import { SCENARIOS } from '../../lib/corpus.mjs';
import { INTENDED, REWORDED } from '../../lib/intended.mjs';

const baseline = checkoutBaseline();
test.after(() => baseline.remove());

const used = new Set(), worded = new Set();
const dump = [];
// What differs at this step, beyond what tests/lib/intended.mjs says differs there, line for line:
// → [side, line] for each difference not listed, and each listed line that didn't differ.
function unexplained(scenario, step, base, branch) {
  base = base.map((l) => REWORDED.reduce((t, w) => { if (t.includes(w.was)) worded.add(w); return t.replaceAll(w.was, w.now); }, l));
  const here = INTENDED.filter((e) => e.scenario === scenario && e.step === step);
  for (const e of here) used.add(e);
  const gone = here.flatMap((e) => e.gone || []), fresh = here.flatMap((e) => e.new || []);
  const got = { '-': without(base, branch), '+': without(branch, base) };
  return [
    ...without(got['-'], gone).map((l) => ['-', l]), ...without(got['+'], fresh).map((l) => ['+', l]),
    ...without(gone, got['-']).map((l) => ['listed, not found: -', l]), ...without(fresh, got['+']).map((l) => ['listed, not found: +', l]),
  ];
}

test.after(() => { if (process.env.DIFFERENTIAL_DUMP) fs.writeFileSync(process.env.DIFFERENTIAL_DUMP, JSON.stringify(dump, null, 1)); });

for (const scenario of SCENARIOS) {
  test(`against ${BASELINE}: ${scenario.name}`, async (t) => {
    const results = await compare(scenario, baseline.dir);
    // A label names one step, so that an entry of the allow-list does too.
    assert.deepEqual(results.map((r) => r.label).filter((l, i, all) => all.indexOf(l) !== i), []);
    for (const { label, expect, base, branch } of results) {
      await t.test(label, () => {
        // The summary at the end names only the step, so each failure says which case it is, as an entry spells it.
        const at = `scenario: ${JSON.stringify(scenario.name)}, step: ${JSON.stringify(label)}`;
        dump.push({ scenario: scenario.name, step: label, base, branch });
        for (const [side, lines] of [['base', base], ['branch', branch]]) {
          if (expect[side]) assert.ok((lines.length ? lines : ['']).some((l) => expect[side].test(l)), `${at}\nthe case doesn't do what it says (${side}, ${expect[side]}):\n${lines.join('\n')}`);
        }
        const left = unexplained(scenario.name, label, base, branch).map(([side, l]) => `${{ '-': `${BASELINE} only:`, '+': 'this only: ' }[side] || side} ${l}`);
        assert.equal(left.length, 0, `${at}\ndiffers from ${BASELINE} and tests/lib/intended.mjs doesn't say it should:\n${left.join('\n')}`);
      });
    }
  });
}

// An entry for a case or a step that is gone must go too (a line that stops differing fails there).
test('every intended difference still happens', () => {
  assert.deepEqual(INTENDED.filter((e) => !used.has(e)).map((e) => `${e.scenario}: ${e.step}`), []);
  assert.deepEqual(REWORDED.filter((w) => !worded.has(w)).map((w) => w.was), []);
  // Each names one step of one case and the lines themselves, no pattern.
  for (const e of INTENDED) {
    assert.ok(e.reason && typeof e.scenario === 'string' && typeof e.step === 'string', 'each entry says which case and why');
    assert.ok([...(e.gone || []), ...(e.new || [])].every((l) => typeof l === 'string'), `${e.scenario}: ${e.step}: lines, not patterns`);
  }
});
