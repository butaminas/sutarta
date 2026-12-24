// One rule in the place of another (replace.test.mjs), when two CLIs share the project's rules: from either one, for a
// rule said in either, with the same question to the person, and for both at once.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cliData } from '../helpers.mjs';
import { base } from '../../core/machine.js';
import { EVERY, TEXT, rule } from './kinds.mjs';
import { twoClis, commandOf, idIn, ok, shell } from './drivers.mjs';

const NEW = 'Ana now wants it that way';
const start = (host, root, data = cliData()) => host.session(root, { data });
const listed = (s) => ok(s.sutarta('list')).stdout;
const place = (root) => fs.readdirSync(path.join(base(), 'projects')).map((k) => path.join(base(), 'projects', k)).find((d) => JSON.parse(fs.readFileSync(path.join(d, 'project.json'), 'utf8')).root === root);

for (const kind of Object.keys(EVERY).filter((k) => !EVERY[k].line && !EVERY[k].onlyShared)) for (const said of ['before', 'after']) {
  const { inForce } = EVERY[kind];
  twoClis(`${kind}, said in the other tool ${said} they shared: a correction takes its place for both`, (host, other) => {
    const root = host.project();
    let b = start(other, root), a, id;
    if (said === 'before') { id = idIn(ok(b.sutarta(...rule(kind, TEXT)))); a = start(host, root); b.starts('startup'); }
    else { a = start(host, root); b.starts('startup'); id = idIn(ok(b.sutarta(...rule(kind, TEXT)))); }
    assert.match(listed(a), new RegExp(id));
    const again = rule(kind, NEW, '--replaces', id);
    const r = ok(kind === 'task' ? a.personRuns(...again) : a.sutarta(...again)), now = idIn(r);
    assert.match(r.stdout, new RegExp(`It takes the place of ${id}`));
    for (const s of [a, b]) { assert.match(listed(s), new RegExp(now)); assert.doesNotMatch(listed(s), new RegExp(id)); }
    for (const [h, data] of [[host, a.data], [other, b.data]]) {
      const text = inForce({ here: () => h.session(root, { data }) });
      assert.match(text, new RegExp(NEW)); assert.doesNotMatch(text, new RegExp(TEXT));
    }
    assert.match(fs.readFileSync(path.join(place(root), 'memories', `${id}.md`), 'utf8'), new RegExp(`ended_why: "replaced by ${now}"`));
  });

  twoClis(`${kind}, said in the other tool ${said} they shared: one that does less waits for the person, with both shown`, (host, other) => {
    const root = host.project();
    let b = start(other, root), a, id;
    if (said === 'before') { id = idIn(ok(b.sutarta(...rule(kind, TEXT)))); a = start(host, root); b.starts('startup'); }
    else { a = start(host, root); b.starts('startup'); id = idIn(ok(b.sutarta(...rule(kind, TEXT)))); }
    a.says('change that rule');
    const { asks, refused } = a.tries(shell(commandOf(rule(kind, NEW, '--until', 'June', '--ends', '2099-06-24', '--replaces', id))));
    assert.match(asks || refused, new RegExp(`may end sooner[^]*Now: ${kind} "${TEXT}"[^]*Then: ${kind} "${NEW}"`));
    for (const s of [a, b]) assert.match(listed(s), new RegExp(id));
  });
}

twoClis('a rule for the other tool alone is not replaced from this one', (host, other) => {
  const root = host.project(), a = start(host, root), b = start(other, root);
  a.starts('startup');
  const id = idIn(ok(b.sutarta(...rule('hold', TEXT, '--for', other.name))));
  const r = a.sutarta(...rule('hold', NEW, '--replaces', id));
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stderr, /there is no such rule/);
  assert.match(listed(b), new RegExp(id));
});

// Rules on the same thing are brought up by replace.js, the rest by the news that the rules are shared now: each once.
for (const when of ['at a start', 'with a message']) twoClis(`when sharing begins ${when}, a rule about the same thing as one here is named once, the others too`, (host, other) => {
  const root = host.project(), hold = (s, text, file) => idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', text, '--who', 'Ana', '--why', 'none', '--until', 'the audit is over', '--paths', file)));
  const a = host.session(root, { data: cliData() }), mine = hold(a, 'Leave the greeting as it is', 'server/greet.js'), footer = hold(a, 'The footer stays', 'web/footer.js');
  // A file that can't be brought along keeps the two apart, so each has rules of its own when they come together.
  const own = path.join(a.data, 'projects'), inWay = path.join(own, fs.readdirSync(own)[0], 'memories', '20260101-00000001.md');
  fs.symlinkSync(path.join(root, 'package.json'), inWay);
  const b = other.session(root, { data: cliData() });
  const same = hold(b, 'Nobody changes the greeting', 'server/greet.js'), second = hold(b, 'Hands off the footer', 'web/footer.js'), apart = hold(b, 'Leave the menu alone', 'web/menu.js');
  fs.unlinkSync(inWay);
  if (when === 'with a message') b.starts('startup');
  const text = (when === 'at a start' ? a.starts('startup') : a.says('go on')).context;
  const [news, doubles] = [/hold here from now on:\n((?:- .*\n?)*)/, /about the same thing[^\n]*:\n((?:- .*\n?)*)/].map((re) => re.exec(text)?.[1] || '');
  assert.match(news, new RegExp(apart), text);
  for (const id of [same, second]) assert.doesNotMatch(news, new RegExp(id), 'also not the second pair, which comes up in the next session');
  // One pair now, the other in the next session.
  const next = a.starts('startup').context, later = /about the same thing[^\n]*:\n((?:- .*\n?)*)/.exec(next)?.[1] || '';
  const [one, two] = doubles.includes(same) ? [[mine, same], [footer, second]] : [[footer, second], [mine, same]];
  for (const [said, ids, not] of [[doubles, one, two], [later, two, one]]) for (const id of ids) { assert.match(said, new RegExp(id)); assert.ok(!said.includes(not[0])); }
  assert.ok(!(doubles + later).includes(apart));
  assert.doesNotMatch(next, /hold here from now on/);
});
