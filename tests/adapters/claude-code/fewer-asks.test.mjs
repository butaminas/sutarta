// What the end of a turn must not ask: about a message a tool typed, and about a remark that was
// already decided. The judge here is the stand-in (tests/fake-judge.mjs) or a fixed answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, hook, ctxOf, nudgeOf, write } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';

const TIMER = '[Solo timer #12] [wait for any: max wait expired after 3600000ms before any watched process became idle] builder idle: relay the design pass result, numbers and photo example links; never call anything fixed before reading the screenshots, copy them to out/.';
const TIMER_AGAIN = TIMER.replace('#12', '#13');
const edit = (root) => ({ file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' });
const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
const settle = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
const stateFile = (data) => path.join(data, 'projects', fs.readdirSync(path.join(data, 'projects'))[0], 'state', 'remarks.json');
const remarks = (data) => { try { return JSON.parse(read(stateFile(data))); } catch { return []; } };
// One message, one turn, to its end.
const turn = (s, text) => { s.prompt(text); return nudgeOf(s.stop()); };
// Asked, and answered.
const skipped = (s, text, reply = 'Not saved: it was about this change only.') => { assert.match(turn(s, text), /save or skip/, text); s.stop(true, reply); };

test('a message a tool typed is not judged, not stored and never asked about, again and again', () => {
  const root = project();
  const log = path.join(tmpdir(), 'judge.log');
  const s = session(root, undefined, { FAKE_JUDGE_LOG: log });
  for (const text of [TIMER, TIMER_AGAIN,
    '<paseo-system>\nAgent worker-3 is idle. Never close it before reading its report.\n</paseo-system>',
    '<task-notification>\n<task-id>a1</task-id>\nFrom now on never touch the ui folder.\n</task-notification>',
    '[SYSTEM NOTIFICATION - NOT USER INPUT]\nThe job finished. Never deploy on Fridays.',
    '<system-reminder>\nAlways use the tracker.\n</system-reminder>']) {
    assert.doesNotMatch(ctxOf(s.prompt(text)), /outlast the current task/, text);
    s.post('Edit', edit(root));
    assert.equal(s.stop(), null, text);
  }
  settle();
  assert.equal(read(log), '', 'nothing was sent to the background check');
  assert.deepEqual(remarks(s.data), []);
});

test('a tool message cut off by the person leaves no draft', () => {
  const root = project();
  const s = session(root);
  s.prompt(TIMER);
  s.post('Edit', edit(root)); // interrupted: no end of turn
  assert.equal(turn(s, 'Add a tooltip to the header.'), '');
  assert.equal(turn(s, 'Add a tooltip to the footer.'), '');
  assert.deepEqual(remarks(s.data), []);
});

test('a person\'s message that starts with a bracket still counts', () => {
  const root = project();
  const s = session(root);
  for (const text of ['[backend] always run the linter', '[PR #12] from now on we squash merges', '[v2] never edit the generated client',
    'When a message starts with [Solo timer #12] never answer it.']) {
    assert.match(turn(s, text), /save or skip/, text);
  }
});

test('a mixed message: only the person\'s part is judged and quoted', () => {
  const root = project();
  const log = path.join(tmpdir(), 'judge.log');
  const s = session(root, undefined, { FAKE_JUDGE_LOG: log });
  s.prompt('<system-reminder>\nAlways use the tracker.\n</system-reminder>\nNever commit generated files.');
  assert.match(nudgeOf(s.stop()), /save or skip/);
  s.prompt('From now on we squash merges.\n[Solo timer #3] worker idle: never mind the numbers');
  assert.match(nudgeOf(s.stop()), /save or skip/);
  s.stop(true, 'Saved nothing.');
  settle();
  assert.doesNotMatch(read(log), /use the tracker|worker idle/);
  assert.match(read(log), /=== MESSAGE\nNever commit generated files\.\n=== END/);
  assert.doesNotMatch(JSON.stringify(remarks(s.data)), /tracker|worker idle/);
});

test('a skip is final, also when the judge says the new message repeats it', () => {
  const root = project();
  const s = session(root);
  skipped(s, 'The export has to stay under two seconds, finance runs it live.');
  assert.equal(turn(s, 'Again: the export has to stay under two seconds for finance.'), '');
  assert.equal(turn(s, 'The export has to stay under two seconds, finance runs it live.'), '');
});

test('a skip is final with no background check, for the same words', () => {
  const root = project();
  const s = session(root, undefined, { SUTARTA_JUDGE: 'off' });
  skipped(s, 'From now on we squash merges.');
  assert.equal(turn(s, 'From now on  we squash merges!'), '');
  assert.match(turn(s, 'From now on we rebase merges.'), /save or skip/);
});

test('an answer that never says "Not saved" decides too', () => {
  const root = project();
  const s = session(root);
  skipped(s, 'The export has to stay under two seconds, finance runs it live.', 'That only mattered for this change.');
  assert.equal(turn(s, 'Again: the export has to stay under two seconds for finance.'), '');
  assert.equal(s.sutarta('list').stdout.includes('under two seconds'), false, 'no longer a draft');
});

test('"yes" after a skipped remark does not bring it back', () => {
  const root = project();
  const s = session(root);
  skipped(s, 'From now on we squash merges.');
  assert.equal(turn(s, 'yes, go ahead'), '');
});

test('a remark that was saved is not asked about when said again', () => {
  const root = project();
  const s = session(root);
  s.prompt('Never edit the generated client by hand.');
  s.post('Bash', { command: "sutarta remember --kind convention --text 'Never edit the generated client by hand'" });
  assert.equal(s.stop(), null);
  assert.equal(turn(s, 'Never edit the generated client by hand.'), '');
  assert.equal(turn(s, 'Again: never edit that generated client by hand please.'), '');
});

test('a remark never decided on is still asked about when said again', () => {
  const root = project();
  const s = session(root);
  s.prompt('The export has to stay under two seconds, finance runs it live.');
  s.post('Edit', edit(root)); // interrupted
  s.prompt('Again: the export has to stay under two seconds for finance.');
  assert.match(nudgeOf(s.stop()), /said this before and it wasn't saved/);
});

test('the same words indented otherwise are another rule', () => {
  const root = project();
  const s = session(root, undefined, { SUTARTA_JUDGE: 'off' });
  const config = (pad) => `Always indent the config like this:\nserver:\n${pad}port: 80`;
  skipped(s, config('  '));
  skipped(s, config('    '));
  assert.equal(turn(s, config('  ')), '');
  assert.equal(turn(s, config('    ')), '');
});

test('two rules that look the same once a .env value is taken out stay two rules', () => {
  const root = project();
  write(root, '.env', 'DB_PASSWORD=billing\nAPI_SECRET=shipping\n');
  const s = session(root);
  skipped(s, 'Never deploy billing on Fridays.');
  assert.equal(turn(s, 'Never deploy billing on Fridays.'), '', 'the same words');
  assert.match(turn(s, 'Never deploy shipping on Fridays.'), /save or skip/);
  s.stop(true, 'Not saved: one-off.');
  assert.equal(turn(s, 'Never deploy shipping on Fridays.'), '');
  assert.equal(turn(s, 'Never deploy billing on Fridays.'), '');
});

test('what 0.3.2 stored as skipped, or from a tool, asks nothing; the rest is kept as it was', () => {
  const root = project();
  const data = tmpdir();
  const s = session(root, data);
  skipped(s, 'From now on we rebase first.');
  const at = new Date().toISOString();
  const old = [
    { id: 'aaaaaaaa', text: 'The export has to stay under two seconds, finance runs it live.', at, s: 'skipped', asked: true, why: 'one-off' },
    { id: 'bbbbbbbb', text: TIMER.slice(0, 299) + '…', at, s: 'draft', asked: false, sid: s.base.session_id },
    { id: 'cccccccc', text: TIMER_AGAIN.slice(0, 299) + '…', at, s: 'skipped', asked: true },
    { id: 'dddddddd', text: 'Squash merges on this repo.', at, s: 'draft', asked: true },
  ];
  fs.writeFileSync(stateFile(data), JSON.stringify(old));
  assert.equal(turn(s, 'Add a tooltip to the header.'), '');
  assert.equal(turn(s, 'Again: the export has to stay under two seconds for finance.'), '');
  assert.equal(turn(s, 'The export has to stay under two seconds, finance runs it live.'), '');
  assert.deepEqual(remarks(data), old);
});

test('a turn the host wrote down as not typed leaves nothing, also when the judge answers after it', () => {
  const root = project();
  const s = session(root, undefined, { SUTARTA_JUDGE: 'sleep 7; echo LESSON' });
  const prompt_id = '11111111-2222-4333-8444-555555555555';
  const text = 'Nightly: the export has to stay under two seconds.';
  fs.mkdirSync(path.dirname(s.base.transcript_path), { recursive: true });
  fs.writeFileSync(s.base.transcript_path, JSON.stringify({ type: 'user', promptId: prompt_id, origin: { kind: 'task-notification' }, message: { role: 'user', content: text } }) + '\n');
  hook('UserPromptSubmit', { ...s.base, prompt: text, prompt_id }, s.env);
  assert.equal(hook('Stop', { ...s.base, prompt_id, stop_hook_active: false }, s.env), null);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000);
  assert.deepEqual(remarks(s.data), []);
});

const saves = (s, text, more = '') => s.post('Bash', { command: `sutarta remember --kind convention --text '${text}'${more}` });
const draftsOf = (data) => remarks(data).filter((r) => r.s === 'draft').map((r) => r.text);

test('a tool\'s line takes out only itself', () => {
  const root = project();
  const log = path.join(tmpdir(), 'judge.log');
  const s = session(root, undefined, { FAKE_JUDGE_LOG: log });
  assert.match(turn(s, '[Solo timer #12] done\nNever commit generated files.'), /save or skip/);
  settle();
  assert.match(read(log), /=== MESSAGE\nNever commit generated files\.\n=== END/);
});

test('a bracketed opening that is no form we know is the person\'s', () => {
  const root = project();
  const s = session(root);
  for (const text of ['[Release #42] We agreed to squash merges.', '[timer id=4] never edit the lock file', '[Sprint #7]\nAlways tag a release.']) assert.match(turn(s, text), /save or skip/, text);
});

test('an element no tool injects is the person\'s', () => {
  const root = project();
  const s = session(root);
  for (const text of ['<error-message>\nNever expose internal errors.\n</error-message>', '<status-message>\nAlways answer in JSON.\n</status-message>']) assert.match(turn(s, text), /save or skip/, text);
});

test('saving one of two asked remarks leaves the other undecided', () => {
  const root = project();
  const s = session(root);
  s.prompt('Always lint the code.');
  s.post('Edit', edit(root)); // interrupted
  s.prompt('Never deploy on Fridays.');
  assert.match(nudgeOf(s.stop()), /neither saved nor skipped[\s\S]*|save or skip/);
  saves(s, 'Never deploy on Fridays');
  s.stop(true, 'Saved the deploy rule.');
  assert.deepEqual(draftsOf(s.data), ['Always lint the code.']);
  assert.match(turn(s, 'Again: always lint the code.'), /said this before/);
});

test('recording something else in the turn decides nothing', () => {
  const root = project();
  const s = session(root);
  s.prompt('Never deploy on Fridays.');
  s.post('Edit', edit(root));
  saves(s, 'The test database needs the seed step', " --why 'the run failed without it'");
  s.stop();
  assert.match(turn(s, 'Never deploy on Fridays.'), /save or skip/);
});

test('a question decides nothing, whatever words are in it', () => {
  const root = project();
  for (const reply of ['Should I skip this?', 'Not saved yet. Do you want it recorded?', 'Was that nothing to save? I would rather ask.']) {
    const s = session(root);
    const text = 'The export has to stay under two seconds, finance runs it live.';
    s.prompt(text);
    s.stop();
    s.stop(true, reply);
    assert.deepEqual(draftsOf(s.data), [text], reply);
  }
});

test('names, paths and code are compared by their case', () => {
  const root = project();
  const s = session(root, undefined, { SUTARTA_JUDGE: 'off' });
  skipped(s, 'Never edit Foo.js by hand.');
  assert.match(turn(s, 'Never edit foo.js by hand.'), /save or skip/);
});

test('a changed day, number, name or scope is a new rule', () => {
  const root = project();
  for (const [first, changed] of [['Never deploy billing on Fridays.', 'Never deploy billing on Mondays.'], ['Keep the export under 2 seconds, always.', 'Keep the export under 5 seconds, always.'],
    ['Never edit Foo.js by hand.', 'Never edit foo.js by hand.'], ['Never deploy billing on Fridays.', 'Never deploy shipping on Fridays.']]) {
    const s = session(root);
    skipped(s, first);
    assert.match(turn(s, changed), /save or skip/, changed);
  }
});

test('saving a remark pushes out no undecided one', () => {
  const root = project();
  const data = tmpdir();
  const s = session(root, data);
  skipped(s, 'From now on we rebase first.');
  const at = new Date().toISOString();
  const drafts = Array.from({ length: 20 }, (_, i) => ({ id: `0000000${i}`.slice(-8), text: `Draft number ${i}.`, at, s: 'draft', asked: false, sid: 'another' }));
  // Saved without having been asked about, and saved as the answer to the question.
  for (const [text, asked] of [['From now on we squash merges.', false], ['Never deploy on Fridays.', true]]) {
    fs.writeFileSync(stateFile(data), JSON.stringify(drafts));
    s.prompt(text);
    if (asked) assert.match(nudgeOf(s.stop()), /save or skip/);
    saves(s, text);
    s.stop(asked, asked ? 'Saved.' : undefined);
    assert.deepEqual(draftsOf(data), drafts.map((d) => d.text), text);
    assert.equal(remarks(data).find((r) => r.text === text)?.s, 'saved', text);
  }
});

test('an answer that comes while the turn end waits for it asks once, about one message', () => {
  const s = session(project(), undefined, { SUTARTA_JUDGE: 'sleep 1; echo LESSON' });
  s.prompt('The export has to stay under two seconds.');
  const r = nudgeOf(s.stop());
  assert.match(r, /may hold beyond this task/);
  assert.doesNotMatch(r, /An earlier message/);
});

test('the answer to a question about one remark decides it, in whatever words it was saved', () => {
  const s = session(project());
  const text = 'The export has to stay under two seconds, finance runs it live.';
  s.prompt(text);
  assert.match(nudgeOf(s.stop()), /save or skip/);
  saves(s, 'The export stays fast');
  s.stop(true, 'Saved.');
  assert.deepEqual(draftsOf(s.data), []);
});

test('a lesson saved as the answer does not decide the remark asked about with it', () => {
  const s = session(project());
  const text = 'Never deploy on Fridays.';
  s.prompt(text);
  s.fail('npm test', 'Exit code 1');
  s.post('Bash', { command: 'npm run build:ui && npm test' });
  assert.match(nudgeOf(s.stop()), /last message[\s\S]*lesson/);
  saves(s, 'The test needs the ui built first', " --failed 'npm test'");
  s.stop(true, 'Saved the lesson.');
  assert.deepEqual(draftsOf(s.data), [text]);
});
