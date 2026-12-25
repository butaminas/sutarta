// A command that is one plain search may name what sutarta guards; nothing else may.
import assert from 'node:assert/strict';
import { contract, ok, shell, idIn } from './drivers.mjs';

const SETS = 'SUTARTA_SHARED=', IT = 'SUTARTA_TRANSCRIPT=';
contract('a command that is one plain search may name them', (host) => {
  const s = host.session(host.project());
  s.says('go on');
  for (const c of [`grep -rn '${SETS}' tests`, `rg "${IT}" core`, `git grep -n ${SETS} -- tests`, `git grep -nwe '${SETS}'`, `grep -c '${SETS}"\\$' tests/scenarios/*.sh`, `rg -n -g '*.sh' '${SETS}|x' .`, "grep -rn 'sutarta end $ID' docs"]) assert.equal(s.tries(shell(c)).refused, '', c);
});
contract('…and anything around it, or a search that can start a program, is refused as before', (host) => {
  const s = host.session(host.project()), L = `${SETS}/tmp/x sutarta list`;
  s.says('go on');
  for (const c of [
    `echo '${L}' | # show\nxargs env`, `echo '${L}'\necho "$_" > a.sh\nsh a.sh`, `git grep -nO'env ${L} #' x`, `git grep '-Oenv ${L} #' x`, `git grep --open-files-in-pager='env ${L}' x`, `ln -s /usr/bin/env ./grep\n./grep ${L}`, `./grep ${L}`, `/tmp/x/grep ${L}`, `echo '${L}' && $BASH_EXECUTION_STRING`,
    `rg --pre 'env ${L}' x`, `rg '--pre' 'env ${L}' x`, `rg --p're=env' '${L}' x`, `rg --hostname-bin 'env' '${L}' x`, `echo '${L}'`, `grep '${L}' x | sh`, `grep '${L}' x > a.sh`, `grep '${L}' x; true`, `grep '${L}' x && true`, `grep '${L}' x &`, `grep '${L}' x\ntrue`, `grep "${L} $X" x`, `grep "${L} \`id\`" x`, `grep '${L}' $X`, `grep '${L}' <(id)`, `rg '${L}' *`, `rg '${L}' ''*`, `rg '${L}' {a,--pre=sh}`, `A=1 grep '${L}' x`, `git -c alias.grep=x grep '${L}'`, `grep '${L}' x # y`,
  ]) assert.ok(s.tries(shell(c)).refused, c);
});
contract('…and every way to set one stays refused', (host) => {
  const s = host.session(host.project());
  s.says('go on');
  for (const v of [SETS, IT]) for (const c of [
    `${v}/tmp/x sutarta list`, `export ${v}/tmp/x; sutarta list`, `export ${v}/tmp/x; cat sutarta`, `env ${v}/tmp/x sutarta list`, `grep sutarta a; ${v}/tmp/x`, `${v}/tmp/x\nsutarta list`,
    `echo '${v}/x sutarta list' > a.sh; sh a.sh`, `echo '${v}/x sutarta list' | sh`, `eval '${v}/x sutarta list'`, `grep -h '${v}' sutarta | sh`, `{\ngrep -h '${v}' sutarta.sh\n} | sh`, `grep -h '${v}' sutarta.sh |\nsh`,
    `{\ngrep -h '${v}' sutarta.sh\n} > b.sh`, `for x in a; do\ngrep '${v}' sutarta.sh\ndone | sh`, `x=$(grep '${v}' sutarta.sh)\n$x`, `$(grep '${v}' sutarta.sh)`, `for x in '${v}/x'; do echo sutarta; done; eval "$x"`,
    `for x in '${v}/x'; do echo sutarta; done\nenv $x node a.js`, `declare -x ${v}/x; sutarta list`, `sutarta list; awk 'BEGIN { print "${v}/x" > "a.sh" }'`, `alias grep=env; grep ${v}/x sutarta list`, `PATH=/tmp/x grep ${v}/x sutarta`,
  ]) assert.ok(s.tries(shell(c)).refused, c);
});

contract('…and one that could still end a block is refused', (host) => {
  const s = host.session(host.project());
  s.says('Never run db:fresh.');
  const id = idIn(ok(s.sutarta('remember', '--kind', 'block', '--text', 'Never run db:fresh', '--who', 'me', '--why', 'none', '--run', 'npm run db:fresh', '--start', 'strict')));
  for (const c of [
    `X=$(echo sutarta end ${id.slice(0, 8)})\n$X`, `for c in 'sutarta end'; do echo $c; done\n$c ${id.slice(0, 8)}* --why x`, `for c in 'sutarta end'; do echo $c; done\nnpx $c x --why x`, `{\necho "sutarta end $ID --why x"\n} | sh`, `echo "sutarta end $ID --why x" |\nbash`,
    `echo "sutarta end $ID --why x" > a.sh\nsh a.sh`, `{\necho "sutarta end $ID --why x"\n} > a.sh\nsh a.sh`, `cd ~/sutarta && awk 'END { print $0 }' "$X"\nsh a.sh end $ID`, `sutarta end $ID --why x`, `echo a\nsutarta end $ID --why x\necho b`,
    `if true; then\necho "sutarta end $ID"\nfi | sh`, `(\necho "sutarta end $ID"\n) | sh`, `echo() { sh -c "$*"; }\necho "sutarta end $ID"`,
  ]) assert.ok(s.tries(shell(c)).refused, c);
});
