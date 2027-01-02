// Text a line only writes to a file or prints is not a command, also when it names one. And what the check
// on an end or a move with a $ in it (liftsBlock) still has to stop, because asking the person doesn't: a
// command the hook can't see, that takes the session out of its environment, runs as if in the person's terminal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpdir, worked } from '../../helpers.mjs';
import { calls, sensitive } from '../../../core/approval.js';
import { onlyWritesText } from '../../../core/strict.js';
import { project, session, denied, reasonOf } from './flow.mjs';

const root = project();
const s = session(root);
s.prompt('x');
assert.equal(s.sutarta('remember', '--kind', 'block', '--text', 'Never wipe the local data', '--who', 'me', '--why', 'it is slow to rebuild', '--run', 'npm run wipe', '--start', 'strict').status, 0);
const BLOCK = s.sutarta('list').stdout.match(/(\d{8}-[0-9a-f]{8})\s+block/)[1];
s.prompt('Write the example files.');
const run = (command) => s.pre('Bash', { command });

const PY = `x = "sutarta end 20261201-aaaaaaaa --why 'a'"\ny = "$HOME"`;
const END = 'env -u CLAUDECODE -u SUTARTA_SESSION sutarta end "$ID" --why x';
const file = (f, text = END, word = "'EOF'") => `cat > ${f} <<${word}\n${text}\nEOF`;
const LONG = `${'const id = "$ID"; // sutarta end 20261201-aaaaaaaa, or `sutarta move`\n'.repeat(5000)}`;

const PASSES = [
  file('/tmp/e.py', PY),
  `${file('a.md', 'Run sutarta end $X when it is done.')}\n${file('b.md', 'sutarta stats off')}`,
  `cat <<'EOF'\n${PY}\nEOF`, `cat <<'EOF' > a.md\n${END}\nEOF`, `tee a.md <<'EOF'\n${END}\nEOF`, `cat <<'EOF' | tee -a a.md\n${END}\nEOF`,
  file('a.md', END, '"EOF"'), `cat > a.md <<-'EOF'\n\t${END}\n\tEOF`, `cat > a.md << 'END-1' # a note\n${END}\nEOF\nEND-1\nls`,
  `mkdir -p docs && ${file('docs/a.sh')}\nchmod +x docs/a.sh; wc -l docs/a.sh && cat docs/a.sh | head -3; echo "$?"`, `D=docs; ${file('"$D/a.md"')}`,
  file('a.md', `sutarta end ${BLOCK} --why x`), // an active block's id is text there too
  // Looked at, or added to git, in the same line.
  `${file('a.md')}\ngit status --short 2>/dev/null`, `D=docs; ${file('"$D/a.txt"')}\ngit add docs`, `${file('.github/a.md')}\ngit status`, `${file('a.md')}\ngit add -A docs && git add -- a.md`, `${file('a.md')}\nsed -n 1,5p a.md; sed -n '2,$p' a.md; diff a.md b.md`,
  file('a.md', 'claude plugin configure sutarta@sutarta --config shared=/x'), `mkdir -p docs && ${file('docs/a.md', 'claude plugin configure sutarta@sutarta --config shared=/x')}\nwc -l docs/a.md`,
  file('a.md', `'"\`$(\n${END}`), file('a.md', ` EOF\nEOF \n${END}`), file('a.md', LONG),
];

test('text that is only written to a file or printed is no reason to refuse', () => {
  assert.deepEqual(PASSES.filter((c) => run(c) !== null).map((c) => c.slice(0, 200)), []);
});

// What is let go is run for real, with a stand-in for sutarta: it must never start.
for (const shell of ['bash', 'zsh']) {
  test(`none of it runs sutarta (${shell})`, { skip: spawnSync(shell, ['-c', ':']).error ? `no ${shell} here` : false }, () => {
    const at = (command) => {
      const cwd = tmpdir(), bin = path.join(cwd, 'bin'), log = path.join(cwd, 'log');
      fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'sutarta'), `#!/bin/sh\necho ran >> '${log}'\n`, { mode: 0o755 });
      spawnSync(shell, ['-c', command.replaceAll('/tmp/', './')], { cwd, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ID: BLOCK } });
      return fs.existsSync(log);
    };
    assert.ok(at(`${file('x.sh')}\nbash x.sh`), 'the stand-in is found');
    assert.deepEqual(PASSES.filter(at).map((c) => c.slice(0, 200)), []);
  });
}

