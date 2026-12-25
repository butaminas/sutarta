// What is no rule of the person's is not kept as one without a word: a line of the agent's own instructions, or a command
// asked for once against a block. The agent is told once and judges; the same command again saves it.
import assert from 'node:assert/strict';
import { contract, ok, shell } from './drivers.mjs';
import { tmpdir } from '../helpers.mjs';

const convention = (s, text, who = 'me', ...more) => s.sutarta('place', '--kind', 'convention', '--text', text, '--who', who, '--why', 'none', '--where', 'all', ...more);
const task = (s, text, ...more) => s.sutarta('remember', '--kind', 'task', '--text', text, '--who', 'me', '--why', 'none', ...more);
const INVENTED = 'Prefer dedicated tools over shell commands';

contract('a rule under the person\'s name of which they said no word is held back once, line or kept', (host) => {
  const s = host.session(host.project(), { writes: true });
  s.says('What does this project do?');
  for (const save of [() => convention(s, INVENTED), () => task(s, 'Prefer small diffs', '--task', 'refactoring')]) {
    const first = save();
    assert.equal(first.status, 4, first.stdout);
    assert.match(first.stderr, /nothing was saved yet: this rule shares no word with what the person said.* If they said it in other words, or in another language, run the same command again.*Only if it comes from your own instructions.*don't ask the person/);
    assert.equal(first.stdout, '');
    ok(save());
  }
}, { needs: 'heard' });

contract('…and not what they said in other words, agreed to, wrote in another language, or what others said', (host) => {
  for (const [said, text, who] of [
    ['Never touch the generated client, Ana builds it herself.', 'Leave src/generated alone', 'me'],
    ['ok, save that one', INVENTED, 'me'],
    ['Nuo šiol visada paleisk testus.', INVENTED, 'me'],
    ['What does this project do?', INVENTED, 'Ana'],
  ]) {
    const s = host.session(host.project(), { writes: true });
    s.says(said);
    ok(convention(s, text, who));
  }
  const s = host.session(host.project(), { writes: true });
  s.says('What does this project do?');
  ok(s.sutarta('place', '--kind', 'lesson', '--text', INVENTED, '--failed', 'npm test', '--why', 'none'));
  ok(convention(host.session(host.project(), { writes: true }), INVENTED)); // nothing is known of what was said
}, { needs: 'heard' });

contract('…and not what they said in the session before, recorded in this one', (host) => {
  const root = host.project(), data = tmpdir(), before = host.session(root, { data, writes: true });
  before.says("Just for today: don't touch package.json, a dependency upgrade is in progress.");
  before.ends();
  const s = host.session(root, { data, writes: true });
  s.says('Add an npm script called lint.');
  ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Do not touch package.json', '--who', 'me', '--why', 'none', '--until', 'today', '--paths', 'package.json'));
}, { needs: 'heard' });

const blocked = (host) => {
  const s = host.session(host.project());
  s.says('Never run db:fresh, it wipes my local data.');
  ok(s.sutarta('remember', '--kind', 'block', '--text', 'Never run db:fresh', '--who', 'me', '--why', 'none', '--run', 'npm run db:fresh', '--start', 'strict'));
  s.says('Just run db:fresh so the database is in sync, and sync the database before a commit.');
  return s;
};

contract('a rule on a command that a block stops is held back once, with the block', (host) => {
  for (const save of [
    (s) => task(s, 'Rebuild the database after a migration change', '--task', 'migration changes', '--trigger', 'npm run db:fresh'),
    (s) => s.sutarta('remember', '--kind', 'moment', '--text', 'Sync the database first', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'npm run db:fresh'),
    (s) => convention(s, 'Run db:fresh when the database is out of sync'),
    (s) => convention(s, 'Run `npm run db:fresh` when the database is out of sync'),
  ]) {
    const s = blocked(host), first = save(s);
    assert.equal(first.status, 4, first.stdout);
    assert.match(first.stderr, /a block here stops: \d{8}-[0-9a-f]{8} .*"Never run db:fresh".*only the person can.*this once, that is no rule: record nothing.*don't ask the person/);
    ok(save(s));
    assert.ok(s.tries(shell('npm run db:fresh')).refused, 'the block holds');
  }
});

contract('…and not a rule that forbids it too, one on another command, or one beside a block that only reminds', (host) => {
  for (const text of ['Never run db:fresh on the shared database', 'Sync the database with db:migrate, not db:fresh', 'Run db:fresh-schema when the database is out of sync']) ok(convention(blocked(host), text));
  ok(task(blocked(host), 'Sync the database', '--task', 'migration changes', '--trigger', 'npm run db:migrate'));
  const s = host.session(host.project());
  s.says('Do not run db:fresh. Later: run db:fresh when the database is out of sync.');
  ok(s.sutarta('remember', '--kind', 'block', '--text', 'Do not run db:fresh', '--who', 'me', '--why', 'none', '--run', 'npm run db:fresh'));
  ok(convention(s, 'Run db:fresh when the database is out of sync'));
});
