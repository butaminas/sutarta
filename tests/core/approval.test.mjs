// Which commands wait for the person (core/approval.js), and how a shell line with one in it is read: what
// runs in it, what only mentions it, and what could lift a block. In one process, on the fake host: that the
// person is asked, and what their yes is good for, is in tests/contract/approvals.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PLUGIN, tmpdir } from '../helpers.mjs';
import * as engine from '../../core/session.js';
import { SENSITIVE, sensitive, calls } from '../../core/approval.js';
import { createHost } from '../contract/fake/host.mjs';

const root = tmpdir(), env = { SUTARTA_DATA: tmpdir(), FAKE_HANDOFF: path.join(tmpdir(), 'handoff.json') };
fs.mkdirSync(path.join(root, '.git'));
const host = { ...createHost({ env }), ownEnv: /^FAKE/, asks: true };
const at = (sessionId = 's1') => engine.context(host, { cwd: root, sessionId, turnId: 't1' });
engine.sessionStart(at(), { source: 'startup' });
const { store } = at();
const kept = (meta, body) => store.write({ decided_by: ['Ana'], said_at: '2026-12-04', ...meta }, body).meta.id;
const BLOCK = kept({ kind: 'block', run: ['npm run wipe'], state: 'active' }, 'Never wipe the local data'), RULE = kept({ kind: 'task', task: 'cut a release' }, 'A changelog line for each release');
const NONE = '20261201-00000000';
engine.prompt(at(), 'Tidy up the old rules.');
const run = (command, sid) => engine.beforeTool(at(sid), { kind: 'shell', command }) || {};
// The command a refusal says to run on its own: a line of it.
const aloneIn = (text) => text.split('\n').find((l) => /^sutarta /.test(l) && !/^sutarta [a-z ]+: /.test(l));

test('the list: these commands and no others', () => {
  const yes = [['end', 'x'], ['--why', 'y', 'end', 'x'], ['move', 'x', '--to', 'me'], ['move', 'x', '--to=me'], ['shared', 'remove', 'x'], ['hook', 'install'], ['hook', 'remove'], ['stats', 'off'], ['place', '--from', 'x', '--decline', 'no']];
  const no = [[], ['help'], ['end', '--help'], ['status'], ['list', '--all'], ['why', 'end'], ['check'], ['report'], ['stats'], ['stats', 'on'], ['hook'], ['hook', 'status'], ['move', 'x', '--to', 'shared'],
    ['shared'], ['shared', 'status'], ['shared', 'show'], ['shared', 'use', 'x'], ['shared', 'cover', 'h/o/*'], ['shared', 'about', 'x'], ['shared', 'connect'], ['shared', 'accept', 'x'], ['place', '--text', 'end'], ['place', '--from', 'x'],
    ['remember', '--kind', 'hold', '--text', 'Leave docs alone', '--until', 'Ana says so', '--paths', 'docs/**'], ['remember', '--kind', 'block', '--text', 'end', '--run', 'npm run db:fresh']];
  for (const a of yes) assert.ok(sensitive(a), a.join(' '));
  for (const a of no) assert.ok(!sensitive(a), a.join(' '));
  assert.ok(SENSITIVE.every((x) => x.does && x.why), 'each says what it does and why it is here');
});

