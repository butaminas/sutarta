// What sutarta acts on by itself: exact .env values, keys in their full published shape, private key blocks and
// the password in a URL. Everything else is only pointed out to the agent. Every value here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CERTAIN, KEY_FORMATS, findSecrets, redact, splitGuesses, certainAt, maybeSecrets } from '../../core/secrets.js';
import { sweepLines } from '../../core/store.js';
import { sweptNotice } from '../../core/sweep.js';
import { tmpdir, worked } from '../helpers.mjs';
import { KEYS } from '../lib/keys.mjs';
import { NOTES, fill, outcome } from '../lib/notes.mjs';

const UUID = '3f2a9c14-7b6e-4d21-9a53-c08e71d4b6f2', SHA = '4e1b7c90d2a35f68b1c4e7092d6a8f3b5c7e1d04', HEX = '8c1f4e7a2b9d4063a5e8c7f19b2d6e40';
const RAND = 'aB3dE5fG7hJ9kL2mN4pQ6rS8', GHP = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
const LINK = 'https://claude.ai/artifact/Kq7Zr2TnXw9PbLm4Vd6Hs3?sk=x-Rt5bNwQeYhJcUkTs7gLz#a1b2c3d4-5e6f';
const certain = (text, envValues) => findSecrets(text, { envValues, kinds: CERTAIN });
/** In a file it stays, whole. */
const stays = (text, told) => {
  const r = splitGuesses(text);
  assert.deepEqual([r.removed, r.text], [0, text]);
  if (told !== undefined) assert.equal(r.guesses.length > 0, told, text);
};

