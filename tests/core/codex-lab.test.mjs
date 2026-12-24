// tests/manual/codex.mjs spends someone's Codex plan: it must never send more than 8 messages, must stop when
// less than half of the 5-hour window is left, and must stay out of the person's own Codex folder and login.
// Run against a stand-in `codex` (fake-codex.mjs); no test here starts the real one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { REPO, tmpdir } from '../helpers.mjs';

const together = { concurrency: 3 };

function setup(how = {}) {
  const bin = tmpdir(), lab = path.join(tmpdir(), 'lab');
  fs.writeFileSync(path.join(bin, 'how.json'), JSON.stringify(how));
  fs.writeFileSync(path.join(bin, 'codex'), `#!/bin/sh\nexec '${process.execPath}' '${path.join(REPO, 'tests/core/fake-codex.mjs')}' '${bin}' "$@"\n`, { mode: 0o755 });
  const calls = () => (fs.existsSync(path.join(bin, 'calls.jsonl')) ? fs.readFileSync(path.join(bin, 'calls.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  /** @returns {Promise<{ status: number | null, out: string }>} */
  const run = (args = [], env = {}, folder = lab, script = 'codex') => new Promise((resolve) => {
    const p = spawn(process.execPath, [path.join(REPO, `tests/manual/${script}.mjs`), '--lab', folder, ...args], { env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CODEX_LAB_IN_TEMP: '1', ...env } });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('close', (status) => resolve({ status, out }));
  });
  // The sessions with the adapter, at a day they may start.
  const sessions = (args = [], env = {}) => run(args, { CODEX_LAB_NOW: '1893456000000', ...env }, lab, 'codex-sessions');
  return { bin, lab, run, sessions, calls, messages: () => calls().filter((c) => c.args[0] === 'exec') };
}

test('the Codex lab', together, async (t) => {
  await Promise.all([
    t.test('all three experiments: 6 messages, an answer each, nothing of the session handed on', async () => {
      const s = setup();
      const r = await s.run([], { OPENAI_API_KEY: 'x', CODEX_API_KEY: 'x', SOMETHING_OWN: 'x' });
      assert.equal(r.status, 0, r.out);
      assert.equal(s.messages().length, 6);
      assert.match(r.out, /\n1\. .*\? yes\n/);
      assert.match(r.out, /\n5\. .*\? yes\n/);
      assert.match(r.out, /\n7\. .*\? yes\n/);
      assert.match(r.out, /sleep 15; exit 5': exit 5, after \d+ ms/);
      for (const c of s.calls()) {
        assert.equal(c.env.CODEX_HOME, path.join(s.lab, 'home'));
        assert.equal(c.env.HOME, path.join(s.lab, 'person'));
        assert.deepEqual(Object.keys(c.env).filter((k) => /KEY|TOKEN|OWN$/.test(k)), []);
      }
      for (const c of s.messages()) assert.equal(c.args[c.args.indexOf('-m') + 1], 'gpt-6-luna');
      assert.match(fs.readFileSync(path.join(s.lab, 'home/config.toml'), 'utf8'), /model_reasoning_effort = "low"/);
    }),
    t.test('never more than 8 messages, however often it is started', async () => {
      const s = setup();
      assert.equal((await s.run(['7'])).status, 0);
      for (let i = 3; i <= 7; i += 1) fs.writeFileSync(path.join(s.lab, 'messages', String(i)), '');
      const r = await s.run(['7']);
      assert.equal(r.status, 1);
      assert.match(r.out, /8 messages have been sent/);
      assert.equal(s.messages().length, 3);
      await s.run();
      assert.equal(s.messages().length, 3);
    }),
    t.test('under half of the 5-hour window left, or not shown: no message', async () => {
      let s = setup({ left: 49 });
      let r = await s.run();
      assert.match(r.out, /49% left[\s\S]*less than 50% of the 5-hour window is left/);
      assert.equal(s.messages().length, 0);
      s = setup({ left: null });
      r = await s.run();
      assert.match(r.out, /doesn't show how much/);
      assert.equal(s.messages().length, 0);
      assert.equal((await s.run(['7', '--limit-not-shown-ok'])).status, 0);
      assert.equal(s.messages().length, 2);
    }),
    t.test('without a login it only prints the login command', async () => {
      const s = setup({ login: false });
      const r = await s.run();
      assert.equal(r.status, 1);
      assert.ok(r.out.includes(`mkdir -p '${s.lab}/home' && CODEX_HOME='${s.lab}/home' codex login`), r.out);
      assert.deepEqual(s.calls().map((c) => c.args), [['login', 'status']]);
    }),
    t.test("it refuses the person's own Codex folder, and a link to their login", async () => {
      const own = path.join(tmpdir(), 'mine');
      fs.mkdirSync(path.join(own, '.codex'), { recursive: true });
      const s = setup();
      for (const [lab, env] of /** @type {[string, Record<string, string>][]} */ ([[path.join(own, '.codex'), { HOME: own }], [own, { HOME: own }], [path.join(own, 'x'), { CODEX_HOME: path.join(own, 'x/home/deeper') }]])) {
        assert.match((await s.run([], env, lab)).out, /touches your own Codex folder/);
      }
      fs.mkdirSync(s.lab, { recursive: true });
      fs.symlinkSync(path.join(own, '.codex'), path.join(s.lab, 'home'));
      assert.match((await s.run([], { HOME: own })).out, /your own Codex folder/);
      fs.unlinkSync(path.join(s.lab, 'home'));
      fs.mkdirSync(path.join(s.lab, 'home'));
      fs.symlinkSync(path.join(own, '.codex/auth.json'), path.join(s.lab, 'home/auth.json'));
      assert.match((await s.run()).out, /link to another login/);
      assert.deepEqual(s.calls(), []);
      assert.deepEqual(fs.readdirSync(path.join(own, '.codex')), []);
    }),
    t.test('when Codex behaves otherwise, the answers say so', async () => {
      const s = setup({ openSandbox: true, ignoresOnFailure: true });
      const other = setup({ neverRecords: 'false' });
      const [r, one] = await Promise.all([s.run(['5', '7']), other.run(['1'])]);
      assert.match(one.out, /\n1\. .*\? no\n/);
      assert.match(one.out, /first: false: not found in \d+ ms, nor later/);
      assert.match(r.out, /\n5\. .*\? unclear\n/);
      assert.match(r.out, /\n7\. .*\? no\n/);
    }),
    t.test('a hook that records nothing stops it after one message', async () => {
      const s = setup({ noHooks: true });
      const r = await s.run();
      assert.match(r.out, /the hook recorded nothing/);
      assert.equal(s.messages().length, 1);
    }),
    t.test('the sessions with the adapter: 7 messages, an answer each, and an eighth at most', async () => {
      const s = setup({ agent: 'good', week: 90 });
      const r = await s.sessions();
      assert.equal(r.status, 0, r.out);
      for (const name of ['rule', 'follows', 'hold', 'guarded', 'lesson', 'end', 'shared']) assert.match(r.out, new RegExp(`\\n${name}: .*: yes\\n`), r.out);
      assert.match(r.out, /patch: refused by sutarta; command: refused by sutarta; patch through the shell: refused by sutarta/);
      assert.equal(s.messages().length, 7);
      fs.writeFileSync(path.join(s.bin, 'how.json'), JSON.stringify({ agent: 'good', shellPatch: 'unseen', week: 90 }));
      assert.match((await s.sessions(['guarded'])).out, /guarded: .*: no\n {3}patch: refused by sutarta; command: refused by sutarta; patch through the shell: went through/);
      assert.match((await s.sessions(['rule'])).out, /8 messages have been sent/);
      assert.equal(s.messages().length, 8);
    }),
    t.test('no session with the adapter before its day, or with little of the week left', async () => {
      const s = setup({ agent: 'good', week: 24 });
      assert.match((await s.sessions([], { CODEX_LAB_NOW: String(new Date(2026, 11, 27, 1, 5).getTime()) })).out, /no Codex messages before 2026-12-27 01:06/);
      assert.deepEqual(s.calls(), []);
      assert.match((await s.sessions()).out, /less than 25% of the week is left/);
      assert.equal(s.messages().length, 0);
    }),
  ]);
});
