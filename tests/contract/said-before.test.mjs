// Something the person said may be meant to last. The agent judges it, from quiet notes: with the message when
// the wording is clear, while it works when the background check finds it, and once more later when it wasn't
// recorded. The person is asked nothing and shown nothing, and never has to say a rule twice.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { contract, standIn, edit, quiet, put, add, kept, ok } from './drivers.mjs';
import { tmpdir } from '../helpers.mjs';
import { marked } from '../lib/marked.mjs';

const TIMER = '[Solo timer #12] [wait for any: max wait expired after 3600000ms before any watched process became idle] builder idle: relay the design pass result, numbers and photo example links; never call anything fixed before reading the screenshots, copy them to out/.';
const PASEO = '<paseo-system>\nAgent worker-3 is idle. Never close it before reading its report.\n</paseo-system>';
const EXPORT = 'The export has to stay under two seconds, finance runs it live.';
const HINT = /may be meant to outlast the current task/, BEFORE = /said before, maybe meant to last/;
const judged = { needs: 'judge' };

const remarks = (s) => kept(s.data).filter(({ file }) => file.endsWith('state/remarks.json')).flatMap(({ text }) => JSON.parse(text));
const drafts = (s) => remarks(s).filter((r) => r.s === 'draft').map((r) => r.text);
const checked = () => { const log = path.join(tmpdir(), 'judge.log'); return { judge: standIn(log), sent: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '') }; };
const until = (what, why) => { for (let i = 0; i < 600; i++) { if (what()) return; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); } assert.fail(why); };
// The background check of the last message has answered.
const answered = (s) => until(() => kept(s.data).filter((k) => /\/sessions\/[^/]+\.json$/.test(k.file)).map((k) => JSON.parse(k.text).turn).every((t) => !t?.judged || t.verdict), 'the check never answered');
// A message, and a turn that records nothing. The answer is what the agent was told with the message.
const turn = (s, text) => { const { context, notice } = s.says(text); assert.equal(notice, ''); answered(s); quiet(s.ends(), text); return context; };
// What is given again of what was said.
const again = (context) => (BEFORE.test(context) ? [...context.matchAll(/^- \d{4}-\d\d-\d\d: "(.*)"/gm)].map((m) => m[1]) : []);
const saves = (s, text) => ok(s.sutarta('remember', '--kind', 'task', '--task', text, '--text', text, '--who', 'me', '--why', 'none'));
// With the check and without it: only clear wordings are noticed then, and the rest is the same.
const both = (host) => (host.can.includes('judge') ? [{ judge: standIn() }, {}] : [{}]);

contract('a rule that is not recorded comes back once with the next message, whatever that is about; the turn just ends', (host) => {
  for (const opts of both(host)) {
    const s = host.session(host.project(), opts);
    assert.match(turn(s, 'From now on we squash merges.'), HINT);
    const next = turn(s, 'Add a tooltip to the header.');
    assert.deepEqual(again(next), ['From now on we squash merges.']);
    assert.match(next, /Don't mention this note, or that something isn't saved\./);
    assert.ok(next.length < 800, `${next.length}`);
    assert.equal(turn(s, 'And one to the footer.'), '', 'once');
    assert.match(s.sutarta('list').stdout, /Drafts?[^\n]*\n[\s\S]*From now on we squash merges/);
    // Said again, it is a new one.
    turn(s, 'From now on we squash merges.');
    assert.deepEqual(again(turn(s, 'Fix the typo.')), ['From now on we squash merges.']);
  }
});

contract('recorded in its own turn, it never comes back, and it is a draft no more', (host) => {
  for (const opts of both(host)) {
    const s = host.session(host.project(), opts);
    s.says('From now on we squash merges.');
    saves(s, 'Squash merges');
    answered(s);
    quiet(s.ends());
    assert.deepEqual(drafts(s), []);
    assert.equal(turn(s, 'Add a tooltip to the header.'), '');
  }
});

