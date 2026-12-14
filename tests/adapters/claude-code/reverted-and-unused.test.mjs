// Lines of the agent's that a person took out (core/reverted.js), and rules that never come up (core/unused.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, ctxOf, write, git } from './flow.mjs';

const F = 'ui/src/banner.js';
const CODE = ['export function banner(text) {', '  const box = document.createElement("div");', '  box.className = "banner banner-loud";', '  box.textContent = text.toUpperCase();', '  return box;', '}', ''].join('\n');
const HERE = { CLAUDE_CODE_SESSION_ATTENDED: '1' };
const ASKED = /took out or rewrote lines that you had written/;
// A session in which the agent writes a file and ends its turn. data: the machine it runs on.
function wrote(root, data, text = CODE, file = F) {
  const s = session(root, data, HERE);
  s.prompt('Add a banner.');
  s.pre('Write', { file_path: path.join(root, file), content: text });
  write(root, file, text);
  s.stop();
  return s;
}
const start = (root, s, env = HERE) => ctxOf(session(root, s.data, env).first);
const commit = (root, message, author = 'Ana <ana@x.invalid>') => { git(root, 'add', '-A'); git(root, 'commit', '-qm', message, `--author=${author}`); return git(root, 'rev-parse', '--short', 'HEAD').trim(); };
const quiet = CODE.replace('banner banner-loud', 'banner').replace('text.toUpperCase()', 'text');

test('lines a person rewrote: asked once at the next session start, with the commit and who; never the text on disk', () => {
  const root = project();
  const s = wrote(root);
  commit(root, 'Add a banner\n\nCo-Authored-By: Claude <noreply@anthropic.com>', 'Dev One <d@x.invalid>');
  assert.doesNotMatch(start(root, s), ASKED, 'nothing was taken out');
  write(root, F, quiet);
  const id = commit(root, 'Calm the banner');
  const said = start(root, s);
  assert.match(said, ASKED);
  assert.match(said, new RegExp(`${F.replace(/[/.]/g, '\\$&')} \\(2 of 5 lines, commit ${id} by Ana\\)`));
  assert.match(said, /ask the person once/);
  assert.doesNotMatch(start(root, s), ASKED, 'asked once');
  const kept = [];
  for (const f of fs.readdirSync(s.data, { recursive: true })) { const p = path.join(s.data, f); if (fs.statSync(p).isFile()) kept.push(fs.readFileSync(p, 'utf8')); }
  assert.ok(!/toUpperCase|banner-loud|createElement/.test(kept.join('\n')), 'hashes only');
});

test('also without a commit, and when the file is gone or the commit was amended', () => {
  let root = project();
  let s = wrote(root);
  write(root, F, quiet);
  assert.match(start(root, s), /2 of 5 lines, not in a commit/);
  root = project();
  s = wrote(root);
  fs.rmSync(path.join(root, F));
  assert.match(start(root, s), /5 of 5 lines/);
  root = project();
  s = wrote(root);
  commit(root, 'Add a banner'); s.prompt('Thanks.'); s.stop();
  write(root, F, quiet); git(root, 'commit', '-qa', '--amend', '--no-edit');
  assert.match(start(root, s), ASKED);
});

