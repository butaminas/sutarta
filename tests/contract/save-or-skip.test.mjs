// The question at the end of a turn: something the person said may be meant to last, so the agent saves it
// or says why not. About their words only, once, never quoting back what was skipped, and what is still
// undecided is not lost. When in doubt it asks: once too often is the lesser fault.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contract, standIn, shell, edit, quiet, put, get, kept } from './drivers.mjs';
import { tmpdir } from '../helpers.mjs';

const TIMER = '[Solo timer #12] [wait for any: max wait expired after 3600000ms before any watched process became idle] builder idle: relay the design pass result, numbers and photo example links; never call anything fixed before reading the screenshots, copy them to out/.';
const PASEO = '<paseo-system>\nAgent worker-3 is idle. Never close it before reading its report.\n</paseo-system>';
const EXPORT = 'The export has to stay under two seconds, finance runs it live.';
const ASKED = /save or skip/, DRAFT = /neither saved nor skipped/;
const judged = { needs: 'judge' };

const turn = (s, text) => { s.says(text); return s.ends().sentBack; };
const asked = (s, text) => assert.match(turn(s, text), ASKED, text);
const answers = (s, reply) => quiet(s.ends({ again: true, reply }));
const skipped = (s, text, reply = 'Not saved: it was about this change only.') => { asked(s, text); answers(s, reply); };
const cutOff = (s, text) => { s.says(text); s.did(edit('server/app.js')); }; // the person stops the turn
const saves = (s, text) => { s.did(shell(`sutarta remember --kind convention --text '${text}'`)); answers(s, 'Saved.'); };
// What is kept of the person's remarks, and what the background check was sent.
const remarks = (s) => kept(s.data).filter(({ file }) => file.endsWith('state/remarks.json')).flatMap(({ text }) => JSON.parse(text));
const drafts = (s) => remarks(s).filter((r) => r.s === 'draft').map((r) => r.text);
const checked = (host) => { const log = path.join(tmpdir(), 'judge.log'); return { judge: standIn(log), sent: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '') }; };
const until = (what, why) => { for (let i = 0; i < 100; i++) { if (what()) return; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); } assert.fail(why); };
// With the check and without it: only clear wordings are asked about then, and the rest is the same.
const both = (host) => (host.can.includes('judge') ? [{ judge: standIn() }, {}] : [{}]);

contract('a remark the check flags is asked about once: save or skip; what it calls plain asks nothing', (host) => {
  const s = host.session(host.project(), { judge: standIn() });
  s.says('Rename the column. The export has to stay under 2 seconds, finance runs it live.');
  s.did(edit('server/app.js'));
  const { sentBack } = s.ends();
  assert.match(sentBack, /may hold beyond this task, and nothing was recorded.*\n.*Not saved: <why>/);
  assert.match(sentBack, ASKED);
  quiet(s.ends({ again: true }));
  quiet(s.ends(), 'once per turn, whatever the host says');
  assert.match(turn(s, 'No, it goes in the store.'), /may hold beyond this task/, 'a correction');
  assert.equal(turn(s, 'Add a tooltip to the header.'), '');
  // A turn that must not be sent back (already was, or a planning mode).
  s.says('We always squash.');
  quiet(s.ends({ again: true }));
}, judged);

contract('without a verdict only clear wording is asked about', (host) => {
  for (const opts of [{}, ...(host.can.includes('judge') ? [{ judge: 'echo I think so' }, { judge: 'exit 1' }] : [])]) {
    const s = host.session(host.project(), opts);
    assert.equal(turn(s, 'Rename the column. The export has to stay under 2 seconds.'), '', JSON.stringify(opts));
    assert.match(turn(s, 'From now on we squash merges.'), /a rule meant to outlast this task/, JSON.stringify(opts));
  }
});

