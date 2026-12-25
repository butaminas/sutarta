// A rule written into an instruction file by a script in the shell (python3, node -e), not with the edit tool: the file
// says it is recorded, so it isn't brought up again. A rule that only arrives with a pull records nothing.
import assert from 'node:assert/strict';
import { contract, get, git, ok, put, quiet, shell } from './drivers.mjs';

const SAID = 'You missed the revision. From now on, every change in server/ that changes an answer must bump REVISION in server/revision.js.';
const BEFORE = /said before, maybe meant to last/;
const lineIn = (r) => /^- .*REVISION.*$/m.exec(ok(r).stdout)[0].trim();
const py = (file, line) => `python3 - <<'PY'\nfrom pathlib import Path\np = Path('${file}')\np.write_text((p.read_text() if p.exists() else '') + '\\n${line.replaceAll("'", "\\'")}\\n')\nPY`;
const later = (host, s) => { s.ends(); return host.session(s.root, { data: s.data }).says('Thanks. What does the greeting do?').context; };

contract('a rule a script wrote into an instruction file is recorded: it is not brought up again', (host) => {
  for (const file of [host.mainFile, `server/${host.mainFile}`]) {
    const root = host.project(), s = host.session(root);
    s.says(SAID);
    const line = lineIn(s.sutarta('place', '--kind', 'convention', '--text', "Bump REVISION in server/revision.js with every change in server/ that changes an answer; the app's cache goes by it", '--who', 'me', '--why', 'the app caches by it', '--where', file === host.mainFile ? 'all' : 'server'));
    const c = shell(py(file, line));
    quiet(s.tries(c), file);
    put(root, file, `${file === host.mainFile ? get(root, file) : ''}\n${line}\n`);
    s.did(c);
    assert.doesNotMatch(later(host, s), BEFORE, file);
  }
});

contract('…and one the script did not write is not: the remark is still open', (host) => {
  const root = host.project(), s = host.session(root);
  s.says(SAID);
  // Another person's rule comes in with a pull, and the script writes a line that is no rule.
  put(root, host.mainFile, `${get(root, host.mainFile)}\n- Keep the footer as it is — Ana, 2026-12-01: legal text\n`);
  s.did(shell('git pull'));
  const c = shell(py(host.mainFile, '- Run the tests with npm test.'));
  put(root, host.mainFile, `${get(root, host.mainFile)}\n- Run the tests with npm test.\n`);
  s.did(c);
  assert.match(later(host, s), BEFORE);
  assert.ok(git(root, 'status', '--porcelain'));
});

contract('…nor one that came in while the command only quotes it: the remark is still open', (host) => {
  const rule = '- Keep the footer as it is — Ana, 2026-12-01: legal text';
  for (const c of [`git pull && grep -nF '${rule}' ${host.mainFile}`, `git commit -m '${rule}'`, `git checkout origin/main -- ${host.mainFile} && grep -nF '${rule}' ${host.mainFile}`, `git pull; echo '${rule}'`, `git pull && echo '${rule}' >> notes.txt`, `F=notes.txt; git pull; echo '${rule}' >> $F; cat ${host.mainFile}`, `git pull; { echo '${rule}'; } >> notes.txt`, `git merge x -F - <<'EOF'\n${rule}\nEOF`]) {
    const root = host.project(), s = host.session(root);
    s.says(SAID);
    s.tries(shell(c));
    put(root, host.mainFile, `${get(root, host.mainFile)}\n${rule}\n`);
    s.did(shell(c));
    assert.match(later(host, s), BEFORE, c);
  }
});

contract('…and every plain way of writing it there records it', (host) => {
  const rule = '- Bump REVISION in server/revision.js with every change — Dev One, 2026-12-25: the app caches by it', f = host.mainFile;
  for (const c of [`echo '${rule}' >> ${f}`, `printf '%s\\n' '${rule}' | tee -a ${f}`, `git pull; cat >> ${f} <<'EOF'\n${rule}\nEOF\ngit diff`, `LINE='${rule}'\necho "$LINE" >> ${f}`, `node -e "require('fs').appendFileSync('${f}', '${rule}')"`, `cd server && echo '${rule}' >> ../${f}`,
    `F=${f}; echo '${rule}' >> $F`, `F='${f}'\necho '${rule}' >> "${'$'}{F}"`, `{ echo '${rule}'; } >> ${f}`, `{\necho\necho '${rule}'\necho\n} >> ${f}`]) {
    const root = host.project(), s = host.session(root);
    s.says(SAID);
    s.tries(shell(c));
    put(root, f, `${get(root, f)}\n${rule}\n`);
    s.did(shell(c));
    assert.doesNotMatch(later(host, s), BEFORE, c);
  }
});
