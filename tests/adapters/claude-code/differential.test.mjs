// 0.3.0 and this checkout, given the same data and the same work: whatever one tells the agent, stops
// or writes that the other doesn't has to be in tests/lib/intended.mjs, with why.
import { checkMoment, momentBookkeeping } from '../../../core/enforce.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openStore } from '../../../core/store.js';
import { reread } from '../../../core/secretset.js';
import { cases, runCollisions } from '../../lib/collisions.mjs';
import { identify } from '../../../core/project.js';
import { checkoutBaseline, compare, runOn, without, World } from '../../lib/differential.mjs';
import { SCENARIOS, ON_SCENARIOS, REFUSALS, DOTENVS } from '../../lib/corpus.mjs';
import { INTENDED } from '../../lib/intended.mjs';

const baseline = checkoutBaseline();
test.after(() => baseline.remove());

const used = new Set();
const dump = [];
// What differs at this step, beyond what tests/lib/intended.mjs says differs there, line for line:
// → [side, line] for each difference not listed, and each listed line that didn't differ.
function unexplained(scenario, step, base, branch) {
  const here = INTENDED.filter((e) => e.scenario === scenario && e.step === step);
  for (const e of here) used.add(e);
  const gone = here.flatMap((e) => e.gone || []), fresh = here.flatMap((e) => e.new || []);
  const got = { '-': without(base, branch), '+': without(branch, base) };
  return [
    ...without(got['-'], gone).map((l) => ['-', l]), ...without(got['+'], fresh).map((l) => ['+', l]),
    ...without(gone, got['-']).map((l) => ['listed, not found: -', l]), ...without(fresh, got['+']).map((l) => ['listed, not found: +', l]),
  ];
}

for (const scenario of [...ON_SCENARIOS, ...REFUSALS]) {
  test(`${scenario.off ? 'refused' : 'with shared_delivery on'}: ${scenario.name}`, async (t) => {
    for (const { label, expect, never, lines } of await runOn(scenario, baseline.dir)) {
      await t.test(label, () => {
        if (expect) assert.ok(lines.some((l) => expect.test(l)), `expected ${expect}:\n${lines.join('\n')}`);
        if (never) assert.ok(!lines.some((l) => never.test(l)), `never ${never}:\n${lines.join('\n')}`);
      });
    }
  });
}

// Secrets are a strict superset of 0.3.0's: for each `.env`, every value it kept out of text and
// stopped in a command or a file is still kept out and stopped.
for (const [i, env] of DOTENVS.entries()) {
  test(`against 0.3.0: protects at least what it did, .env ${i + 1}`, async () => {
    const then = await import(pathToFileURL(path.join(baseline.dir, 'core/secrets.js')).href);
    const world = new World();
    try {
      const root = world.repo('app', { '.env': env });
      const store = openStore(identify(root), { data: world.data, env: {}, push: 'none' });
      const values = (list) => new Set(list.map((e) => e.value));
      for (const [was, is] of [[then.storeSecrets(root), store.envValues], [then.guardSecrets(root), store.guardValues], [then.envSecrets(root), store.envValues]]) {
        assert.deepEqual([...values(was)].filter((v) => !values(is).has(v)), []);
      }
      // And as text: what 0.3.0 took out of a sentence is taken out.
      for (const line of env.trim().split('\n')) {
        const value = line.slice(line.indexOf('=') + 1);
        const said = `the value is ${value} here`;
        if (!then.redact(said, { envValues: then.storeSecrets(root) }).text.includes(value)) assert.ok(!store.cleanText(said).includes(value), line);
      }
      assert.ok(values(then.storeSecrets(root)).size, 'the case has a secret by 0.3.0');
    } finally { world.remove(); }
  });
}

// One id in two places: whatever names a rule by its id acts on the selected one alone, or asks.
test('combinatorial: one id held in two places', async (t) => {
  for (const { name, wrong } of await runCollisions(cases())) await t.test(name, () => assert.deepEqual(wrong, []));
});