test('links stay whole in a file, whatever their id, key or title looks like', () => {
  for (const l of [
    LINK, LINK.replace(/\?[^#]*/, ''), `https://claude.ai/public/artifacts/${UUID}`, `https://www.notion.so/acme/primary-key-${HEX}?v=${HEX}`, `https://www.notion.so/key-${HEX}`, `https://acme.notion.site/pypi-plan-${HEX}`,
    `https://www.figma.com/design/${RAND.slice(0, 22)}/Checkout?t=aB3dE5fG7hJ9kL2m-1`, `https://docs.google.com/document/d/1${RAND}${RAND.slice(4)}/edit`, `https://unknown.example.com/x/${RAND}`,
    `https://app.example.com/reset?token=${RAND}`, `https://app.example.com/invite/${RAND}`,
  ]) for (const text of [l, `- See ${l}.`, `[the page](${l}), and more`, `| ${l} |`]) stays(text);
});

test('a value that only its surroundings call a secret stays, and is pointed out', () => {
  for (const t of [`- **API key:** ${RAND}`, `The deploy password is ${RAND}`, `password: hunter2x`, 'Log in as `deploy` with password `marlin-quay-2493`', 'user deploy, password Tulip!4417kv.', `Authorization: Bearer ${RAND}`, `X-Api-Key: ${RAND}`, `token: |\n  ${RAND}`, `- board ${RAND}`, 'preview / x7Kq2mP9vT4w', 'recovery codes: 4kx82mq0zt, 9fj3k2l8vv']) stays(t, true);
  for (const t of ['The token expires in 3600 seconds', 'Reset the password every 90 days', 'the token $API_TOKEN_2', 'internationalization2', '2026-12-23T10:00:00Z', 'Mozilla5compatible', 'See the secret docs/setup-2.md']) stays(t, false);
  for (const t of ['X-Api-Key: your-api-key-here', 'Log in as `username:password`', 'postgres://postgres:postgres@localhost:5432/shop', 'postgres://user:password@db.example.com/shop']) stays(t);
});

test('the two plain skips: a UUID and a commit', () => {
  for (const t of [`- tenant ${UUID}`, `- https://claude.ai/share/${UUID}`, `- broken since ${SHA}`, `- https://github.com/acme/shop/commit/${SHA}`]) stays(t, false);
  stays(`api_key: ${UUID}`, true);
  stays(`API_TOKEN=${SHA}`, true);
});

test('a key in its full published shape is certain, wherever it stands; a name or a placeholder like one is not', () => {
  const all = KEYS.map((k, i) => fill(k, 100 + i).text);
  for (const re of KEY_FORMATS) assert.ok(all.some((k) => k.match(re)?.[0] === k), `a key for ${re}`);
  for (const k of all) for (const t of [k, `Publish with ${k}, then stop.`, `KEY="${k}"`, `https://x.example.com/${k}`]) assert.deepEqual(certain(t).map((f) => [t.slice(f.start, f.end), f.kind]), [[k, 'shape']], t);
  for (const t of ['sk-learn-pipeline-with-long-name', 'sk-your-key-goes-here-please', `ghp_${'x'.repeat(36)}`, `sk-ant-api03-${'x'.repeat(93)}AA`, 'glpat-and-some-words-here', 'pypi-plan-and-other-words', `pk_live_${RAND}`, `key-${HEX}`]) assert.deepEqual(certain(t), [], t);
});

test('a private key block is certain, whole; its first line alone, named in a text, is not', () => {
  const body = Array.from({ length: 4 }, (_, i) => `${RAND}${RAND}${i}bcdefg`).join('\n');
  const block = `-----BEGIN RSA PRIVATE KEY-----\n${body}\n-----END RSA PRIVATE KEY-----`;
  const r = splitGuesses(`# Box\n\n${block}\n\nMore text.\n`);
  assert.ok(!r.text.includes(RAND) && r.text.startsWith('# Box\n') && r.text.endsWith('\nMore text.\n'), r.text);
  assert.deepEqual(r.guesses, []);
  assert.ok(!splitGuesses(`key:\n${block.replace(/\n-----END.*/, '')}`).text.includes(RAND), 'cut off');
  assert.ok(certain(JSON.stringify({ private_key: block })).length);
  stays('- The file starts with `-----BEGIN PRIVATE KEY-----`.\n- Use tabs.\n- And more of these rules, all in words.');
});

test('the password in a URL is certain, unless it is a placeholder or the address is a local one', () => {
  for (const u of ['https://dev:s3cretPass9@git.example.com/shop.git', 'redis://:s3cretPass9@cache.example.com:6379', 'postgres://app:s3cretPass9@10.20.0.14/shop']) {
    const r = splitGuesses(`- db: ${u}`);
    assert.ok(r.removed && !r.text.includes('s3cretPass9'), r.text);
  }
  for (const u of ['postgres://postgres:postgres@localhost/shop', 'postgres://app:s3cretPass9@localhost:5432/shop', 'mysql://root:s3cretPass9@127.0.0.1/shop', 'redis://app:s3cretPass9@redis:6379', 'http://app:s3cretPass9@shop.test',
    'postgres://USER:PASSWORD@db.example.com/shop', 'postgres://app:<password>@db.example.com', 'https://dev:$TOKEN@git.example.com', 'https://dev:${TOKEN}@git.example.com', 'https://dev:xxxxxx@git.example.com', 'https://dev:your-password@git.example.com', 'postgres://app:changeme@db.example.com']) assert.deepEqual(certain(u), [], u);
});

test('an exact .env value is certain, also inside a link', () => {
  const envValues = [{ value: RAND, strong: true, firm: true }, { value: 'hunter2x', strong: false, firm: false }];
  for (const [t, v] of [[`https://claude.ai/artifact/${RAND}`, RAND], ['https://github.com/acme/hunter2x/pull/1', 'hunter2x'], [`board ${RAND}`, RAND]]) {
    const r = splitGuesses(t, { envValues });
    assert.ok(r.removed && !r.text.includes(v), r.text);
    assert.deepEqual(r.kinds, [['env']]);
  }
});

test('what a refusal names: the kind and the line, only of new lines', () => {
  const text = `one\nkey ${GHP}\nthree\ndb https://dev:s3cretPass9@git.example.com\n`;
  assert.equal(certainAt(text), 'line 2, a known key format; line 4, the password in a URL');
  assert.equal(certainAt(text, { only: (l) => l.startsWith('db') }), 'line 4, the password in a URL');
  assert.equal(certainAt(text, { only: (l) => l === 'one' }), '');
  assert.equal(certainAt('a\nx hunter2x', { envValues: [{ value: 'hunter2x', strong: false, key: 'DB_PASSWORD' }] }), 'line 2, the value of DB_PASSWORD from .env');
});

test('what sutarta keeps on its own stays strict: links and labelled values lose their random part', () => {
  for (const [t, gone] of [[LINK, 'Kq7Zr2TnXw9PbLm4Vd6Hs3'], [LINK, 'Rt5bNwQeYhJcUkTs7gLz'], [`board ${RAND}`, RAND], [`The deploy password is hunter2x`, 'hunter2x'], ['x sk-abcdefghij0123456789', 'abcdefghij0123456789'], ['postgres://postgres:postgres@localhost/shop', 'postgres:postgres'], [`Bearer ${RAND}`, RAND]]) assert.ok(!redact(t).text.includes(gone), `${t} -> ${redact(t).text}`);
});

test('the sweep takes out what is certain and says its kind; the rest it points at', () => {
  const dir = tmpdir(), file = path.join(dir, 'note.md');
  fs.writeFileSync(file, `- Reminder: ${LINK}\n- key ${GHP}\n- board ${RAND} by ${GHP}\n- pw is s3cretval\n`);
  const r = sweepLines(file, [{ value: 's3cretval', strong: false }]);
  assert.deepEqual([r.lines, r.kinds], [[2, 3, 4], [['shape'], ['shape'], ['env']]]);
  assert.deepEqual([...new Set(r.guesses.map((g) => g.line))], [1, 3]);
  assert.equal(fs.readFileSync(file, 'utf8'), `- Reminder: ${LINK}\n- key [removed]\n- board ${RAND} by [removed]\n- pw is [removed]\n`);
  assert.match(sweptNotice([{ file: 'a.md', lines: [3, 7], kinds: [['env'], ['shape']] }]), /What matched: a\.md line 3, a value from \.env; a\.md line 7, a known key format\./);
});

test('a hundred notes: no ordinary one is changed, and no secret stays without the agent being told', () => {
  const missed = [];
  NOTES.forEach((n, i) => {
    for (let k = 0; k < 5; k++) {
      const o = outcome(n, 1000 * (k + 1) + i + 7);
      if (!n.secret) assert.equal(o.removed, false, o.text);
      else if (o.missed) missed.push(o.text);
    }
  });
  // A made string of 20 that happens to read like words, now and then.
  assert.ok(missed.length <= 5, `${missed.length}:\n${missed.join('\n')}`);
});

test('a long text costs no more than its length', () => {
  const from = worked();
  for (const t of ['a'.repeat(300000), 'https://github.com/' + 'a-'.repeat(150000), '-----BEGIN PRIVATE KEY-----'.repeat(5000), 'x://a:'.repeat(30000)]) { findSecrets(t); maybeSecrets(t); }
  assert.ok(worked() - from < 4000, `${worked() - from} ms`);
});
