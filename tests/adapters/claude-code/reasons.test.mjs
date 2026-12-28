// A reason in words the person never used is held back once, for the agent to judge: their words are read from Claude Code's transcript.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, write } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

test('a reason the person never said is held back once; theirs, or none, is kept', () => {
  const root = project();
  write(root, 'templates/emails/welcome.html', 'x\n');
  const t = path.join(tmpdir(), 'transcript.jsonl');
  const user = (text) => JSON.stringify({ type: 'user', message: { role: 'user', content: text } });
  fs.writeFileSync(t, [
    user('Jonas from legal said yesterday: nobody touches templates/emails/ until he sends the approved list.'),
    JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Legal is reviewing the email templates, I think.' }] } }),
    user('Also, Ana and I agreed to keep the CHANGELOG short because nobody reads long release notes.'),
  ].join('\n') + '\n');
  const s = session(root, undefined, { SUTARTA_TRANSCRIPT: t });
  const hold = (why) => s.sutarta('remember', '--kind', 'hold', '--text', 'Nobody touches templates/emails/ until Jonas sends the approved list', '--who', 'Jonas', '--when', 'yesterday', '--why', why, '--until', 'Jonas sends the approved list', '--paths', 'templates/emails/**');
  const guess = hold('legal is reviewing the email templates');
  assert.equal(guess.status, 4);
  assert.match(guess.stderr, /is this why the rule exists, as the person gave it.*"legal is reviewing the email templates"/);
  assert.equal(hold('none').status, 0);
  // Their own reason, lightly reworded, is fine.
  const placed = s.sutarta('place', '--kind', 'convention', '--text', 'Keep the CHANGELOG short', '--who', 'Ana, me', '--why', 'nobody reads long release notes', '--where', 'all');
  assert.equal(placed.status, 0, placed.stderr);
  assert.match(placed.stdout, /— Ana and .+: nobody reads long release notes/);
  assert.equal(s.sutarta('place', '--kind', 'convention', '--text', 'Keep the CHANGELOG short', '--who', 'Ana, me', '--why', 'shorter changelogs speed up the release review', '--where', 'all').status, 4);
  // Their words in another form, with a filler word, are theirs ("database" said, "data" recorded).
  fs.appendFileSync(t, user("You wiped my local database again! Don't touch the footer until the redesign branch is merged.") + '\n');
  assert.equal(s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the local database', '--who', 'me', '--why', 'it wipes local data', '--run', 'npm run db:fresh').status, 0);
  assert.equal(s.sutarta('remember', '--kind', 'hold', '--text', "Don't touch the footer", '--who', 'me', '--why', 'the redesign branch is not merged yet', '--until', 'the redesign branch is merged', '--paths', 'ui/src/components/footer/**').status, 0);
});

test('recorded in the next session, a rule keeps the reason given with it in the one before', () => {
  const root = project(), data = tmpdir();
  session(root, data).prompt('From now on we squash merges, because the auditors read the history.');
  const t = path.join(tmpdir(), 'transcript.jsonl');
  fs.writeFileSync(t, JSON.stringify({ type: 'user', message: { role: 'user', content: 'Add a tooltip to the header.' } }) + '\n');
  const s = session(root, data, { SUTARTA_TRANSCRIPT: t });
  const save = (why) => s.sutarta('place', '--kind', 'convention', '--text', 'Squash merges', '--who', 'me', '--why', why, '--where', 'all');
  assert.equal(save('releases were slow on Mondays').status, 4);
  assert.match(save('the auditors read the history').stdout, /: the auditors read the history/);
});

test('session start hands sutarta the transcript path, so the reason check runs in a real session', () => {
  const root = project();
  const s = session(root);
  const envFile = fs.readFileSync(s.env.CLAUDE_ENV_FILE, 'utf8');
  assert.ok(envFile.includes(`SUTARTA_TRANSCRIPT=`) && envFile.includes(s.base.transcript_path), envFile);
});