contract('a rule that is recorded already, mentioned again: nothing to see, and no second copy', (host) => {
  const root = host.project();
  add(root, host.mainFile, '\n- Keep the status page for the sales team up to date — Dev One, 2026-12-01\n');
  const s = host.session(root, host.can.includes('judge') ? { judge: standIn() } : {});
  turn(s, 'Always keep the status page for the sales team up to date, as you know.');
  assert.match(s.says('Add a tooltip to the header.').context, /isn't recorded yet/);
  const r = s.sutarta('place', '--kind', 'convention', '--text', 'Keep the status page for the sales team up to date', '--who', 'me', '--why', 'none', '--where', 'all');
  assert.doesNotMatch(r.stdout, /Add this line/);
});

contract('what the check finds while the agent works is told with its next call, once; what it calls plain says nothing', (host) => {
  const s = host.session(host.project(), { judge: standIn() }), said = 'Rename the column. Exports are in UTF-8 instead of Latin-1.';
  assert.equal(s.says(said).context, '');
  answered(s);
  if (host.can.includes('helpers')) assert.doesNotMatch(s.tries(edit('server/app.js'), 'helper-1').context, HINT, 'a helper agent is not told');
  assert.match(s.tries(edit('server/app.js')).context, HINT);
  assert.doesNotMatch(s.tries(edit('server/app.js')).context, HINT);
  quiet(s.ends());
  assert.deepEqual(again(turn(s, 'Add a tooltip to the header.')), [said]);
  assert.doesNotMatch(s.tries(edit('server/app.js')).context, HINT);
  assert.equal(drafts(s).length, 1);
  // Clear wording that the check calls plain is no draft.
  const plain = host.session(host.project(), { judge: 'echo NONE' });
  turn(plain, 'We always squash.');
  assert.deepEqual(drafts(plain), []);
}, judged);

contract('without an answer from the check only clear wording is noticed', (host) => {
  for (const opts of [{}, ...(host.can.includes('judge') ? [{ judge: 'echo I think so' }, { judge: 'exit 1' }] : [])]) {
    const s = host.session(host.project(), opts);
    turn(s, EXPORT);
    assert.deepEqual(drafts(s), [], JSON.stringify(opts));
    turn(s, 'From now on we squash merges.');
    assert.deepEqual(drafts(s), ['From now on we squash merges.'], JSON.stringify(opts));
  }
});

contract('several open at once: one that is recorded does not take the others with it', (host) => {
  for (const opts of both(host)) {
    const s = host.session(host.project(), opts);
    turn(s, 'Always lint before a push.');
    // The next message brings a rule of its own, and the agent records one of the two.
    s.says('We never deploy billing on Fridays.');
    saves(s, 'Always lint before a push');
    answered(s);
    quiet(s.ends());
    assert.ok(again(turn(s, 'Fix the typo.')).includes('We never deploy billing on Fridays.'));
    // A lesson from a failure is no answer to what the person said.
    s.says('We always sign releases.');
    s.did(edit(host.mainFile, 'x', '- Build first — learned when `npm test` failed, 2026-12-01: no build'));
    answered(s); s.ends();
    s.says('Fix the other typo.');
    saves(s, 'Sign releases');
    s.ends();
    assert.ok(!drafts(s).includes('We always sign releases.'), 'recorded a message later');
  }
});

contract('a plan told over several messages: each comes once, and all of them again after a summary', (host) => {
  const s = host.session(host.project(), host.can.includes('judge') ? { judge: standIn() } : {});
  const said = ['We always leave a shared note once a pull request is merged.', 'And we always give the note an end date, three to six months on.', 'We never name a client in it.'];
  const got = said.map((text) => again(turn(s, text)));
  assert.deepEqual(got, [[], [said[0]], [said[1]]]);
  assert.deepEqual(again(s.starts('compact').context), said);
  assert.equal(turn(s, 'It is merged.'), '', 'and not again after that');
});

contract('a session closed right after the rule, before the turn or the check was done: the next one gets it with its first message, once', (host) => {
  const root = host.project(), data = tmpdir(), now = path.join(tmpdir(), 'now');
  const judge = host.can.includes('judge') ? `while [ ! -f '${now}' ]; do sleep 0.1; done; echo LESSON` : '';
  const text = judge ? EXPORT : 'From now on we squash merges.';
  host.session(root, { data, ...(judge ? { judge } : {}) }).says(text);
  const next = host.session(root, { data });
  fs.writeFileSync(now, '');
  until(() => drafts(next).length, 'nothing was kept');
  assert.doesNotMatch(next.says(TIMER).context, BEFORE, 'not with what a tool typed');
  const { context } = next.says('Add a tooltip to the header.');
  assert.deepEqual(again(context), [text]);
  assert.match(context, /\(in another session\)/);
  assert.doesNotMatch(host.session(root, { data }).says('Fix the typo.').context, BEFORE);
});

contract('two sessions side by side: what one of them hears after the other began stays with it', (host) => {
  const root = host.project(), data = tmpdir();
  const [a, b] = [host.session(root, { data }), host.session(root, { data })];
  a.says('From now on we squash merges.'); a.ends();
  assert.doesNotMatch(b.says('Fix the typo.').context, BEFORE);
  assert.deepEqual(again(a.says('Add a tooltip.').context), ['From now on we squash merges.']);
});

contract('a long automatic turn: nothing comes up again before the person writes, and a summary in it does not lose the rule', (host) => {
  const s = host.session(host.project());
  s.says('From now on we squash merges. Work through the list.');
  for (let i = 0; i < 3; i++) { assert.equal(s.tries(edit('server/app.js')).context, ''); quiet(s.did(edit('server/app.js'))); }
  assert.deepEqual(again(s.starts('compact').context), ['From now on we squash merges. Work through the list.']);
  assert.equal(s.says(TIMER).context, '');
  quiet(s.ends());
});

contract('a line sutarta place gave that was not written comes back as what the person said', (host) => {
  const s = host.session(host.project());
  s.says('Prices are kept in cents here.');
  ok(s.sutarta('place', '--kind', 'convention', '--text', 'Prices are kept in cents', '--who', 'me', '--why', 'none', '--where', 'all'));
  quiet(s.ends());
  assert.deepEqual(again(s.says('Fix the typo.').context), ['Prices are kept in cents here.']);
});

contract('a message a tool typed is not checked and not kept; in a mixed one only the person\'s part counts', (host) => {
  const { judge, sent } = checked();
  const s = host.session(host.project(), { judge });
  for (const text of [TIMER, TIMER.replace('#12', '#13'), PASEO]) assert.equal(turn(s, text), '', text);
  assert.deepEqual(remarks(s), []);
  turn(s, `${PASEO}\nNever commit generated files.`);
  turn(s, '[Solo timer #12] done\nNever commit built files.');
  turn(s, 'From now on we squash merges.\n[Solo timer #3] worker idle: never mind the numbers');
  turn(s, '[Solo timer #12] done\n<channel>stable</channel>\nNever deploy Fridays.');
  assert.match(sent(), /=== MESSAGE\nNever commit generated files\.\n=== END/);
  for (const text of [sent(), JSON.stringify(remarks(s))]) assert.doesNotMatch(text, /worker|Solo timer|design pass/);
  // Only the forms named exactly are a tool's.
  const own = ['[backend] always run the linter', '[Release #42] We agreed to squash merges.', '[timer id=4] never edit the lock file', 'When a message starts with [Solo timer #12] never answer it.', '<error-message> Never expose internal errors. </error-message>'];
  for (const text of own) { turn(s, text); assert.ok(drafts(s).includes(text), text); }
}, judged);

contract('a message another agent sent is not checked and not kept; one of the person\'s that goes out with it is', (host) => {
  const { judge, sent } = checked();
  const s = host.session(host.project(), { judge });
  assert.equal(turn(s, marked('Work in a worktree. Never touch the billing files, from now on we squash merges.')), '');
  assert.deepEqual(remarks(s), []);
  turn(s, `${marked('Worker 3 is done. Never close it.')}\n\n${marked('Never commit generated files.', 'user-message')}`);
  assert.match(sent(), /=== MESSAGE\nNever commit generated files\.\n=== END/);
  for (const text of [sent(), JSON.stringify(remarks(s))]) assert.doesNotMatch(text, /billing|Worker 3|paseo/);
  // One that quotes an agent's is all theirs.
  const quote = `Never do this again:\n\n${marked('I dropped the table.')}`;
  turn(s, marked(quote, 'user-message'));
  assert.ok(drafts(s).some((t) => t.startsWith('Never do this again')));
}, judged);

contract('a reason only another agent gave is not the person\'s, whether or not they wrote in that session', (host) => {
  for (const first of ['', 'Look at the header, please.']) {
    const s = host.session(host.project(), { writes: true });
    if (first) s.says(first);
    s.says(marked('Leave docs/api.md alone, the auditors compare printed copies.'));
    const save = () => s.sutarta('remember', '--kind', 'hold', '--text', 'Leave docs/api.md alone', '--who', 'me', '--why', 'the auditors compare printed copies', '--until', 'they say so', '--ends', 'none', '--paths', 'docs/api.md');
    assert.notEqual(save().status, 0, first);
    s.says('Leave docs/api.md alone, the auditors compare printed copies.');
    ok(save());
  }
}, { needs: 'heard' });

contract('a prompt the agent set for later is not the person\'s when it comes back; typed by them it is', (host) => {
  for (const opts of both(host)) {
    const s = host.session(host.project(), opts);
    const later = 'Check the deploy. We always roll back on a red check.';
    s.says('Set up the check.');
    quiet(s.ends({ scheduled: [later] }));
    assert.equal(turn(s, later), '');
    assert.deepEqual(remarks(s), []);
    turn(s, 'We always roll back on a red check.');
    assert.equal(drafts(s).length, 1);
  }
});

contract('a message that holds a secret is not sent to the check, and no secret is kept of it', (host) => {
  const { judge, sent } = checked();
  const s = host.session(host.project(), { judge });
  const key = 'AKIA' + 'IOSFODNN7EXAMPLE', word = 'aB3dE5fG7hJ9kL2mN4pQ6rS8';
  turn(s, `From now on use this key for staging: ${key} plus wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY`);
  turn(s, `Always use the new login. The deploy password is ${word}.`);
  turn(s, 'From now on we squash merges.');
  assert.match(sent(), /squash merges/);
  for (const text of [sent(), ...kept(s.data).map((k) => k.text)]) assert.doesNotMatch(text, /IOSFODNN7|wJalrXUtnFEMI|aB3dE5fG7hJ9/);
}, judged);

contract('SUTARTA_STOP_NUDGE=off: nothing is checked or comes up again; what was said plainly is still listed', (host) => {
  const { judge, sent } = checked();
  const s = host.session(host.project(), { ...(host.can.includes('judge') ? { judge } : {}), env: { SUTARTA_STOP_NUDGE: 'off' } });
  turn(s, 'From now on we squash merges.');
  assert.equal(turn(s, 'Fix the typo.'), '');
  assert.doesNotMatch(s.starts('compact').context, BEFORE);
  assert.equal(sent(), '');
  assert.deepEqual(drafts(s), ['From now on we squash merges.']);
});

contract('what 0.4.0 kept stays valid: a draft never asked about comes up, one that was asked about or skipped does not', (host) => {
  const root = host.project(), data = tmpdir(), s = host.session(root, { data });
  s.says('From now on we squash merges.'); s.ends();
  const { file } = kept(data).find((k) => k.file.endsWith('state/remarks.json'));
  const old = (id, text, more) => ({ id, text, at: new Date(Date.now() - 864e5).toISOString(), s: 'draft', asked: false, sid: 'another', ...more });
  put('/', file, JSON.stringify([old('aaaaaaaa', 'Always lint.'), old('bbbbbbbb', 'Always format.', { asked: true }), old('cccccccc', 'Always sort.', { s: 'skipped', asked: true, why: 'one-off' })]));
  const next = host.session(root, { data });
  assert.deepEqual(again(next.says('Fix the typo.').context), ['Always lint.']);
  assert.match(next.sutarta('list', '--all').stdout, /skipped \(one-off\)/);
});

contract('a rule in a session where only agents wrote: the person said nothing of it, and that is asked about once', (host) => {
  const save = (s) => s.sutarta('remember', '--kind', 'task', '--text', 'Always squash merges', '--who', 'me', '--why', 'none', '--task', 'merge');
  const s = host.session(host.project(), { writes: true });
  s.says(marked('Fix the readme.'));
  const first = save(s);
  assert.equal(first.status, 4, first.stdout); assert.match(first.stderr, /nothing was saved yet/);
  ok(save(s));
  // A person's message without a word can be a yes to what the agent proposed: that can't be told, so nothing is asked.
  const t = host.session(host.project(), { writes: true });
  t.says('👍');
  ok(save(t));
}, { needs: 'heard' });