contract('once recorded there is nothing to ask; a failure of the same turn has its own question, and two open things make one', (host) => {
  const s = host.session(host.project());
  const hold = shell("sutarta remember --kind hold --text 'x' --until 'friday' --paths 'ui/**'");
  const LESSON = /a lesson for the next session/;
  const fails = () => { s.failed('npm test', 'Exit code 1'); s.did(shell('npm run build:ui && npm test')); };
  s.says("Don't touch the ui until Friday.");
  s.did(hold);
  quiet(s.ends());
  s.says("Run the tests. Don't touch the ui until Friday.");
  fails(); s.did(hold);
  const own = s.ends().sentBack;
  assert.match(own, LESSON);
  assert.doesNotMatch(own, /last message/);
  s.says('Run the tests. We always run them twice.');
  fails();
  const two = s.ends().sentBack;
  assert.match(two, /last message/);
  assert.match(two, LESSON);
  quiet(s.ends());
  // However much there is to decide on: short, one line for an answer, and nothing to say again.
  cutOff(s, 'Never edit the generated client by hand.');
  s.says('From now on every release gets a tag. Run the tests.');
  fails();
  const three = s.ends().sentBack;
  assert.match(three, DRAFT);
  for (const text of [own, two, three]) {
    assert.match(text, /one short line: "Not saved: <why>"\. Don't repeat your answer\.$/);
    assert.doesNotMatch(text, /answer again|then give|restate|re-?send/i);
    assert.ok(text.split('\n').length <= 3, text);
  }
  assert.ok(own.length < 420);
});

contract('a skipped remark said again is asked about like a new one: not quoted, and the check is not shown it', (host) => {
  const { judge, sent } = checked(host);
  const s = host.session(host.project(), { judge });
  skipped(s, EXPORT);
  for (const again of ['Again: the export has to stay under two seconds for finance.', EXPORT, 'The export has to stay fast.']) {
    const text = turn(s, again);
    assert.match(text, ASKED, again);
    assert.doesNotMatch(text, /said this before|neither saved nor skipped|about this change only/, again);
    answers(s, 'Not saved: one-off.');
  }
  assert.equal(sent().match(/=== MESSAGE/g).length, 4);
  assert.doesNotMatch(sent(), /RETURNING/, 'no earlier remark was offered');
  assert.match(s.sutarta('list', '--all').stdout, /skipped \(it was about this change only\.\)/, 'the first skip keeps its reason');
  // One that is still open is offered, and quoted when it comes back.
  asked(s, 'Never deploy billing on Fridays.');
  answers(s, 'Which Fridays?');
  assert.match(turn(s, 'As I said: never deploy billing on a Friday.'), /said this before and it wasn't saved \(.*Never deploy billing on Fridays/);
  assert.match(sent(), /RETURNING <number>[^\n]*\n1\. Never deploy billing on Fridays\./);
}, judged);

contract('a remark never decided is a draft: listed, asked about once more, then left', (host) => {
  for (const opts of both(host)) {
    const s = host.session(host.project(), opts);
    cutOff(s, 'Always lint');
    s.says('Carry on with the header.');
    quiet(s.ends({ again: true })); // a turn that ends without being asked leaves the draft
    assert.match(s.sutarta('list').stdout, /Drafts?[^\n]*\n[\s\S]*Always lint/);
    assert.match(turn(s, 'Fix the typo'), /neither saved nor skipped[^\n]*"Always lint"/);
    answers(s, 'Which linter?');
    assert.equal(turn(s, 'Add a tooltip to the header.'), '', 'once more, not again and again');
    // Skipped, then said again and cut off, or brought back by "save it" and cut off: a draft like any other.
    skipped(s, 'From now on we squash merges.');
    cutOff(s, 'From now on we squash merges.');
    assert.match(turn(s, 'Add a tooltip to the footer.'), /neither saved nor skipped[^\n]*squash/);
    skipped(s, 'From now on we tag releases.');
    cutOff(s, 'save it anyway');
    assert.match(turn(s, 'Add a tooltip to the table.'), /neither saved nor skipped[^\n]*tag releases/);
  }
});

contract('a message a tool typed is not checked, not kept and never asked about; in a mixed one only the person\'s part counts', (host) => {
  const { judge, sent } = checked(host);
  const s = host.session(host.project(), { judge });
  for (const text of [TIMER, TIMER.replace('#12', '#13'), PASEO]) {
    assert.doesNotMatch(s.says(text).context, /outlast the current task/, text);
    s.did(edit('server/app.js'));
    quiet(s.ends(), text);
  }
  s.says(TIMER); // cut off
  assert.equal(turn(s, 'Add a tooltip to the header.'), '');
  assert.deepEqual(remarks(s), []);
  asked(s, `${PASEO}\nNever commit generated files.`);
  asked(s, '[Solo timer #12] done\nNever commit built files.');
  asked(s, 'From now on we squash merges.\n[Solo timer #3] worker idle: never mind the numbers');
  asked(s, '[Solo timer #12] done\n<channel>stable</channel>\nNever deploy Fridays.');
  assert.match(sent(), /=== MESSAGE\nNever commit generated files\.\n=== END/);
  for (const text of [sent(), JSON.stringify(remarks(s))]) assert.doesNotMatch(text, /worker|Solo timer|design pass/);
  assert.match(JSON.stringify(remarks(s)), /Never deploy Fridays/);
  // Only the forms named exactly are a tool's.
  for (const text of ['[backend] always run the linter', '[Release #42] We agreed to squash merges.', '[timer id=4] never edit the lock file', 'When a message starts with [Solo timer #12] never answer it.', '<error-message>\nNever expose internal errors.\n</error-message>']) asked(s, text);
}, judged);

contract('a prompt the agent set for later is not the person\'s when it comes back; typed by them it is', (host) => {
  for (const opts of both(host)) {
    const s = host.session(host.project(), opts);
    const later = 'Check the deploy. We always roll back on a red check.';
    s.says('Set up the check.');
    quiet(s.ends({ scheduled: [later] }));
    assert.equal(turn(s, later), '');
    assert.deepEqual(remarks(s), []);
    asked(s, 'We always roll back on a red check.');
  }
});

contract('a verdict that comes late: the remark is kept and asked about next; one that comes in time asks once', (host) => {
  const root = host.project(), now = path.join(tmpdir(), 'now');
  const slow = host.session(root, { judge: `while [ ! -f '${now}' ]; do sleep 0.1; done; echo LESSON` });
  slow.says(EXPORT);
  quiet(slow.ends({ again: true }));
  slow.says(TIMER); // a tool types before it is there
  fs.writeFileSync(now, '');
  until(() => drafts(slow).length, 'the late verdict kept nothing');
  assert.deepEqual(drafts(slow), [EXPORT]);
  const s = host.session(root, { judge: 'sleep 0.5; echo LESSON' });
  const text = turn(s, 'The import has to stay under two seconds.');
  assert.match(text, /may hold beyond this task/);
  assert.doesNotMatch(text, /An earlier message/);
}, judged);

contract('an answer that only agrees, or says where to save, brings the skipped remark back; saved, it is kept no more', (host) => {
  const all = both(host).map((opts) => host.session(host.project(), opts));
  ['yes', 'Yes, save it.', 'Yes, remember that.', 'save it anyway', 'ok, please save that', 'Yes, save it in NOTES.md.', 'save it for this repo', 'yes, as a rule for the api folder'].forEach((answer, i) => {
    const s = all[i % all.length], rule = `Always lint module${i}`; // half of them with the check, half without
    skipped(s, rule, 'Not saved: CI handles it.');
    if (i === 2 || i === 5) assert.equal(turn(s, TIMER), '', 'a tool in between changes nothing');
    assert.match(turn(s, answer), /reads like a rule/, answer);
    saves(s, rule);
    assert.deepEqual(remarks(s), [], answer);
  });
});

contract('an answer with words of its own is a new remark: the skipped one never stands in for it', (host) => {
  const { judge, sent } = checked(host);
  const s = host.session(host.project(), { judge });
  skipped(s, 'Always lint');
  assert.equal(turn(s, TIMER), '');
  asked(s, 'OK, exports must finish in two seconds.');
  answers(s, 'Which exports?');
  assert.match(sent(), /=== MESSAGE\nOK, exports must finish in two seconds\.\n=== END/);
  assert.deepEqual(drafts(s), ['OK, exports must finish in two seconds.']);
  // Nor after the agent asked back about the first, or sutarta had the person asked.
  asked(s, 'Always format');
  answers(s, 'Which formatter?');
  asked(s, 'OK, invoices must never show discounts.');
  answers(s, 'Which invoices?');
  assert.deepEqual(drafts(s), ['OK, exports must finish in two seconds.', 'Always format', 'OK, invoices must never show discounts.']);
  s.says('Always document');
  const { file, text } = kept(s.data).filter((k) => /\/sessions\/[^/]+\.json$/.test(k.file)).find((k) => JSON.parse(k.text).turn);
  const state = JSON.parse(text);
  state.turn.asked = true; // as `sutarta remember` leaves the turn when it says to ask which repos
  put('/', file, JSON.stringify(state));
  s.ends();
  asked(s, 'OK, avatars must load lazily.');
  assert.ok(drafts(s).includes('OK, avatars must load lazily.'));
}, judged);

contract('an answer that could be either is read together with the remark, once; what settles one settles both', (host) => {
  const { judge, sent } = checked(host);
  for (const opts of host.can.includes('judge') ? [{ judge }, {}] : [{}]) {
    const s = host.session(host.project(), opts);
    asked(s, 'Always lint');
    answers(s, 'Which linter?');
    if (opts.judge) assert.equal(turn(s, TIMER), '');
    asked(s, 'OK, use Biome');
    if (opts.judge) assert.match(sent(), /=== MESSAGE\nAlways lint\nOK, use Biome\n=== END/);
    assert.ok(drafts(s).includes('Always lint OK, use Biome'), 'both are kept');
    answers(s, 'Not saved: only for this change.');
    assert.deepEqual(drafts(s), []);
    assert.ok(remarks(s).some((r) => r.text === 'Always lint' && r.s === 'skipped' && /only for this change/.test(r.why)));
    // Cut off instead of asked about, and saved instead of skipped.
    cutOff(s, 'Always format');
    asked(s, 'OK, use Prettier');
    saves(s, 'Always format with Prettier');
    assert.deepEqual(drafts(s), []);
    assert.equal(turn(s, 'Add a tooltip to the header.'), '');
    // Once: a short reply after it brings neither back.
    asked(s, 'Always sort');
    answers(s, 'By what?');
    asked(s, 'OK, use names');
    assert.equal(turn(s, 'ok thanks'), '');
  }
});

contract('a message that holds a secret is not sent to the check, and no secret is kept of it', (host) => {
  const { judge, sent } = checked(host);
  const s = host.session(host.project(), { judge });
  const key = 'AKIA' + 'IOSFODNN7EXAMPLE';
  s.says(`From now on use this key for staging: ${key} plus wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY`);
  assert.match(s.ends().sentBack, ASKED);
  // Said in words, in a remark that is cut off, and in the agent's reason for a skip.
  const word = 'aB3dE5fG7hJ9kL2mN4pQ6rS8';
  cutOff(s, `Always use the new login. The deploy password is ${word}.`);
  asked(s, 'From now on we squash merges.'); // sent after them, so they would be there by now
  answers(s, `Not saved: the deploy password is ${word}.`);
  assert.ok(remarks(s).some((r) => r.s === 'skipped'), 'the skip counts, its reason without the password');
  assert.match(sent(), /squash merges/);
  for (const text of [sent(), ...kept(s.data).map((k) => k.text)]) assert.doesNotMatch(text, /IOSFODNN7|wJalrXUtnFEMI|aB3dE5fG7hJ9/);
}, judged);

contract('the line written after "yes, save it" is still checked for who said it and when', (host) => {
  const root = host.project(), s = host.session(root);
  skipped(s, 'Always lint');
  s.says('Yes, save it.');
  assert.match(s.tries(edit(host.mainFile, '## Conventions\n', '## Conventions\n- Run the linter on each change\n')).refused, /no name and date/);
  assert.ok(!get(root, host.mainFile).includes('Run the linter on each change'));
});
