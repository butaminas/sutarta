// A link the person asks to keep, in every file Claude Code writes: a plan, a doc, an instruction file, a skill, a
// memory. It passes whole, by every tool, and Claude is told where to look; a real key by the same routes is refused,
// with its kind and line. The links and keys are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../../helpers.mjs';
import { project, session as open, denied, ctxOf, reasonOf, write, git } from './flow.mjs';

const LINK = 'https://claude.ai/artifact/Kq7Zr2TnXw9PbLm4Vd6Hs3?sk=x-Rt5bNwQeYhJcUkTs7gLz#a1b2c3d4-5e6f';
const GHP = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
const NOTE = /may be (?:a secret was|secrets were) written in /;
const TOP = '# Plan\n\n- Step one.\n';

// A project, a home and a config folder of its own, with a file in each place a link may go.
function places() {
  const root = project(), home = tmpdir(), other = tmpdir(), cfg = path.join(home, '.claude');
  const s = open(root, tmpdir(), { SUTARTA_JUDGE: 'off', HOME: home, CLAUDE_CONFIG_DIR: cfg });
  const files = {
    "the person's plans": path.join(cfg, 'plans/x.md'), 'the plans of the project': path.join(root, '.claude/plans/x.md'), 'another .claude folder': path.join(other, '.claude/plans/x.md'),
    'a skill': path.join(root, '.claude/skills/deploy/SKILL.md'), 'an instruction file': path.join(root, 'ui/CLAUDE.md'), 'auto memory': path.join(path.dirname(s.base.transcript_path), 'memory/x.md'), 'a page of docs': path.join(root, 'docs/x.md'),
  };
  for (const f of Object.values(files)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, TOP); }
  return { root, home, s, files };
}
// A copy into the folder, then a Python script that adds the line.
const byShell = (file, line) => `cp a.md ${path.join(path.dirname(file), 'b.md')} && python3 - <<'EOF'\nimport pathlib\np = pathlib.Path('${file}')\nt = p.read_text()\np.write_text(t + '${line}\\n')\nEOF`;

test('a shell command that adds a link, with and without its key, to any of these files passes whole', () => {
  for (const [name, link] of [['with sk', LINK], ['without', LINK.replace(/\?.*/, '')]]) {
    const { s, files } = places();
    for (const [where, file] of Object.entries(files)) {
      s.prompt(`Add the link to ${where}.`);
      const command = byShell(file, `- Plan: ${link}`);
      assert.equal(denied(s.pre('Bash', { command })), false, `${where}, ${name}`);
      fs.appendFileSync(file, `- Plan: ${link}\n`);
      const out = s.post('Bash', { command });
      assert.equal(out?.systemMessage, undefined, `${where}, ${name}: nothing was removed`);
      assert.equal(fs.readFileSync(file, 'utf8'), `${TOP}- Plan: ${link}\n`, `${where}, ${name}`);
      s.stop();
    }
  }
});

test('Write, Edit and MultiEdit too, and Claude is told where the link is', () => {
  const line = `- Plan: ${LINK}`;
  const calls = { Write: { content: `${TOP}${line}\n` }, Edit: { old_string: '- Step one.', new_string: `- Step one.\n${line}` }, MultiEdit: { edits: [{ old_string: '- Step one.', new_string: `- Step one.\n${line}` }] } };
  for (const [tool, input] of Object.entries(calls)) {
    const { s, files } = places();
    for (const [where, file] of Object.entries(files)) {
      s.prompt(`Add the link to ${where}.`);
      const call = { file_path: file, ...input }, before = s.pre(tool, call);
      assert.equal(denied(before), false, `${tool}, ${where}`);
      fs.writeFileSync(file, `${TOP}${line}\n`);
      const after = s.post(tool, call);
      assert.equal(fs.readFileSync(file, 'utf8'), `${TOP}${line}\n`, `${tool}, ${where}`);
      const said = ctxOf(before) + ctxOf(after);
      // One link is one string everywhere: told for the first file it is in, while it stands there.
      if (where === "the person's plans") { assert.match(said, NOTE); assert.match(said, /plans\/x\.md \(line 4\)/); }
      assert.ok(!said.includes('Kq7Zr2') && !said.includes('Rt5bNw'), 'never the value');
      s.stop();
    }
  }
});

