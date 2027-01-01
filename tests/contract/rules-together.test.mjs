// Several rules about one command: they are named in one refusal, so the command is stopped once.
import assert from 'node:assert/strict';
import { contract, ok, quiet, shell } from './drivers.mjs';

// Another rule about the same command is asked about once; the same command again keeps both.
const save = (s, ...args) => { const all = ['remember', ...args, '--who', 'me', '--why', 'none'], r = s.sutarta(...all); return r.status ? ok(s.sutarta(...all)) : r; };
const moment = (s, run) => save(s, '--kind', 'moment', '--text', `Run ${run} first`, '--before', 'git push', '--run', run);

contract('two rules before one command and one for its task stop it once', (host) => {
  const s = host.session(host.project());
  s.says('Before git push run the tests and npm run zebra. A push names its ticket.');
  moment(s, 'npm test'); moment(s, 'npm run zebra');
  save(s, '--kind', 'task', '--task', 'pushing', '--trigger', 'git push', '--text', 'Name the ticket');
  s.says('Push it.');
  const { refused } = s.tries(shell('git push origin main'));
  for (const part of ['3 rules', 'First: `npm test`', 'First: `npm run zebra`', 'Name the ticket']) assert.ok(refused.includes(part), `${part}\n${refused}`);
  assert.match(refused, /chain them: `(?:npm test && npm run zebra|npm run zebra && npm test) && …`/);
  s.did(shell('npm test')); s.did(shell('npm run zebra'));
  quiet(s.tries(shell('git push origin main')));
});

contract('what has run already is not named again', (host) => {
  const s = host.session(host.project());
  s.says('Before git push run the tests and npm run zebra.');
  moment(s, 'npm test'); moment(s, 'npm run zebra');
  s.says('Push it.');
  s.tries(shell('npm test')); s.did(shell('npm test'));
  const { refused } = s.tries(shell('git push origin main'));
  assert.match(refused, /this project has a rule for this moment, before `git push`.*Run `npm run zebra` first and fix what it reports/);
  assert.doesNotMatch(refused, /npm test/);
});