test('not asked: the agent changed it itself, here or elsewhere; moved, reformatted or barely touched; another branch', () => {
  // Itself, in a later session.
  let root = project(), s = wrote(root);
  let b = session(root, s.data, HERE); b.prompt('Calm it.'); b.pre('Edit', { file_path: path.join(root, F), old_string: 'banner banner-loud', new_string: 'banner' }); write(root, F, quiet); b.stop();
  assert.doesNotMatch(start(root, s), ASKED, 'its own later change');
  // Through the shell, in the same session.
  root = project(); s = wrote(root); s.prompt('Calm it.'); write(root, F, quiet); s.stop();
  assert.doesNotMatch(start(root, s), ASKED, 'its own change through the shell');
  // A teammate's agent.
  root = project(); s = wrote(root); commit(root, 'Add'); s.prompt('Thanks.'); s.stop();
  write(root, F, quiet); commit(root, 'Calm it\n\nCo-Authored-By: Claude Opus <noreply@anthropic.com>');
  assert.doesNotMatch(start(root, s), ASKED, "a commit of a teammate's agent");
  // Moved to another file, also a new one git doesn't know yet.
  root = project(); s = wrote(root); fs.renameSync(path.join(root, F), path.join(root, 'ui/src/notice.js'));
  assert.doesNotMatch(start(root, s), ASKED, 'renamed');
  // Formatted: quotes, spaces, semicolons.
  root = project(); s = wrote(root); write(root, F, CODE.replace(/"/g, "'").replace(/;/g, '').replace(/^ {2}/gm, '\t'));
  assert.doesNotMatch(start(root, s), ASKED, 'formatted');
  // One line of many.
  root = project(); const long = Array.from({ length: 20 }, (_, i) => `export const value${i} = ${i} * 2;`).join('\n'); s = wrote(root, undefined, long); write(root, F, long.replace('value7 = 7 * 2', 'value7 = 15'));
  assert.doesNotMatch(start(root, s), ASKED, 'a small touch');
  // Another branch, without the work; back on the branch it is all there.
  root = project(); git(root, 'checkout', '-qb', 'work'); s = wrote(root); commit(root, 'Add'); s.prompt('Thanks.'); s.stop(); git(root, 'checkout', '-q', 'main');
  assert.doesNotMatch(start(root, s), ASKED, 'another branch');
  git(root, 'checkout', '-q', 'work');
  assert.doesNotMatch(start(root, s), ASKED, 'back on it');
  // Nobody there to answer: it waits for a session with a person.
  write(root, F, quiet);
  assert.doesNotMatch(start(root, s, { CLAUDE_CODE_SESSION_ATTENDED: '0' }), ASKED);
  assert.match(start(root, s), ASKED);
});

const id = (r) => { assert.equal(r.status, 0, r.stderr); return /\b\d{8}-[0-9a-f]{8}\b/.exec(r.stdout)[0]; };
test('a rule that did not come up in N sessions is mentioned once; one that did, or an unattended run, is not', () => {
  const root = project();
  const env = { ...HERE, CLAUDE_PLUGIN_OPTION_UNUSED_AFTER: '3', SUTARTA_INDEX: 'off' };
  const s = session(root, undefined, env);
  const quietRule = id(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the legal texts', '--who', 'Ana', '--why', 'none', '--until', 'the audit is done', '--paths', 'docs/legal/**'));
  id(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the styles', '--who', 'Ana', '--why', 'none', '--until', 'the redesign is done', '--paths', 'ui/src/styles.css'));
  const NEVER = /hasn't come up in the last (\d+) sessions/;
  for (let i = 0; i < 3; i++) {
    const x = session(root, s.data, env);
    assert.doesNotMatch(ctxOf(x.first), NEVER, `session ${i + 1}`);
    x.prompt('Make the links green.');
    x.prompt('And the header.'); // the second message of a session doesn't count again
    x.pre('Edit', { file_path: path.join(root, 'ui/src/styles.css'), old_string: 'a', new_string: 'b' });
  }
  const bot = session(root, s.data, { ...env, CLAUDE_CODE_SESSION_ATTENDED: '0' });
  assert.doesNotMatch(ctxOf(bot.first), NEVER, 'nobody is there');
  const said = ctxOf(session(root, s.data, env).first);
  assert.equal(NEVER.exec(said)?.[1], '3');
  assert.match(said, /"Leave the legal texts"/);
  assert.ok(said.includes(`sutarta end ${quietRule}`));
  assert.match(said, /Only on their yes/);
  assert.doesNotMatch(ctxOf(session(root, s.data, env).first), NEVER, 'said once; the other rule came up every time');
  assert.equal(s.sutarta('list').stdout.includes(quietRule), true, 'nothing is retired by itself');
  // 0: never.
  const off = { ...env, CLAUDE_PLUGIN_OPTION_UNUSED_AFTER: '0' };
  const t = session(project(), undefined, off);
  id(t.sutarta('remember', '--kind', 'hold', '--text', 'Leave the legal texts', '--who', 'Ana', '--why', 'none', '--until', 'the audit is done', '--paths', 'docs/legal/**'));
  for (let i = 0; i < 5; i++) { const x = session(t.base.cwd, t.data, off); assert.doesNotMatch(ctxOf(x.first), NEVER); x.prompt('Hi.'); }
});
