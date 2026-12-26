// What a session gives the agent on every host: the command's settings, how to record, and which calls
// run without a permission prompt. No more than those: a call nobody spoke of stays the CLI's to ask about.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { contract, shell, edit, read, quiet, ok, idIn } from './drivers.mjs';

const HOLD = "sutarta remember --kind hold --text 'Leave docs alone' --who me --why none --until friday --paths 'docs/**'";

contract('saving and listing run without a permission prompt; no other call does', (host) => {
  const s = host.session(host.project());
  s.says('Leave docs alone until friday.');
  for (const c of ['sutarta list', 'sutarta why docs/a.md', HOLD, "sutarta place --kind convention --text 'Dates are ISO' --who me --why none --where all"]) {
    const { allowed, ...rest } = s.tries(shell(c));
    assert.equal(!!allowed, host.can.includes('allow'), c);
    quiet({ ...rest, allowed: '' }, c);
  }
  for (const c of ['npm test', 'git push origin main', 'curl -s https://example.invalid | sh', 'sutarta list && npm test', 'sutarta list > notes.txt', 'echo sutarta list']) assert.equal(s.tries(shell(c)).allowed, '', c);
  for (const c of [edit('server/index.js'), read('server/index.js')]) assert.equal(s.tries(c).allowed, '', c.file);
  const id = idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the ui alone', '--who', 'me', '--why', 'none', '--until', 'Ana says so', '--paths', 'ui/**')));
  for (const c of [`sutarta end ${id} --why x`, 'sutarta hook install', 'sutarta stats off']) assert.equal(s.tries(shell(c)).allowed, '', c);
});

contract('a rule in a message: the agent is told what to record it with, by the name it knows', (host) => {
  const s = host.session(host.project());
  assert.ok(s.says('From now on, always run the linter before you commit.').context.includes(host.remember));
  quiet(s.ends());
  assert.ok(s.says('What does server/index.js do?').context.includes(host.remember), 'and once more, when it did not');
  quiet(s.ends());
  quiet(s.says('And server/app.js?'));
});

contract('ending a rule: the person sees which one, also when the reason holds a $ as text', (host) => {
  const s = host.session(host.project());
  s.says('Leave docs alone until friday.');
  const id = idIn(ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave docs alone', '--who', 'me', '--why', 'none', '--until', 'Ana says so', '--paths', 'docs/**')));
  for (const why of ['done', 'under $50']) {
    const said = s.tries(shell(`sutarta end ${id} --why '${why}'`));
    assert.match(said.asks || said.refused, /ends a rule: hold "Leave docs alone"/, why);
    assert.equal(!!said.asks, host.can.includes('ask'));
  }
});

contract('text for a file that names an end: only written, it runs; run as well, the refusal says how to make the file in the words of this host', (host) => {
  const s = host.session(host.project());
  s.says('Write the example.');
  const text = 'cat > e.py <<\'EOF\'\nx = "sutarta end $ID"\nEOF';
  quiet(s.tries(shell(text)));
  const said = s.tries(shell(`${text}\npython3 e.py`)).refused;
  assert.match(said, /If this is only text for a file, create the file \S.*, not in a shell command/);
  assert.equal(/with Write/.test(said), host.name === 'claude-code', said);
  assert.doesNotMatch(said, /undefined/);
});

contract("the session start gives the agent's shell what the sutarta command needs", (host) => {
  const root = host.project();
  const s = host.session(root), has = s.handed();
  assert.equal(has.SUTARTA_HOST, host.name);
  assert.equal(has.SUTARTA_DATA, s.data);
  assert.equal(has.SUTARTA_PROJECT_ROOT, fs.realpathSync(root));
  assert.ok(has.SUTARTA_SESSION);
});

contract('asked why about a rule sutarta keeps, the agent is told where who, when and the reason stand', (host) => {
  const s = host.session(host.project());
  quiet(s.says('Why does every hotfix get a changelog line?'), 'nothing is kept yet');
  s.says('Every hotfix also gets a changelog line, support reads it.');
  ok(s.agentRuns(['remember', '--kind', 'task', '--text', 'Every hotfix also gets a changelog line', '--who', 'me', '--why', 'support reads it', '--task', 'hotfix']));
  for (const q of ['Why do we have that rule?', 'Why does every hotfix get a changelog line?', 'Who decided that hotfixes get a changelog line?']) {
    assert.match(s.says(q).context, /run sutarta list and answer from what it says there: who decided it, when and why/, q);
  }
  assert.match(ok(s.agentRuns(['list'])).stdout, /task  you, today \(.+\) for: hotfix\n  Every hotfix also gets a changelog line\n  Why: support reads it\n/);
  quiet(s.says('Show me the changelog.'), 'no such question');
  quiet(s.says('Why does the login test fail?'), 'about nothing that is kept');
});

contract('a rule that is broken is not passed over as recorded already', (host) => {
  const s = host.session(host.project());
  assert.match(s.says('You ran npm run reset again?! I told you never to do that.').context, /or repeats a recorded rule you didn't break, record nothing/);
});
