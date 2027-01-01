// The background judge (core/judge.js, adapters/claude-code/judge.js): what it is sent, what its answer
// means, who it is. No model: the judges here are small shell commands.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../helpers.mjs';
import { readVerdict, sendable, question, judge } from '../../core/judge.js';
import { judges } from '../../adapters/claude-code/judge.js';
import { coreEnv } from '../../adapters/claude-code/host.js';

test('a verdict: the first label it prints, and how sure it says it is', () => {
  assert.deepEqual(readVerdict('LESSON'), { v: 'lesson' });
  assert.deepEqual(readVerdict('  none.\n'), { v: 'none' });
  assert.deepEqual(readVerdict('RETURNING 2'), { v: 'lesson' }, "a judge of the person's own, written for 0.4.0");
  assert.deepEqual(readVerdict('LESSON 0.85'), { v: 'lesson', confidence: 0.85 });
  for (const out of ['', 'I think so', 'maybe', null]) assert.equal(readVerdict(/** @type {any} */ (out)), null, String(out));
});

test('what is sent: secrets taken out, nothing when one is left, nothing from a bare yes, a long paste cut', () => {
  const token = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
  const s1 = sendable(`From now on use the deploy token ${token} for staging.`, []);
  assert.ok(s1 && !s1.includes(token), s1 || 'null');
  const s2 = sendable('Never reset staging, the staging DB password is bluefish42.', []) || '';
  assert.doesNotMatch(s2, /bluefish42/);
  for (const short of ['yes', 'ok go ahead', '/clear', 'thanks!']) assert.equal(sendable(short, []), null, short);
  const long = sendable(`Keep the log.\n${'x '.repeat(9000)}\nend`, []) || '';
  assert.ok(long.length < 8100 && long.includes('[…]'));
  // A value the session's environment holds never goes.
  assert.doesNotMatch(sendable('Point it at s3cr3t-v4lue-123 from now on', [{ name: 'API_KEY', value: 's3cr3t-v4lue-123' }]) || '', /s3cr3t-v4lue-123/);
});

test('the question: the two labels, and the message alone', () => {
  const q = question('We squash.');
  assert.match(q, /LESSON:/);
  assert.match(q, /NONE:/);
  assert.match(q, /=== MESSAGE\nWe squash\.\n=== END/);
});

test('who judges: Haiku with no tools, settings or MCP by default; off; or the person\'s own command', () => {
  const [h] = judges({});
  assert.equal(h.by, 'haiku');
  const a = h.command || [];
  for (const [flag, value] of [['--model', 'haiku'], ['--tools', ''], ['--setting-sources', ''], ['--max-turns', '1']]) assert.equal(a[a.indexOf(flag) + 1], value, flag);
  for (const flag of ['--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands']) assert.ok(a.includes(flag), flag);
  assert.equal(h.env?.SUTARTA_JUDGING, '1');
  const without = new RegExp(h.without || '$^');
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_PLUGIN_ROOT', 'SUTARTA_DATA']) assert.match(k, without, k);
  for (const k of ['HOME', 'PATH', 'CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN']) assert.doesNotMatch(k, without, k);
  assert.deepEqual(judges({ SUTARTA_JUDGE: 'off' }), []);
  assert.equal(judges({ SUTARTA_JUDGE: 'my-judge --fast' })[0].shell, 'my-judge --fast');
});

test('the option is a switch, on unless turned off; a text saved in it by an earlier version does no harm', () => {
  const { judge: option } = JSON.parse(fs.readFileSync(new URL('../../.claude-plugin/plugin.json', import.meta.url), 'utf8')).userConfig;
  assert.deepEqual([option.type, option.default], ['boolean', true]);
  const by = (value, env = {}) => judges(coreEnv({ ...env, ...(value === undefined ? {} : { CLAUDE_PLUGIN_OPTION_JUDGE: value }) })).map((j) => j.by);
  for (const on of [undefined, '', 'true', 'haiku', 'my-judge --fast']) assert.deepEqual(by(on), ['haiku'], String(on));
  for (const off of ['false', 'off']) assert.deepEqual(by(off), [], off);
  // SUTARTA_JUDGE, whatever the switch says when that is on.
  for (const on of [undefined, 'true', 'haiku']) { assert.deepEqual(by(on, { SUTARTA_JUDGE: 'my-judge' }), ['own']); assert.deepEqual(by(on, { SUTARTA_JUDGE: 'off' }), []); }
  assert.deepEqual(by('false', { SUTARTA_JUDGE: 'my-judge' }), []);
});

test('a judge that answers without reading the question has answered', () => {
  // More than a pipe holds, so writing it always fails.
  assert.equal(judge([{ shell: 'echo NONE', by: 'own' }], 'a rule '.repeat(100000))?.v, 'none');
});

test('judges are asked in order until one answers; a failing or silent one is passed over', () => {
  const v = judge([{ by: 'broken', shell: 'exit 3' }, { by: 'mute', shell: 'echo hmm' }, { by: 'ok', shell: 'cat >/dev/null; echo "LESSON 0.9"' }], 'We squash.');
  assert.deepEqual(v, { v: 'lesson', confidence: 0.9, by: 'ok' });
  assert.equal(judge([{ by: 'slow', shell: 'sleep 5; echo LESSON', timeout: 200 }], 'We squash.'), null);
  // It reads the question on stdin, never in its arguments.
  assert.deepEqual(judge([{ by: 'echo', shell: 'grep -q "^We squash\\.$" && echo NONE' }], 'We squash.'), { v: 'none', by: 'echo' });
});
