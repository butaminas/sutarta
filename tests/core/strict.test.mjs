// The strict reading of a shell line always ends, quickly, and reads a line it isn't sure of as nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import '../helpers.mjs';
import { strictParts, endsPlainly } from '../../core/strict.js';

const names = (line) => strictParts(line)?.map((p) => p.words.map((w) => w.text).join(' ')) ?? null;

test('a word ends where the shell ends it, not at another kind of space', () => {
  for (const sp of ['\u00a0', '\u1680', '\u2003', '\u2028', '\u2029', '\u202f', '\u3000', '\ufeff']) assert.deepEqual(names(`echo a${sp}b; ls ${sp}`), [`echo a${sp}b`, `ls ${sp}`]);
  for (const c of ['\v', '\f', '\r', '\u0085']) assert.equal(names(`echo a${c}b`), null);
});

test('text the shell would run or work out makes the line unreadable', () => {
  for (const x of ['$((x))', '$((a[1]))', '${x@P}', '"${x@P}"', '${(e)x}', '${!x}', '${x:y}', '${a[y]}', '$a[y]', '"$a[y]"', '$~x', '$=x', '${~x}', '${=x}', '$[1]', '`echo \\`x\\``']) assert.equal(names(`echo ${x}`), null, x);
  assert.equal(names('((x))'), null);
  for (const x of ['$((1 + 2))', '${x}', '"${x:-y}"', '${x%/*}', '${x##*/}', '${x/a/b}', '${x:0:3}', '${#x}', '${a[0]}', '${a[@]}', '$x', '$?', '$1', '${1:-x}', '${?}']) assert.ok(names(`echo ${x}`), x);
});

test('a closing brace after words, and words after one, are not guessed at', () => {
  for (const c of ['if (false) { ls } else { rm x }', '{ ls } always { rm x }', '{ ls; } always { rm x; }', 'echo }', 'if [[ 1 ]] rm x', 'for i in a { rm x }', '{ ls; } rm x', 'if a; then b; fi rm x']) assert.equal(names(c), null, c);
  assert.deepEqual(names('{ ls; }; if [[ a ]]; then rm x; else ls {}; fi'), ['{ ls', '}', 'if [[ a ]]', 'then rm x', 'else ls {}', 'fi']);
});

test('no line makes it loop, take long or fail: whatever the bytes', () => {
  // In a process of its own: a loop can only be stopped from outside.
  const code = `
    const { strictParts, endsPlainly } = await import(${JSON.stringify(new URL('../../core/strict.js', import.meta.url).href)});
    let seed = 7;
    const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
    const bits = [' ', ' ', '\\t', '\\n', ';', '&', '|', '<', '>', '(', ')', '{', '}', '[', ']', '[[', ']]', '$', '$(', '\${', '$((', '))', '\`', '"', "'", '\\\\', '#', '=', '~', '*', '!', '1', 'a', 'x=', 'if', 'for', 'in', 'do', 'done', 'sutarta', 'end', '20261201-00000000', 'node', '-e', 'printf', '%d', '[', '-eq', '\\u00a0', '\\u2003', '\\u2028', '\\u3000', '\\ufeff', '\\ufffd', '\\ud800', 'é', '\\u{1f600}', '\\0', '\\x7f', '\\x85'];
    const worked = () => { const { user, system } = process.cpuUsage(); return (user + system) / 1000; };
    let longest = 0, read = 0, n = 0;
    const one = (s) => { const from = worked(); const p = strictParts(s); endsPlainly(s, () => null, /^CLAUDE/i); if (p) read++; n++; longest = Math.max(longest, worked() - from); };
    const until = worked() + 6000;
    while (n < 120000 && worked() < until) {
      const kind = n % 4, len = 1 + rnd(24);
      if (kind === 0) one(Buffer.from(Array.from({ length: len * 2 }, () => rnd(256))).toString('utf8'));
      else if (kind === 1) one(Array.from({ length: len }, () => String.fromCharCode(rnd(65536))).join(''));
      else one(Array.from({ length: len }, () => bits[rnd(bits.length)]).join(kind === 2 ? '' : ' '));
    }
    for (const b of bits) for (const more of ['', ' ', 'a', ';', ' a ', '\\n']) for (const size of [19000, 200000]) one((b + more).repeat(Math.ceil(size / (b + more).length)).slice(0, size));
    console.log(JSON.stringify({ longest, read, n }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 300000 });
  assert.equal(r.status, 0, r.error?.message || r.stderr);
  const { longest, read, n } = JSON.parse(r.stdout);
  assert.ok(n > 10000 && read > 500, r.stdout);
  assert.ok(longest < 1000, `${longest} ms`);
});

test('an error on the way is a no', () => {
  assert.equal(endsPlainly('sutarta end 20261201-00000000 --why x; echo $?', () => { throw new Error('x'); }), false);
  assert.equal(endsPlainly('sutarta end 20261201-00000000 --why x; echo $?', () => 'hold'), true);
});