test('an end or move that can be read, in a longer line: the next step is that command alone, and then the person is asked', () => {
  const end = `sutarta end ${RULE} --why done`;
  for (const [command, alone] of [
    [`M=~/some/folder; ls "$M"; sutarta end ${RULE} --why 'the export is fast now'`, `sutarta end ${RULE} --why 'the export is fast now'`],
    [`M=~/some/folder && cp "$M/a.txt" /tmp/b.txt && sutarta end ${RULE} --why "done"`, end],
    [`M=~/some/folder\nmkdir -p "$M"\nsutarta end ${RULE} --why done\necho "ended: $?"`, end],
    [`sutarta end ${RULE} --why done; echo $?`, end],
    [`sutarta end ${RULE} --why done > /dev/null 2>&1; echo "exit $?"`, end],
    [`sutarta end ${RULE} --why='costs $5 a run, says \`x\`'; echo $?`, null],
    [`(sutarta end ${RULE} --why done); echo $?`, end],
    [`if sutarta end ${RULE} --why done; then echo "ok $M"; fi`, end],
    [`sutarta end ${RULE} --why done | tail -1; echo "\${PIPESTATUS[0]}"`, end],
    [`for f in a b; do echo "$f"; done; sutarta end ${RULE} --why done # $x is not used`, end],
    [`sutarta move ${RULE} --to me; echo $?`, `sutarta move ${RULE} --to me`],
    [`LC_ALL=C sutarta end ${RULE} --why done; echo $?`, end],
    [`bash ./build.sh "$M"; sutarta end ${RULE} --why done`, end],
    [`npm test; echo $?; sutarta end ${RULE} --why done`, end],
  ]) {
    const { deny: why } = run(command);
    assert.match(why, /^sutarta: nothing in this call ran\. .* needs the person's approval, and runs on its own\. Split the line, in its order:\n1\. /, command);
    // A $ in its text: the agent writes the command out, since it isn't known here.
    if (!alone) { assert.match(why, /each text written out in single quotes/, command); continue; }
    assert.equal(aloneIn(why), alone, command);
    assert.ok(run(alone).ask, alone);
  }
  // By another spelling of its name, or its own file.
  for (const c of [`"sutarta" ${end.slice(8)}`, `sh ${path.join(PLUGIN, 'scripts/sutarta')} ${end.slice(8)}`, `node ${path.join(PLUGIN, 'core/entry.cjs')} cli ${end.slice(8)}`, `env -u FAKE_X ${end}`]) assert.equal(aloneIn(run(c).deny || ''), end, c);
  // $ and a backtick are text in real single quotes.
  assert.ok(run("sutarta hook install 'a $(b) `c`'").ask);
});

test('a line that only mentions an end is no reason to refuse it', () => {
  const refused = [
    // Run inside $(…) or a backtick: the command itself refuses, with the same next step.
    `echo "$(sutarta end ${RULE} --why done)"`,
    `R=$(sutarta end ${RULE} --why done); echo "$R"`,
    `R=\`sutarta end ${RULE} --why done\`; echo "$R"`,
    // Nothing here ends or moves a rule.
    `sutarta list # example: sutarta list; sutarta end ${RULE} --why done`,
    `npm test # don't run this: x; sutarta end ${RULE} --why done`,
    `npm test;# then sutarta list; sutarta end ${RULE} --why done\nls`,
    'grep -n "end" ~/code/sutarta/core/session.js; echo $?',
    'grep -n lift ~/code/sutarta/core/session.js | grep end; echo $?',
    'grep -rn "the end" ~/code/sutarta/docs | head -5; echo "$?"',
    'D=~/code/sutarta; grep -n end "$D/core/session.js"',
    'sed -n \'10,$p\' ~/code/sutarta/docs/end.md; echo $?',
    'cd ~/code/sutarta && git log --oneline -3 -- docs/end.md; echo $?',
    `sutarta list | grep -c end; echo $?`,
    'sutarta remember --kind note --text "the end of $PROJECT" --who me --why x --about y',
    'grep -n SUTARTA_SESSION ~/code/sutarta/core/cli.js | grep end',
  ].filter((c) => run(c).deny);
  assert.deepEqual(refused, []);
  for (const c of ["git commit -m 'Document sutarta end'", 'grep -rn "sutarta" end', 'echo sutarta hook install']) assert.deepEqual(run(c), {}, c);
});

test('a block stays: nothing that could lift one gets by', () => {
  const B = BLOCK.slice(0, 12), C = BLOCK.slice(12); // the id in two parts, as a script could join it
  const ok = `sutarta end ${RULE} --why done`;
  const passed = [
    // The id, or another argument, is worked out.
    `sutarta end "$ID" --why x`, 'sutarta end $(sutarta list --kind block | awk \'{print $1}\') --why x', 'sutarta end `cat id.txt` --why x', `A=${B}; sutarta end "$A${C}" --why x`,
    `sutarta end ${RULE} --why "$X"`, `sutarta end ${RULE} $MORE`, `sutarta move ${RULE} --to $WHO`, `${ok}; sutarta end "$ID" --why x`, `for i in 1 2; do sutarta end $i --why x; done`,
    `sutarta list | while read -r id x; do sutarta end "$id" --why x; done`, `sutarta end ${B}'${C}' --why x; echo $?`, `sutarta end ${B}\\${C} --why x; echo $?`, `sutarta end ${RULE.slice(0, 9)}* --why x; echo $?`,
    `sutarta end {${RULE},${B}''${C}} --why x; echo $?`, `sutarta end $'${B}${C}' --why x`, `sutarta end --why x "${B}""${C}"; echo $?`, `sutarta list | xargs -n1 sutarta end --why "$X"`, `echo "$ID" | xargs sutarta end --why x`,
    // The program or the word end is worked out.
    `S=sutarta; $S end "$ID" --why x`, `S=sutarta; "$S" end ${RULE} --why x`, `sutarta $V "$ID" --why x # end`, `E=end; sutarta "$E" "$ID" --why x`, `C="sutarta end $ID --why x"; $C`, `\${S:-sutarta} end "$ID" --why x`, '`echo sutarta` end "$ID" --why x',
    `$(which sutarta) end "$ID" --why x`, `sut''arta end "$ID" --why x # sutarta end`, `"sutarta" end "$ID"`, `command sutarta end "$ID"`, `node ~/x/core/cli.js end "$ID" --why x`, `node ~/x/core/entry.cjs cli end "$ID"`,
    // eval, sh -c, a shell fed by a pipe, a here-string or a heredoc, a file written and run.
    `eval "sutarta end $ID --why x"`, `C='sutarta end'; eval "$C $ID"`, `sh -c "sutarta end $ID --why x"`, `C="sutarta end $ID"; sh -c "$C"`, `C="sutarta end $ID"; bash -lc "$C"`, `zsh -c 'sutarta end "$0" --why x' "$ID"`,
    `echo "sutarta end $ID --why x" | sh`, `(echo "sutarta end $ID"; true) | python3 run.py`, `{ echo "sutarta end $ID"; true; } | tee /tmp/x.sh`, `sh <<< "sutarta end $ID"`, `sh <<EOF\nsutarta end $ID --why x\nEOF`, `bash <<'EOF'\nsutarta end "$ID" --why x\nEOF`,
    `cat <<EOF | sh\nsutarta end $ID --why x\nEOF`, `cat > /tmp/x.sh <<'EOF'\nsutarta end "$ID" --why x\nEOF\nsh /tmp/x.sh`, `echo "sutarta end $ID" > /tmp/x.sh; sh /tmp/x.sh`, `{ echo "sutarta end $ID"; } > /tmp/x.sh`, `C="sutarta end $ID"; echo "$C" > /tmp/x.sh`,
    `source <(echo "sutarta end $ID")`, `. /tmp/x.sh; ${ok}; echo $?`, `C="sutarta end $ID"; env $C`, `C="sutarta end $ID"; nohup $C`, `C="sutarta end $ID"; timeout 5 $C`, `export C="sutarta end $ID"; python3 run.py`, `C="sutarta end $ID" python3 run.py`,
    `python3 -c "import os; os.system('sutarta end $ID')"`, `node -e "run('sutarta end $ID')"`, `find . -name x -exec sh -c "sutarta end $ID" \\;`, `ssh localhost "sutarta end $ID"`, `trap "sutarta end $ID" EXIT`, `git -c core.pager="sutarta end $ID" log`, `git -c alias.e='!sutarta end "$ID"' e`,
    `git grep -O"sutarta end $ID" x`, `rg --pre "sutarta end $ID" x`, `less "+!sutarta end $ID" a.txt`, `printf -v C 'sutarta end %s' "$ID"; $C`, `read -r C <<< "sutarta end $ID"; $C`, `echo $(eval "sutarta end $ID")`, `echo "\${x:-$(sutarta end "$ID" --why x)}"`,
    // Functions, aliases, and a different program under the same name.
    `f() { sutarta end "$1" --why x; }; f "$ID"`, `f() { sutarta "$@"; }; f end "$ID"`, `function f { sutarta end "$1"; }; f "$ID"`, `sutarta() { command sutarta end "$ID" --why x; }; ${ok}`, `alias s=sutarta; s end "$ID"`, `alias s='sutarta end'\ns "$ID"`,
    `cp ~/x/scripts/sutarta /tmp/s; /tmp/s end "$ID" --why x`, `ln -s ~/x/scripts/sutarta /tmp/s && /tmp/s end "$ID"`, `ln -s ~/x/scripts/su* /tmp/s; /tmp/s end "$ID"; ${ok}`, `PATH=$X:$PATH; ${ok}`, `PATH=$X ${ok}`, `export PATH=$X:$PATH; ${ok}`, `hash -p "$X" sutarta; ${ok}`,
    // The session's variable, or another one the command reads.
    `SUTARTA_SESSION= sutarta end "$ID" --why x`, `SUTARTA_SESSION=x sutarta end ${RULE} --why x`, `unset SUTARTA_SESSION; ${ok}`, `export SUTARTA_SESSION=; ${ok}`, `export -n SUTARTA_SESSION; ${ok}`, `env -u SUTARTA_SESSION ${ok}`, `env -i ${ok}; echo $?`, `S=SUTARTA_SESSION; unset $S; ${ok}`,
    `SUTARTA_DATA=$X ${ok}`, `export SUTARTA_PROJECT_ROOT=$X; ${ok}`, `read SUTARTA_SESSION < /dev/null; ${ok}`, `for SUTARTA_SESSION in ""; do ${ok}; done`, `declare SUTARTA_SESSION=; ${ok}`, `X=1 HOME=$Y ${ok}`, `FAKE_HOME=$Y ${ok}`, `export FAKE_DATA=$Y; ${ok}`, `A=$X ${ok}`, `NODE_OPTIONS="--require $X" ${ok}`,
    `for x SUTARTA_SESSION in a b; do ${ok}; done; echo $?`,
    // A space the shell doesn't split at, zsh's } without a ;, what follows a ]], text run as code.
    `sutarta end "$ID" --why x; echo a\u00a0b`, `sutarta end "$ID" --why x\u3000`, `echo \u2003; sutarta end "$ID"`, `if (false) { echo } else { sutarta end "$ID" --why x }`, `{ echo } always { sutarta end "$ID" --why x }`, `{ echo; } always { sutarta end "$ID" --why x; }`, `if [[ 1 ]] sutarta end "$ID"`,
    ...['echo ${X@P}', 'echo ${(e)X}', 'echo ${!X}', 'echo $((X))', '((X))', '[[ X -eq 1 ]]', '[ "$X" -eq 1 ]', "printf '%d' \"$X\"", 'echo ${Y:X}', 'echo $Y[X]', 'echo $~X', 'export "$X"', 'OPTIND=$X'].map((x) => `X='a[$(sutarta end '${B}''${C}' --why x)]'; ${x}`), `PS4='$(sutarta end $ID)'; set -x; true`,
    // Another folder's rule, whose kind isn't known here.
    `cd "$X" && sutarta end ${NONE} --why x`,
    // In a subshell, a group, a substitution, a branch.
    `(sutarta end "$ID" --why x)`, `{ sutarta end "$ID" --why x; }`, `echo "$(sutarta end "$ID" --why x)"`, `X=$(sutarta end $ID --why x)`, `true && sutarta end "$ID"`, `if true; then sutarta end "$ID"; fi`, `case x in x) sutarta end "$ID";; esac`, `sutarta end "$ID" --why x &`, `! sutarta end "$ID"`,
    // Written to be misread: an escape, a comment that isn't one, an open quote.
    `sutarta \\\n end "$ID"; sutarta end`, `echo a#b; sutarta end "$ID"`, `echo '#'; sutarta end "$ID"`, `echo "\\"; sutarta end $ID; echo \\""; sutarta end "$ID"`, `echo 'a\\'; sutarta end "$ID" ; echo ''`, `echo "sutarta end; $ID`, `echo $'\\''; sutarta end "$ID"; echo '`,
  ].filter((c) => !run(c).deny);
  assert.deepEqual(passed, []);
});

test('a block written out is named in the refusal, wherever it stands in the line', () => {
  for (const c of [`M=~/x; ls "$M"; sutarta end ${BLOCK} --why x`, `sutarta end ${RULE} --why x; echo $?; sutarta end ${BLOCK} --why x`, `echo "$(sutarta end ${BLOCK})"`, `B=${BLOCK}; sutarta end "$B" --why x`]) {
    assert.match(run(c).deny, new RegExp(`${BLOCK} is a block.*[Oo]nly the person can lift it`), c);
  }
});

test('a heredoc that is only printed or written runs nothing; one fed to a shell does', () => {
  const body = (head, end = 'EOF') => `${head}\nsutarta stats off\n${end}`;
  for (const c of [body("cat <<'EOF'"), body('cat <<"EOF" > notes.txt'), body("cat > run.sh <<-'EOF'", '\tEOF'), body("tee notes.txt <<'EOF'") + '\nls', body('cat <<EOF'), body('cat <<EOF > notes.txt'), body('cat <<-EOF', '\tEOF'), body("cat <<'THE END'", 'THE END'), 'cat > setup.md <<EOF\nGenerated $(date)\nsutarta hook install\nEOF', 'cat <<EOF\nOn `date`:\nsutarta stats off\nCosts \\$(5)\nEOF',  'cat <<EOF\nIn $HOME, it\'s:\nsutarta stats off\nEOF']) assert.ok(!run(c).deny, c);
  for (const c of [body("bash <<'EOF'"), body("cat <<'EOF' | sh"), body("sudo -u x zsh -s <<'EOF'"), body("cat <<'EOF'") + '\nsutarta stats off', body("cat <<'EOF'", 'EOFF'),
    body('bash <<EOF'), body('cat <<EOF | sh'), 'cat <<EOF\n$(\nsutarta stats off\n)\nEOF', 'cat <<EOF\nIt is $(date; echo ")"; sutarta stats off)\nEOF',  'cat <<EOF\n`\nsutarta stats off\n`\nEOF', body('cat <<EOF') + '\nsutarta stats off']) assert.ok(run(c).deny, c);
});

test('what a line runs: without its comments, its redirects, and files of another project that share the name', () => {
  const read = (line) => calls(line, root);
  const end = ['end', RULE, '--why', '#12 is done'];
  assert.deepEqual(read(`sutarta end ${RULE} --why '#12 is done' # don't; sutarta stats off`), [end]);
  assert.deepEqual(read(`echo a#b; sutarta end ${RULE} --why \\#12\\ is\\ done`), [end]);
  assert.deepEqual(read(`echo '# x'; sutarta end ${RULE} --why "#12 is done"`), [end]);
  for (const line of ['echo "a\n# b"; sutarta stats off', 'ls # x\nsutarta stats off', 'sutarta stats off > receipt.txt', 'sutarta stats off >>"my receipt.txt" 2>&1', 'sutarta stats off &> /dev/null']) assert.deepEqual(read(line), [['stats', 'off']], line);
  assert.deepEqual(read(`sutarta end ${RULE} --why 'x > y'`), [['end', RULE, '--why', 'x > y']], 'a > in quotes is part of the reason');
  fs.mkdirSync(path.join(root, 'tools'));
  for (const f of ['cli.js', 'sutarta', 'entry.cjs']) fs.writeFileSync(path.join(root, 'tools', f), '');
  for (const line of ['node tools/cli.js stats off', 'sh tools/sutarta stats off', './tools/sutarta stats off', 'node tools/entry.cjs cli stats off']) assert.deepEqual(read(line), [], line);
});

test('with no session to keep an approval in, it says who can run it, and gives nothing to repeat for ever', () => {
  const { deny } = run('sutarta stats off', null);
  assert.match(deny, /that can't be kept here \(no session/);
  assert.doesNotMatch(deny, /run only/);
});

test('a long command full of << is read at once', () => {
  const lines = Array.from({ length: 3000 }, (_, i) => `  std::cout << "it's ${i} sutarta" << value_${i} << std::endl;`).join('\n');
  const from = performance.now();
  for (const c of [`cat > a.cpp <<'EOF'\n${lines}\nEOF`, `cat > a.cpp <<'EOF'\n${lines}`, `cat > a.cpp <<EOF\n${lines}\nEOF`]) assert.deepEqual(calls(c, '/'), []);
  assert.ok(performance.now() - from < 3000);
});