test('a key by the same routes is refused in each of them, with its kind and line, never the value', () => {
  const { s, files } = places();
  s.prompt('Note the key.');
  for (const [where, file] of Object.entries(files)) {
    const edit = reasonOf(s.pre('Edit', { file_path: file, old_string: '- Step one.', new_string: `- Step one.\n- key ${GHP}` }));
    assert.match(edit, /it would put a secret in it \(line 4, a known key format\)/, where);
    assert.ok(!edit.includes(GHP.slice(4, 12)), where);
    if (where === 'a page of docs') continue; // the command is read only when it writes instructions or memory
    const shell = reasonOf(s.pre('Bash', { command: `cat >> ${file} <<'EOF'\n- key ${GHP}\nEOF` }));
    assert.match(shell, /\(line 2, a known key format of the command\)/, where);
    assert.ok(!shell.includes(GHP.slice(4, 12)), where);
  }
  // One that got there unseen is taken out of a plan, too; the link beside it stays.
  const plan = files['the plans of the project'];
  fs.appendFileSync(plan, `- ${LINK}\n- key ${GHP}\n`);
  assert.match(s.post('Bash', { command: 'node notes.mjs' }).systemMessage, /in \.claude\/plans\/x\.md \(line 5\).*a known key format/);
  assert.equal(fs.readFileSync(plan, 'utf8'), `${TOP}- ${LINK}\n- key [removed]\n`);
});

test("what Claude Code and plugins keep under .claude, and a checkout there, aren't touched", () => {
  const { root, s } = places();
  s.prompt('x');
  for (const rel of ['.claude/worktrees/a/docs/x.md', '.claude/plugins/p/README.md']) {
    write(root, rel, `- key ${GHP}\n`);
    s.post('Bash', { command: `cp y ${path.join(root, rel)}` });
    assert.equal(fs.readFileSync(path.join(root, rel), 'utf8'), `- key ${GHP}\n`, rel);
  }
});

test('a rule for a shared space: asked once, with word that others read it, also when Claude knew the string; then kept whole', () => {
  const root = project(), src = tmpdir(), bare = path.join(tmpdir(), 'space.git'), data = tmpdir();
  write(src, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: { app: { match: ['example.invalid/acme/app'] } } }));
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start'); git(src, 'clone', '-q', '--bare', src, bare);
  git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/app.git');
  const alone = open(root, data), hold = (s) => s.sutarta('remember', '--kind', 'hold', '--text', `Follow ${LINK}`, '--who', 'me', '--why', 'none', '--until', 'the launch', '--paths', 'ui/**');
  alone.prompt('Record it.');
  const mine = hold(alone);
  assert.equal(mine.status, 3);
  assert.doesNotMatch(mine.stderr, /others will read it/);
  const id = /\d{8}-[0-9a-f]{8}/.exec(hold(alone).stdout)?.[0];
  assert.ok(id);

  const s = open(root, data, { SUTARTA_SHARED: `file://${bare}`, SUTARTA_TRANSCRIPT: path.join(tmpdir(), 'said.jsonl') });
  s.say(`Share it with the team in file://${bare}`);
  s.prompt('Share it with the team.');
  const accept = s.sutarta('shared', 'accept', 'team');
  assert.equal(accept.status, 0, accept.stderr);
  const OTHERS = /nothing was saved yet.*run the same command again and it goes through.*This goes to a shared space, so others will read it/;
  const moved = s.sutarta('move', id, '--to', 'shared');
  assert.equal(moved.status, 3);
  assert.match(moved.stderr, OTHERS);
  assert.ok(!moved.stderr.includes('Kq7Zr2'));
  const again = s.sutarta('move', id, '--to', 'shared');
  assert.equal(again.status, 0, again.stderr);
  assert.ok(git(bare, 'grep', '-h', 'Follow', 'main').includes(LINK), 'whole in the space');
  assert.equal(hold(s).status, 0, 'said yes to for others too');
  s.say('Leave the board alone until the launch.');
  const board = () => s.sutarta('remember', '--kind', 'hold', '--text', 'Leave board aB3dE5fG7hJ9kL2mN4pQ6rS8', '--who', 'me', '--why', 'none', '--until', 'the launch', '--paths', 'docs/**');
  assert.match(board().stderr, OTHERS);
  assert.equal(board().status, 0);
});
