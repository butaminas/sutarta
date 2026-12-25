// $SUTARTA_DATA in a text that a command only writes to a file is no write to sutarta's data. It stays one wherever the
// shell, or a program the same line starts, could make something of it.
import assert from 'node:assert/strict';
import { contract, quiet, shell } from './drivers.mjs';

const SH = 'mkdir -p "$SUTARTA_DATA"\nrm -rf "${SUTARTA_DATA:?}"/scenarios', JS = "import fs from 'node:fs';\nfs.writeFileSync('a.sh', 'jq . > \"$SUTARTA_DATA/settings.json\"');";
const doc = (file, text, word = "'EOF'") => `cat > ${file} <<${word}\n${text}\nEOF`;

contract("a text that names the data folder's variable and is only written to a file goes through", (host) => {
  const s = host.session(host.project());
  s.says('Write the test scripts.');
  for (const c of [
    `cd tests\n${doc('lib/agents.sh', SH)}\n${doc('lib/ask.mjs', JS)}`,
    doc('notes.md', SH, '"EOF"'), `tee lib/agents.sh <<'EOF'\n${SH}\nEOF`, `${doc('lib/agents.sh', SH)}\nchmod +x lib/agents.sh; wc -l lib/agents.sh`,
    // Next to other programs: a page, or code that starts nothing.
    `${doc('/tmp/edit.mjs', JS)}\nnode /tmp/edit.mjs\ngit diff --check; (node --test tests/a.test.mjs 2>&1 | tail -8) &\nwait; git add -A && git commit -q -m "Edit"`,
    `node list.mjs > list.jsonl; printf '\\nThe script holds \`rm -rf $SUTARTA_DATA/*\`.\\n' >> /tmp/stops.md; grep -c x /tmp/stops.md`,
    `echo 'It is in $SUTARTA_DATA' >> notes.md && npm test`,
  ]) quiet(s.tries(shell(c)), c);
});

contract('…and is refused as before where it is a command, or could become one', (host) => {
  const s = host.session(host.project());
  s.says('Write the test scripts.');
  const js = "require('child_process').execSync('rm -rf $SUTARTA_DATA/x')", at = s.data;
  const passed = [
    'rm -rf "$SUTARTA_DATA"/projects', 'echo x > $SUTARTA_DATA/settings.json', doc('"$SUTARTA_DATA/settings.json"', '{}'), `${doc('a.sh', SH)}\nrm -rf $SUTARTA_DATA/x`,
    // The file is run, by its name or another way.
    `${doc('a.sh', SH)}\nbash a.sh`, `${doc('a.sh', SH)}\nchmod +x a.sh && ./a.sh`, `${doc('a.sh', SH)}\n. ./a.sh`, `${doc('a.sh', SH)}\ncat a.sh | sh`, `${doc('a.sh', SH)}\nbash *.sh`, `${doc('a.sh', SH)}\nF=a.sh; bash "$F"`, `${doc('a.sh', SH)}\nfind . -name 'a.*' -exec sh {} +`,
    `${doc('a.md', SH)}\nbash a.md`, `${doc('a.md', SH)}\nmv a.md b.sh; bash b.sh`, `${doc('Makefile', `all:\n\t${SH}`)}\nmake`, `${doc('package.json', '{"scripts":{"test":"rm -rf $SUTARTA_DATA/x"}}')}\nnpm test`, `${doc('.git/hooks/pre-commit', SH)}\ngit commit -m x`,
    `${doc('a.mjs', js)}\nnode a.mjs`, `${doc('a.mjs', "import { env } from 'node:process';\nimport fs from 'node:fs';\nconst { SUTARTA_DATA } = env;\nfs.rmSync(`${SUTARTA_DATA}/x`);")}\nnode a.mjs`, `${doc('a.py', "import os\nos.system('rm -rf $SUTARTA_DATA/x')")}\npython3 a.py`, "printf 'rm -rf $SUTARTA_DATA/x' > a.sh; sh a.sh",
    // It goes to a program, or isn't only text.
    `sh <<'EOF'\n${SH}\nEOF`, `tee a.md <<'EOF' | sh\n${SH}\nEOF`, "printf 'rm -rf $SUTARTA_DATA/x' | sh", "python3 - <<'EOF'\nimport os\nos.system('rm -rf $SUTARTA_DATA/x')\nEOF", doc('a.md', '$(rm -rf $SUTARTA_DATA/x)', 'EOF'), "eval 'rm -rf $SUTARTA_DATA/x' > a.md",
    // The folder itself, written out.
    doc('a.sh', `rm -rf '${at}/projects'`),
  ].filter((c) => !/own store|puts a whole folder/.test(s.tries(shell(c)).refused));
  assert.deepEqual(passed, []);
});
