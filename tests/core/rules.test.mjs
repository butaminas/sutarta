// core/rules.js on plain values: when a rule ends, and which files a shell line writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REPO, tmpdir, gitRepo } from '../helpers.mjs';
import { bashWrites, conditionMet, endsOn } from '../../core/rules.js';

const repo = () => { const d = tmpdir(); fs.cpSync(path.join(REPO, 'tests/fixtures/shared-app'), d, { recursive: true }); gitRepo(d); return d; };

test('a rule for today is over the next day, not before; one kept by 0.3.9 ends by the day it stored', () => {
  const root = process.cwd(), day = (d) => ({ root, now: new Date(2026, 11, d, 10) });
  for (const m of [endsOn('2026-12-05', { root }), { until: 'until friday', last_day: '2026-12-05' }]) {
    assert.equal(conditionMet(m, day(5)), null);
    assert.match(conditionMet(m, day(6)), /is over/);
  }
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

