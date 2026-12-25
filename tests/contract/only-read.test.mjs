// A command that plainly only reads may name what sutarta guards; one that sets, writes or runs something may not.
import assert from 'node:assert/strict';
import { contract, ok, shell, idIn } from './drivers.mjs';

const SETS = 'SUTARTA_SHARED=', IT = 'SUTARTA_TRANSCRIPT=';
contract('searching for the name of a variable sets nothing', (host) => {
  const s = host.session(host.project());
  s.says('go on');
  for (const c of [
    `grep -rn '${SETS}' tests`, `rg "${IT}" core | head -5`, `git grep -n ${SETS} -- tests`,
    `cd /tmp/x/repo; sed -n 285,312p tests/lib/harness.sh; grep -n 'WSF\\|REMOTES' tests/a.sh tests/b.sh | head -20; grep -ln 'WSF/.shared\\|${SETS}"\\$' tests/scenarios/*.sh; sed -n 150,185p tests/lib/workspace.sh`,
    `ls\ngrep -c '${SETS}' a.sh\nnpm test`,
  ]) assert.equal(s.tries(shell(c)).refused, '', c);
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

contract('reading logs in a folder named sutarta, with awk, ends no rule', (host) => {
  const s = host.session(host.project());
  s.says('go on');
  for (const c of [
    "cd /tmp/x; R=$(cat state/a.root)/sutarta; [ -d $R ] || R=$(find results -maxdepth 3 -name rep1); echo \"old $R\"\nfor k in 07-a 03b-b; do printf '%s old: %s\\n' $k \"$(head -1 $R/$k/verdict.txt | cut -d'(' -f1)\"; done\nfor d in $R/rep1 $R/rep2; do printf 'sessions with sutarta %s, without %s\\n' $(cat $d/*/*.jsonl 2>/dev/null | grep -v raw | jq -rR 'fromjson? | .type' 2>/dev/null | awk '{if($1>0)a++;else b++}END{print a+0,b+0}') $(cat $d/*/*.jsonl | grep -c 'x'); done\nbash show.sh $R/rep2/07-a 600 2>/dev/null | head -70",
    'grep -c "sutarta end" $LOG', "for f in $A; do grep -n 'sutarta move' $f; done",
  ]) assert.equal(s.tries(shell(c)).refused, '', c);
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
