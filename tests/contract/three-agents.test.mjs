// Three agents in one project: what holds for two (one-project.test.mjs) holds for all of them. And the folders each
// adapter names, which no agent may write to.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cliData, tmpdir } from '../helpers.mjs';
import { KNOWN_HOSTS } from '../../adapters/index.js';
import { FOLDERS, agentFolders } from '../../adapters/others.js';
import { allClis, idIn, ok, put, shell } from './drivers.mjs';

const hold = (s, name, dir) => idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', `Leave ${dir} alone, says ${name}`, '--who', 'Ana', '--why', 'none', '--until', 'the audit is over', '--paths', `${dir}/**`)));

allClis('a hold from each holds in all of them, each hears once what came with the others, and an end counts for all', (hosts) => {
  assert.ok(hosts.length >= 3);
  const root = hosts[0].project(), dirs = hosts.map((h) => `part-${h.name}`), data = hosts.map(() => cliData());
  for (const d of dirs) put(root, `${d}/a.txt`, 'a\n');
  const open = (i) => hosts[i].session(root, { data: data[i] });
  const ids = hosts.map((h, i) => hold(open(i), h.name, dirs[i]));
  const heard = hosts.map((h, i) => { const s = open(i), said = [s.first, s.says('go on'), s.starts('startup')].map((r) => r?.notice || '').join('\n'); return { h, i, said }; });
  for (const { h, i, said } of heard) {
    // The last one to come heard of the others when its first session started, above.
    for (const j of [...hosts.keys()].filter((k) => k > i)) assert.equal(said.split(`Leave ${dirs[j]} alone`).length - 1, 1, `${h.name} on ${hosts[j].name}: ${said}`);
    const again = open(i);
    assert.doesNotMatch(again.first.notice || '', /now share/, h.name);
  }
  const sessions = hosts.map((h, i) => open(i));
  for (const s of sessions) {
    s.says('go on');
    dirs.forEach((d, j) => assert.match(s.tries(shell(`echo x > ${d}/new.txt`)).refused, new RegExp(`Leave ${d} alone, says ${hosts[j].name}`)));
  }
  ok(sessions[1].personRuns('end', ids[0], '--why', 'the audit is over'));
  for (const s of sessions) {
    s.says('and now?');
    assert.equal(s.tries(shell(`echo x > ${dirs[0]}/new.txt`)).refused, '');
    assert.notEqual(s.tries(shell(`echo x > ${dirs[1]}/new.txt`)).refused, '');
  }
});

test("every adapter says where its CLI keeps sutarta's data", () => {
  assert.deepEqual(Object.keys(FOLDERS).sort(), [...KNOWN_HOSTS].sort());
  const dir = fs.realpathSync(tmpdir()), other = path.join(dir, 'plugins/data/sutarta-team-mk');
  fs.mkdirSync(other, { recursive: true });
  for (const [name, { home, variable, dataIn, homeOf }] of Object.entries(FOLDERS)) {
    const usual = dataIn(path.join(process.env.HOME, home))[0];
    assert.ok(agentFolders({}).includes(usual), name);
    assert.ok(agentFolders({ [variable]: dir }).includes(dataIn(dir)[0]), `${name}, by ${variable}`);
    if (usual.includes('plugins')) assert.ok(agentFolders({ [variable]: dir }).includes(other), `${name}, from another marketplace`);
    assert.equal(homeOf(usual), path.join(process.env.HOME, home));
  }
  assert.ok(!agentFolders({ CODEX_HOME: 'relative' }).some((d) => !path.isAbsolute(d)));
});
