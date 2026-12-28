// A reason in words the person didn't use may be theirs all the same: said in another form or language. Code can't tell,
// so the agent is asked once, together with whatever else is asked, and the same command again saves it.
import assert from 'node:assert/strict';
import { commandOf, contract, idIn, ok, quiet, shell } from './drivers.mjs';
import { tmpdir } from '../helpers.mjs';
import { workspace } from '../lib/workspace.mjs';

const ASKED = /is this why the rule exists, as the person gave it \(perhaps in other words or another language\), and not how they felt about it: ".+"\? Then run the same command again.*--why none.*don't ask the person/;
const task = (s, why, ...more) => s.sutarta('remember', '--kind', 'task', '--text', 'Export the orders before an import', '--who', 'me', '--why', why, '--task', 'import', ...more);
const convention = (s, why, ...more) => s.sutarta('place', '--kind', 'convention', '--text', 'Export the orders before an import', '--who', 'me', '--why', why, '--where', 'all', ...more);
const said = (host, text, opts = {}) => { const s = host.session(host.project(), { writes: true, ...opts }); s.says(text); return s; };
const asked = (r) => { assert.equal(r.status, 4, r.stdout); assert.match(r.stderr, ASKED); assert.equal(r.stdout, ''); return r; };
const RULE = 'From now on export the orders before an import';

contract('a reason in another form of their word, or an invented one, is asked about once; the same command saves it', (host) => {
  for (const save of [task, convention]) for (const [text, why] of [
    [`${RULE}, we keep losing them.`, 'orders were lost'],
    [`${RULE}.`, 'auditors demanded backups'],
  ]) {
    const s = said(host, text);
    asked(save(s, why));
    assert.doesNotMatch(s.sutarta('list').stdout, /Export the orders/, 'nothing was saved');
    const { stdout } = ok(save(s, why));
    assert.match(save === convention ? stdout : s.sutarta('list').stdout, new RegExp(why));
  }
}, { needs: 'heard' });

contract('…and with --why none it is saved at once, without a reason', (host) => {
  for (const save of [task, convention]) {
    const s = said(host, `${RULE}.`);
    asked(save(s, 'auditors demanded backups'));
    assert.doesNotMatch(ok(save(s, 'none')).stdout, /auditors/);
  }
}, { needs: 'heard' });

contract('…not about their own reason, one in a language with other letters, or where nothing is known of what they said', (host) => {
  for (const text of [`${RULE}, orders were lost last week.`, 'Prieš importą visada išsaugok užsakymus, nes juos prarandame.', 'Exporta los pedidos antes de importar, porque así no los perdemos.']) for (const save of [task, convention]) ok(save(said(host, text), 'orders were lost'));
  ok(task(host.session(host.project(), { writes: true }), 'orders were lost'));
}, { needs: 'heard' });

contract('…once about one in a language written in plain letters', (host) => {
  for (const text of ['Exporta los pedidos antes de importar, porque los perdemos.', 'Pries importa visada issaugok uzsakymus, nes juos prarandame.']) {
    const s = said(host, text), save = () => task(s, 'they keep vanishing');
    asked(save());
    ok(save());
  }
}, { needs: 'heard' });

contract('…not when they wrote that language in the session before', (host) => {
  const root = host.project(), data = tmpdir(), before = host.session(root, { data, writes: true });
  before.says('Just for today: don\'t touch package.json, Šarūnas atnaujina priklausomybes.');
  before.ends();
  const s = host.session(root, { data, writes: true });
  s.says('Add an npm script called lint.');
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'Do not touch package.json', '--who', 'me', '--why', 'dependencies are being upgraded', '--task', 'upgrade'));
}, { needs: 'heard' });

contract('two questions come as one, and one answer is for both', (host) => {
  for (const save of [task, convention]) {
    const s = said(host, 'What does this project do?'), first = asked(save(s, 'auditors demanded backups'));
    assert.match(first.stderr, /\nAlso: nothing was saved yet: this rule shares no word with what the person said/);
    ok(save(s, 'auditors demanded backups'));
  }
  // For other repos: with the question about a day long ago too.
  const w = workspace(), s = host.session(w.a, { env: { SUTARTA_SHARED: w.shared }, writes: true });
  s.says(`${RULE}.`);
  const old = () => s.sutarta('place', '--kind', 'convention', '--text', 'Export the orders before an import', '--who', 'me', '--when', '2026-01-04', '--why', 'auditors demanded backups', '--repos', 'submodule-b');
  assert.match(asked(old()).stderr, /\nAlso: nothing was saved yet: --when '2026-01-04' is \d+ days ago/);
  ok(old());
}, { needs: 'heard' });

contract('the reason is asked about once in a session, also when the rest of the rule is put right; again in the next', (host) => {
  const root = host.project(), s = host.session(root, { writes: true }), why = 'auditors demanded backups';
  s.says(`${RULE}.`);
  asked(task(s, why));
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'Export all the orders before an import', '--who', 'me', '--why', why, '--task', 'import'));
  const next = host.session(root, { data: s.data, writes: true });
  next.says(`${RULE}.`);
  asked(next.sutarta('remember', '--kind', 'task', '--text', 'Export the orders before a sync', '--who', 'me', '--why', why, '--task', 'sync'));
}, { needs: 'heard' });

contract('before the person is asked to approve a weaker rule, the agent is asked about its reason; not again after their yes', (host) => {
  const s = said(host, 'Nobody touches ui and docs until Ben says so.');
  const hold = (paths, ...more) => ['remember', '--kind', 'hold', '--text', 'Nobody touches ui and docs', '--who', 'me', '--until', 'Ben says so', '--ends', 'none', '--paths', paths, ...more];
  const id = idIn(ok(s.sutarta(...hold('ui/**,docs/**', '--why', 'none'))));
  const weaker = hold('docs/**', '--why', 'auditors demanded backups', '--replaces', id), put = () => s.tries(shell(commandOf(weaker)));
  const first = put();
  assert.match(first.refused, ASKED);
  assert.equal(first.asks, '', 'the person is not asked yet');
  const then = put();
  if (!host.can.includes('ask')) return assert.match(then.refused, /needs the person's approval/);
  assert.match(then.asks, /replaces a rule/);
  ok(s.agentRuns(weaker, true));
}, { needs: 'heard' });

contract('a helper agent, which can ask nobody, gets the same question once, and the person none', (host) => {
  if (!host.can.includes('heard')) return;
  const s = said(host, `${RULE}.`), args = ['remember', '--kind', 'task', '--text', 'Export the orders before an import', '--who', 'me', '--why', 'auditors demanded backups', '--task', 'import'];
  const call = s.tries(shell(commandOf(args)), 'helper-1');
  assert.equal(call.asks + call.refused, '');
  if (host.name === 'claude-code') asked(s.agentRuns(args)); // Codex's hook has run it already, with the question as its answer
  ok(s.agentRuns(args));
}, { needs: 'helpers' });