// A .env says what is not to be shown, never what a rule does: every path, pattern and condition a
// rule is enforced by reads the same with and without it.
const ENFORCED = ['kind', 'status', 'paths', 'files', 'run', 'before', 'trigger', 'task', 'also', 'about', 'branch', 'into', 'tag', 'last_day', 'state', 'repos', 'for'];
for (const on of [false, true]) {
  test(`enforcement inputs are the same with and without any .env${on ? ', delivery on' : ''}`, () => {
    const lines = ['DB_PASSWORD=billing', ...DOTENVS.flatMap((e) => e.trim().split('\n'))];
    const words = [...new Set(lines.map((l) => l.slice(l.indexOf('=') + 1).replace(/[^A-Za-z0-9_-]/g, '')).filter((w) => w.length >= 3))];
    const world = new World();
    try {
      const shop = world.repo('shop'), web = world.repo('web');
      world.space('team', ['shop', 'web']);
      const env = { SUTARTA_SHARED: world.shared.join(' '), SUTARTA_SHARED_DELIVERY: on ? 'on' : '' };
      const open = (root) => openStore(identify(root), { data: world.data, env, push: 'none', hostName: 'claude-code' });
      open(web).saveProject();
      open(shop).saveProject();
      words.forEach((w, i) => {
        const paths = [`src/${w}/**`];
        const kinds = [
          { kind: 'hold', paths, until: 'someone lifts it' },
          { kind: 'block', run: [`npm run ${w}`], paths, state: 'active', breaches: 1 },
          { kind: 'moment', before: 'git commit', run: `npm run ${w}`, files: paths },
          { kind: 'task', task: `${w} release`, also: `ship ${w}`, trigger: `npm run ${w}`, files: paths },
          { kind: 'note', about: w, files: paths },
        ];
        kinds.forEach((meta, k) => world.memory('spaces/team', `20261201-${String(i).padStart(4, '0')}${String(k).padStart(4, '0')}`, { audience: 'team', repo: 'shop', repos: ['shop'], ...meta }, `Rule ${i} ${k}`));
      });
      const inputs = () => {
        reread();
        const store = open(shop);
        return [...store.list(), ...store.notes()].map((m) => [m.meta.id, ...ENFORCED.map((f) => m.meta[f])]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      };
      const without = inputs();
      assert.equal(new Set(without.map((r) => r[0])).size, words.length * 5);
      // And what a session keeps to enforce them: a step that ran, what was held back once, the turn.
      const moments = words.map((w, n) => ({ meta: { id: `20261201-${String(n).padStart(8, '0')}`, kind: 'moment', before: `git commit ${w}`, run: `make ${w}` }, body: w }));
      const session = () => {
        reread();
        const store = open(shop);
        store.updateSession('s', (cur) => {
          for (const w of words) momentBookkeeping({ rules: { hold: [], task: [], block: [], moment: moments }, root: shop, command: `make ${w}`, cur, same: (k, x) => store.same(k, x) });
          cur.refused = moments.map((m) => `m:0a1b2c3d:${m.meta.id}`);
          cur.turn = { p: '0a1b2c3d', typed: true, cue: 'strong', placed_line: '0a1b2c3d' };
        });
        const { moments: ran, refused, turn } = store.getSession('s');
        const held = moments.filter((m) => checkMoment({ rules: { hold: [], task: [], block: [], moment: [m] }, root: shop, command: m.meta.before, session: { moments: ran }, turnKey: 't', same: (k, x) => store.same(k, x) }));
        assert.deepEqual(held, [], 'every step ran, so no moment holds its command back');
        return { ran, refused, turn };
      };
      const before = session();
      assert.equal(Object.keys(before.ran).length, moments.length);
      for (const name of ['shop', 'web']) world.write(`repos/${name}/.env`, `${lines.join('\n')}\n`);
      const withEnv = inputs();
      assert.ok(open(shop).cleanText('the value is billing here').includes('[removed]'), 'the .env is in force');
      assert.deepEqual(withEnv, without);
      // On disk the record now holds no value: what is cleaned there carries a keyed hash of the words.
      const after = session();
      assert.deepEqual({ ...after, ran: Object.keys(after.ran) }, { ...before, ran: Object.keys(before.ran) });
      const store = open(shop);
      for (const [id, steps] of Object.entries(after.ran)) assert.ok(steps.every((k, i) => store.same(k, before.ran[id][i])), id);
      assert.ok(!JSON.stringify(after.ran).includes('billing'), 'no value in the record');
    } finally { world.remove(); reread(); }
  });
}

test.after(() => { if (process.env.DIFFERENTIAL_DUMP) fs.writeFileSync(process.env.DIFFERENTIAL_DUMP, JSON.stringify(dump, null, 1)); });

for (const scenario of SCENARIOS) {
  test(`against 0.3.0: ${scenario.name}`, async (t) => {
    const results = await compare(scenario, baseline.dir);
    // A label names one step, so that an entry of the allow-list does too.
    assert.deepEqual(results.map((r) => r.label).filter((l, i, all) => all.indexOf(l) !== i), []);
    for (const { label, expect, base, branch } of results) {
      await t.test(label, () => {
        dump.push({ scenario: scenario.name, step: label, base, branch });
        for (const [side, lines] of [['base', base], ['branch', branch]]) {
          // A step that says nothing is matched as an empty line.
          if (expect[side]) assert.ok((lines.length ? lines : ['']).some((l) => expect[side].test(l)), `the case doesn't do what it says (${side}, ${expect[side]}):\n${lines.join('\n')}`);
        }
        const left = unexplained(scenario.name, label, base, branch).map(([side, l]) => `${side === '-' ? '0.3.0 only:' : 'this only: '} ${l}`);
        assert.equal(left.length, 0, `differs from 0.3.0 and tests/lib/intended.mjs doesn't say it should:\n${left.join('\n')}`);
      });
    }
  });
}

// An entry for a case or a step that is gone must go too (a line that stops differing fails there).
test('every intended difference still happens', () => {
  assert.deepEqual(INTENDED.filter((e) => !used.has(e)).map((e) => `${e.scenario}: ${e.step}`), []);
  // Each names one step of one case and the lines themselves, no pattern.
  for (const e of INTENDED) {
    assert.ok(e.reason && typeof e.scenario === 'string' && typeof e.step === 'string', 'each entry says which case and why');
    const lines = [...(e.gone || []), ...(e.new || [])];
    assert.ok(lines.length && lines.every((l) => typeof l === 'string'), `${e.scenario}: ${e.step}`);
  }
});