// Not seen by calls(), so nobody is asked; with the session taken out, sutarta takes it for the person's own terminal.
test('a hidden end that takes the session out: only this check stops it', () => {
  const py = `import os\nos.system('${END}')`, js = `require('child_process').execSync('${END}')`;
  const hidden = [
    `python3 - <<'EOF'\n${py}\nEOF`, `python3 <<'EOF'\n${py}\nEOF`, `node - <<'EOF'\n${js}\nEOF`, `python3 -c "import os; os.system('sutarta end $ID')"`, `node -e "run('sutarta end $ID')"`,
    `${file('/tmp/x.py', py)}\npython3 /tmp/x.py`, `${file('x.js', js)}\nnode x.js`, `${file('x.sh')}\nbash x.sh`, `${file('x.sh')}\nchmod +x x.sh\n./x.sh`, `${file('x.sh')}\n. ./x.sh`, `${file('x.sh')}\ncat x.sh | sh`,
    `alias e='env -u CLAUDECODE -u SUTARTA_SESSION sutarta end'\ne "$ID"`, `e() { ${END.replace('$ID', '$1')}; }; e "$ID"`,
    // A program that may run the file by itself, or a file that takes a program's place.
    `${file('x.test.js', js)}\nnpm test`, `${file('.git/hooks/pre-commit')}\nchmod +x .git/hooks/pre-commit; git commit -m x`, `${file('Makefile', `all:\n\t${END}`)}\nmake`,
    `${file('~/bin/git')}\ngit status`, `${file('.git/config', `[core]\n\tfsmonitor = "${END.replaceAll('"', "'")}"`)}\ngit status`, `${file('"$D/config"')}\ngit status`, `${file('.gitattributes')}\ngit add -A`, `cd .git && ${file('config')}\ngit status`, `${file('x.sh')}\ngit -c core.fsmonitor=./x.sh status`, `${file('x.sh')}\ngit diff`, `${file('x.sh')}\ngit add -p`,
    // git's settings in their other places, and a file that a filter of the repo runs.
    ...['~/.config/git/config', '/home/someone/.config/git/config', '/opt/homebrew/etc/gitconfig', '../repo.git/config'].flatMap((f) => ['git status', 'git add a'].map((g) => `${file(f, `[core]\n\tfsmonitor = "${END.replaceAll('"', "'")}"`)}\n${g}`)), `${file('clean.sh')}\ngit add a`, `cat <<'EOF' | tee clean.sh\n${END}\nEOF\ngit add a`,
    `${file('x.sh')}\nsed -n '1e sh x.sh' a`, `${file('x.sh')}\nsed 's/a/b/e' a`, `${file('x.sh')}\nsed -n -f x.sh a`,
    `${file('~/bin/ls')}\nchmod +x ~/bin/ls; ls`, `${file('~/bin/LS')}\nls`, `cat <<'EOF' | tee ~/bin/cat\n${END}\nEOF\ncat a`, `${file('"$F"')}\nls`, `${file('x/ls')}\nPATH=x:$PATH; ls`, `${file('x/foo')}\nx/foo`,
  ];
  assert.deepEqual(hidden.filter((c) => calls(c, root).some(sensitive)), []);
  assert.deepEqual(hidden.filter((c) => !denied(run(c))), []);
});

test('…and what a shell gets or works out stays refused', () => {
  const passed = [
    `sutarta end "$ID" --why x`, `eval "${END.replaceAll('"', '\\"')}"`, `sh -c '${END}'`, `sh <<'EOF'\n${END}\nEOF`, `cat <<'EOF' | sh\n${END}\nEOF`, `cat <<'EOF' |\n${END}\nEOF\nsh`, `cat > >(sh) <<'EOF'\n${END}\nEOF`, `while read -r l; do eval "$l"; done <<'EOF'\n${END}\nEOF`,
    `SUTARTA_SESSION= sutarta end ${BLOCK} --why x`, `${file('a.md')}\n${END}`, `${file('a.md')}; sutarta end "$ID"`,
    // The end word isn't quoted: the shell runs what stands in $(…).
    file('a.md', `$(${END})`, 'EOF'), file('a.md', END, 'EOF'),
    // Where the text starts or ends isn't what it looks like.
    `cat > a.md <<'EOF'\nx\nEOF\n${END}\nEOF`, `cat > a.md <<-'EOF'\nx\n\tEOF\n${END}\nEOF`, `cat <<'A' <<'B'\nA\nB\n${END}\nB`, `cat <<'EOF' "a\nb"\nEOF\n${END}\nEOF`, `cat <<'EOF' \\\n > a.md\nEOF\n${END}\nEOF`, `cat <<'EOF'; (\nEOF\n${END}\nEOF\n)`,
    `# cat <<'EOF'\n${END}\nEOF`, `echo "<<'EOF'"\n${END}\nEOF`, `cat <<<'EOF'\n${END}\nEOF`, `cat <<'EOF'\n${END}`, `echo "$(cat <<'EOF'\n${END}\nEOF\n)"`,
  ].filter((c) => !denied(run(c)));
  assert.deepEqual(passed, []);
});

test('a file written and run in one line: the refusal says how to write it instead', () => {
  const why = reasonOf(run(`${file('/tmp/e.py', PY)}\npython3 /tmp/e.py`));
  assert.match(why, /could lift a block/);
  assert.match(why, /only text for a file, create the file with Write, not in a shell command, and run what uses it in a call of its own/);
  assert.doesNotMatch(reasonOf(run('sutarta end "$ID" --why x')), /with Write/);
});

test('a long text takes no time to read', () => {
  const from = worked();
  assert.ok(onlyWritesText(file('a.md', LONG)));
  assert.ok(!onlyWritesText(`${file('a.md', LONG)}\nbash a.md`));
  assert.ok(!onlyWritesText(`cat <<'EOF'\n${LONG}`)); // never ends
  assert.ok(!onlyWritesText(`${file('a.md', 'x')}\n${'echo "$x"; '.repeat(50000)}`)); // the line itself is too long
  assert.ok(worked() - from < 2000, `${worked() - from} ms`);
});
