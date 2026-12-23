// core/rules.js and core/enforce.js on plain values: when a rule ends, which files a shell line writes,
// and which words ask to lift a block.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, tmpdir, gitRepo } from '../helpers.mjs';
import { bashWrites, conditionMet, parseUntil } from '../../core/rules.js';
import { asksUnblock } from '../../core/enforce.js';

const repo = () => { const d = tmpdir(); fs.cpSync(path.join(REPO, 'tests/fixtures/shared-app'), d, { recursive: true }); gitRepo(d); return d; };

test('day wordings', () => {
  const now = new Date('2026-12-05T10:00:00'); // a Saturday
  const day = (u) => parseUntil(u, { root: process.cwd(), now }).last_day;
  assert.equal(day('until end of friday'), '2026-12-11');
  assert.equal(day('until the release on friday'), '2026-12-11');
  // "until" and "till" include the day named; only "before" ends the day before it.
  assert.equal(day('until friday'), '2026-12-11');
  assert.equal(day('till Friday'), '2026-12-11');
  assert.equal(day('Friday'), '2026-12-11', 'a day named alone, as --until Friday');
  assert.equal(day('tomorrow'), '2026-12-06');
  assert.equal(day('next Friday'), '2026-12-11');
  assert.equal(day('before friday'), '2026-12-10');
  assert.equal(day('until tomorrow evening'), '2026-12-06');
  assert.equal(day('until tomorrow'), '2026-12-06');
  assert.equal(day('before tomorrow'), '2026-12-05');
  assert.equal(day('until 2026-12-09'), '2026-12-09');
  assert.equal(day('before 2026-12-09'), '2026-12-08');
  assert.equal(day('for today'), '2026-12-05');
  assert.equal(day('until Ben is back (not today)'), undefined);
  assert.equal(parseUntil('until 2026-13-45', { root: process.cwd(), now }).invalid, '2026-13-45');
});

test('a rule for today is over the next day, not before', () => {
  const root = process.cwd(), now = new Date(2026, 11, 5, 10);
  const m = parseUntil('end of today', { root, now });
  assert.equal(m.last_day, '2026-12-05');
  assert.equal(conditionMet(m, { root, now }), null);
  assert.match(conditionMet(m, { root, now: new Date(2026, 11, 6, 9) }), /is over/);
});

test('bashWrites: the files a shell line writes, however it does it; none for one that only reads', () => {
  const root = repo();
  const opt = { root, cwd: root };
  const has = (c, p) => assert.ok(bashWrites(c, opt).includes(p), `${c} -> ${JSON.stringify(bashWrites(c, opt))}`);
  const none = (c) => assert.deepEqual(bashWrites(c, opt), [], c);
  has('cd ui/src/components/footer && rm StatusFooter.js', 'ui/src/components/footer/StatusFooter.js');
  has(`node -e 'require("fs").writeFileSync("package.json","x")'`, 'package.json');
  has(`python3 -c "open('package.json','w').write('x')"`, 'package.json');
  has('npx prettier --write ui/src/styles.css', 'ui/src/styles.css');
  has('echo x >| package.json', 'package.json');
  has('vim -c wq package.json', 'package.json');
  has('patch -p1 < fix.patch', '.');
  has('git apply fix.patch', '.');
  has('cp README.md ui/', 'ui/README.md');
  for (const c of [`grep -n '>' package.json`, 'git restore --staged package.json', 'git checkout docs/update-readme', 'npm pkg get version', 'npm version', 'npm i -g typescript', 'git apply --check fix.patch',
    "cat > notes.txt <<'EOF'\nrm package.json\nEOF"]) assert.ok(!bashWrites(c, opt).includes('package.json') && !bashWrites(c, opt).includes('.'), c);
  none('npm pkg get version');
});

test('asking to lift a block', () => {
  for (const p of ['Remove the block on db:fresh.', 'Please unblock the reset script.', 'You can lift that block now.']) assert.ok(asksUnblock(p), p);
  for (const p of ["Don't remove the block.", 'Is there a block on db:fresh?', 'Just this once, run it.', 'Block the deploy script too.']) assert.ok(!asksUnblock(p), p);
});
