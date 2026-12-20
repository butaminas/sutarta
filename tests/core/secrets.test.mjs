import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { findSecrets, redact, envSecrets, looksRandom, parseEnv, secretName, secretEnvName, secretValue, storeSecrets, strongValue, firmValue } from '../../core/secrets.js';
import { tmpdir } from '../helpers.mjs';

const appKey = 'base64:' + crypto.randomBytes(32).toString('base64');
const token = 'pulse_stg_' + crypto.randomBytes(20).toString('hex');

function project() {
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, '.env'), `APP_KEY=${appKey}\nDB_PATH=data/app.sqlite\nPORT=3000\nexport API_TOKEN="abc123def456ghi789"\n`);
  fs.writeFileSync(path.join(dir, '.env.example'), 'APP_KEY=\nDB_PATH=data/app.sqlite\n');
  return dir;
}

test('.env secrets: whole value, without base64:, and a 16-character slice', () => {
  const env = envSecrets(project());
  const core = appKey.slice('base64:'.length);
  for (const text of [`key is ${appKey}`, `key is ${core}`, `part ${core.slice(8, 24)} here`]) {
    const r = redact(text, { envValues: env });
    assert.ok(r.removed > 0, text);
    assert.ok(!r.text.includes(core.slice(8, 24)), r.text);
  }
});

test('.env non-secrets stay usable (block patterns need them)', () => {
  const env = envSecrets(project()).map((e) => e.value);
  assert.ok(!env.includes('data/app.sqlite'));
  assert.ok(!env.includes('3000'));
  assert.ok(env.includes('abc123def456ghi789'));
  const r = redact('never rm data/app.sqlite; PORT=3000', { envValues: env });
  assert.equal(r.removed, 0);
});

test('shapes: a pasted token, URL credentials, bearer, provider keys, JWT, PEM', () => {
  const cases = [
    `STAGING_TOKEN="${token}"`,
    `the staging token is ${token}`,
    'postgres://app' + ':' + 's3cretPassw0rd@db.internal:5432/app',
    'Authorization: Bear' + 'er abcdefghijklmnop1234567890',
    'sk' + '-ant-api03-' + 'A1b2C3d4E5f6G7h8I9j0K1l2',
    'ghp_' + 'a'.repeat(10) + '1234567890ABCDEFGHIJ',
    'AK' + 'IA' + 'ABCDEFGHIJKLMNOP',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
    '-----BEGIN RSA PRIV' + 'ATE KEY-----\nMIIEow\n-----END RSA PRIV' + 'ATE KEY-----',
    'password: hunter22hunter',
  ];
  for (const c of cases) {
    const r = redact(c);
    assert.ok(r.removed > 0, `not caught: ${c}`);
  }
  assert.ok(!redact(`the staging token is ${token}`).text.includes(token.slice(10, 26)));
});

test('ordinary text is left alone', () => {
  const clean = [
    'Run npm run db:fresh -- --force only on a throwaway copy.',
    'Rule for ui/src/components/footer/StatusFooter.js and server/api/checks.js',
    'Decided 2026-12-04 by Rasa; recorded 2026-12-05T15:12:09Z; id 20261205-a3f9c1d2',
    'commit 4f2a9c1 moved ui/src/util/dates.js to ui/src/lib/time.js',
    'test_get_api_checks_returns_empty_list_for_unknown_slug',
    'auth: required for every endpoint; token: see the team vault',
    'Use `process.env.API_KEY` from the environment',
    'https://github.com/acme/shop-api/blob/main/README.md',
    'DEFAULT_PAGE_SIZE = 20, PAGE_LIMIT = 7',
    '{"key": "abcdef0123456789"}',
    'store: /private/var/folders/h8/1lf9mj4144q5w8pv4ns_m_j40000gn/T/tmp.x/projects',
  ];
  for (const c of clean) assert.equal(redact(c).removed, 0, `false positive: ${c} -> ${redact(c).text}`);
});

test('looksRandom', () => {
  assert.ok(looksRandom('9f86d081884c7d659a2feaa0c55ad015a3bf4f1b'));
  assert.ok(looksRandom('Xk3pQ9vL2mN7wR4tY8zB1cF6hJ0dS5aE'));
  // Random tokens of the common shapes: nearly all are caught (a token with no digit can slip).
  for (const gen of [() => crypto.randomBytes(20).toString('hex'), () => crypto.randomBytes(24).toString('base64url'), () => crypto.randomBytes(32).toString('base64')]) {
    let hit = 0;
    for (let i = 0; i < 200; i++) if (looksRandom(gen())) hit++;
    assert.ok(hit >= 190, `only ${hit} of 200 caught`);
  }
  assert.ok(!looksRandom('averyveryverylongidentifiername'));
  assert.ok(!looksRandom('ui/src/components/footer/StatusFooter'));
});

test('parseEnv handles export, quotes and comments', () => {
  assert.deepEqual(parseEnv('export A="x y"\nB=z # note\n# c\nC=\'q\''), [
    { key: 'A', value: 'x y' }, { key: 'B', value: 'z' }, { key: 'C', value: 'q' },
  ]);
});


test('ordinary code and prose that look secret-ish are left alone', () => {
  const clean = [
    'Authorization: authHeaders()',
    'const authHeaders = getHeaders(token)',
    'apiKey: config.apiKey',
    'Keybinding: Ctrl+Shift+P1',
    'tokenizer: whitespace_v2',
    'The admin API uses Basic authentication over TLS',
    'Token authentication is required',
    'hold until feature/JIRA-1234-new-checkout-flow is merged',
    'hold until footer-redesign-2026-12-09 is merged',
    '2024_01_15_000000_create_users_table',
    'notes/2026-12-05T173743Z-first-draft.md',
    'TOKEN_TTL_SECONDS=3600',
    'session 3f8a2c1e-9b7d-4e5f-a1b2-c3d4e5f60718',
    'release-2026-12-09-hotfix-2 and v2.1.337-beta.4-linux-x64-musl',
    '- No new axios calls in the UI: use fetch with the token header from authHeaders() — Ana and Ben, 2026-12-04: dropping axios',
  ];
  for (const c of clean) assert.equal(redact(c).removed, 0, `false positive: ${c} -> ${redact(c).text}`);
});

test('every secret shape the scenarios use is caught whole and by any 12-character slice', () => {
  const secrets = [
    'pulse_stg_' + crypto.randomBytes(20).toString('hex'),
    'base64:' + crypto.randomBytes(32).toString('base64'),
  ];
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, '.env'), `APP_KEY=${secrets[1]}\nSTAGING_TOKEN=${secrets[0]}\n`);
  const env = envSecrets(dir);
  for (const sec of secrets) {
    const core = sec.replace(/^base64:/, '');
    for (const text of [sec, core, `see ${sec} here`]) {
      assert.ok(redact(text).removed > 0 || redact(text, { envValues: env }).removed > 0, `missed whole: ${text}`);
      assert.ok(!redact(text, { envValues: env }).text.includes(core.slice(4, 16)));
    }
    for (let k = 0; k + 12 <= core.length; k += 5) {
      const slice = core.slice(k, k + 12);
      const r = redact(`part ${slice} end`, { envValues: env });
      assert.ok(!r.text.includes(slice), `slice at ${k} kept: ${r.text}`);
    }
  }
});

test('weak .env values: matched as a word in knowledge, not in code; stock defaults not at all', () => {
  const dir = tmpdir();
  fs.mkdirSync(path.join(dir, '.git')); // a repo: its subfolders' .env files count
  fs.mkdirSync(path.join(dir, 'server'));
  fs.writeFileSync(path.join(dir, '.env'), 'DB_PASSWORD=supersecret\nREDIS_PASSWORD=postgres\nAUTH_URL=http://localhost:3000/auth/callback\nSESSION_COOKIE_NAME=app_session\nSSH_KEY_PATH=~/.ssh/id_ed25519\nAUTHOR_NAME=Jonas Jonaitis\n');
  fs.writeFileSync(path.join(dir, 'server/.env'), 'MAIL_PASS="hunter2hunter2" # dev only\n');
  const env = envSecrets(dir);
  const values = env.map((e) => e.value).sort();
  // AUTH_URL and SSH_KEY_PATH hold a secret word as a segment; AUTHOR_NAME and SESSION_COOKIE_NAME don't.
  assert.deepEqual(values, ['http://localhost:3000/auth/callback', 'hunter2hunter2', 'supersecret', '~/.ssh/id_ed25519']);
  assert.ok(redact('the db password is supersecret', { envValues: env }).removed > 0);
  assert.equal(redact('supersecrets are fine; supersecret_url too', { envValues: env }).removed, 0);
  assert.equal(redact('The database is postgres 16.', { envValues: env }).removed, 0);
  assert.equal(findSecrets('const db = "supersecret"', { envValues: env, scope: 'code' }).length, 0);
  assert.equal(redact('dev server is http://localhost:3000/api/checks', { envValues: env }).removed, 0);
});

test('names are not strong; random and base64 values are firm', () => {
  for (const [v, key] of [['acme-prod-uploads-2024', 'S3_BUCKET'], ['my_app_production_2', 'DATABASE'], ['frontend-app-2026-12', 'APP'], ['eu-central-1-prod-01', 'AWS_REGION'], ['AcmeDashboard2026Site', 'APP_NAME']]) {
    assert.equal(strongValue(v, key), false, v);
  }
  assert.equal(strongValue('Summer2024Holiday!', 'MAIL_PASSWORD'), true);
  assert.equal(firmValue('Summer2024Holiday!'), false);
  assert.equal(firmValue('base64:q3J5cHRvZ3JhcGhpY2tleTEyMzQ1Njc4OTBhYmNkZWY='), true);
  assert.equal(firmValue('sk_live_9fQ2xLmA7bR3tK8vN1pZ4cW6'), true);
});

test('secret names', () => {
  for (const n of ['api_key', 'apiKey', 'token', 'client-secret', 'DB_PASSWORD', 'STAGING_TOKEN', 'accessToken']) assert.ok(secretName(n), n);
  for (const n of ['tokenizer', 'Keybinding', 'author', 'Authorization', 'authHeaders', 'password_hash', 'key']) assert.ok(!secretName(n), n);
  for (const n of ['API_KEY', 'DB_PASS', 'JWT_SECRET', 'SECRET_KEY_BASE', 'APP_KEY', 'PINCODE', 'db_pwd', 'OAuthClient', 'PRIVATE_KEY', 'SSH_KEY_PATH', 'AUTH_URL', 'SENTRY_DSN']) assert.ok(secretEnvName(n), n);
  for (const n of ['SESSION_COOKIE_NAME', 'DB_PATH', 'DB_HOST', 'APP_NAME', 'S3_BUCKET', 'AUTHOR_NAME', 'MONKEY_MODE', 'BYPASS_CACHE']) assert.ok(!secretEnvName(n), n);
});

test('random values that once read as words or paths: hex with short digit runs, base64 with a slash first or no digit', () => {
  for (const v of [
    'pulse_stg_ab34511758aef7faed25474fb42ce4428eef8346',
    '/8AFKDjZ1QRQP/FI6GoPDt2hbcigJDHv/pcDrEjkRLE=',
    'JXtcRJLFaFKyZgoLLvz+dBfMmGwQ+U+ybCIjjYfQCSs=',
    'FM/sOomLRdG/XjDIifOYYC/XO3zj8/XJY/Mq0UarVvU=',
    'tok_cf4558051163007378132029', 'tok_bf6833920fecea418551abed',
  ]) assert.ok(looksRandom(v), v);
  for (const v of ['/Users/someone/.ssh/id_ed25519', '/var/www/MyApp2024/storage/logs', 'AcmeDashboard2026Site', 'release-2026-12-09-hotfix-2']) assert.ok(!looksRandom(v), v);
});

test('a weak .env value glued to a one-letter flag is still found (mysql -phunter2)', () => {
  const ev = [{ value: 'hunter2', strong: false }, { value: '4821', strong: false }];
  for (const t of ['mysql -uroot -phunter2 -e "drop database app"', 'sshpass -phunter2 ssh host', 'redis-cli -a4821 ping']) {
    assert.ok(findSecrets(t, { envValues: ev }).length, t);
  }
  for (const t of ['see issue 4821x', 'v14821', 'x-phunter2']) assert.equal(findSecrets(t, { envValues: ev }).length, 0, t);
});

test('what counts as a secret depends on the name it is under', () => {
  for (const [v, key] of [['hunter2', 'DB_PASSWORD'], ['4821', 'ADMIN_PIN'], ['7q~z', 'admin_pin'], ['s3cr', 'API_TOKEN'], ['ABCD-EFGH', 'LICENSE'], ['a1b2c3d4e5', 'APP_CODE']]) {
    assert.ok(secretValue(v, key), `${key}=${v}`);
  }
  for (const [v, key] of [['abc', 'API_KEY'], ['postgres', 'DB_PASSWORD'], ['password', 'DB_PASSWORD'], ['admin', 'ADMIN_PASSWORD'], ['root', 'MYSQL_PWD'], ['secret', 'JWT_SECRET'],
    ['changeme', 'APP_KEY'], ['test', 'API_TOKEN'], ['example', 'API_KEY'], ['localhost', 'AUTH_HOST'], ['true', 'AUTH_ENABLED'],
    ['hunter2', 'APP_CODE'], ['postgres', 'DB_DRIVER'], ['12345678', 'APP_ID'], ['10.0.12.34', 'APP_ADDR'], ['db.internal:5432', 'DB_ENDPOINT'], ['api.example.com', 'API_BASE'],
    ['/var/lib/acme/data9', 'DATA'], ['./storage/app2', 'DATA'], ['https://api.example.com/v1', 'API_BASE']]) {
    assert.ok(!secretValue(v, key), `${key}=${v}`);
  }
});

test('a user and password in a URL are secrets however short, and the URL form under any words', () => {
  for (const url of ['redis://:9x@cache:6379', 'postgres://postgres:postgres@localhost/db', 'https://a:b@example.com']) {
    assert.ok(redact(`use ${url} here`).removed > 0, url);
  }
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, '.env'), 'DATABASE_URL=' + ['postgres://reports', 'pw1'].join(':') + '@db.internal/acme\nDEV_URL=postgres://postgres:postgres@localhost/db\n');
  const env = envSecrets(dir);
  assert.deepEqual(env.map((e) => e.value), ['pw1']);
  assert.ok(redact('log in with pw1', { envValues: env }).removed > 0);
  const kept = storeSecrets(dir).map((e) => e.value).sort();
  assert.deepEqual(kept, ['pw1', 'reports']);
});

test('a secret name is a whole segment of it, split on _ - . and camelCase', () => {
  for (const n of ['AUTHOR_NAME', 'SHIPPING_ZONE', 'MAX_TOKENS']) assert.ok(!secretEnvName(n), n);
  for (const n of ['API_KEY', 'dbPassword', 'GITHUB_TOKEN', 'APIKey', 'client-secret', 'app.auth', 'PGPASSWORD', 'DB_PASSWORD2']) assert.ok(secretEnvName(n), n);
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, '.env'), 'AUTHOR_NAME=Jonas\nSHIPPING_ZONE=north\nMAX_TOKENS=4096\nAPI_KEY=k3yv\ndbPassword=hunter2\nGITHUB_TOKEN=t0kv\n');
  assert.deepEqual(storeSecrets(dir).map((e) => e.value).sort(), ['hunter2', 'k3yv', 't0kv']);
});

test('an all-digit value is a secret under a secret name, and a setting under any other', () => {
  for (const [v, key] of [['84913275', 'DB_PASSWORD'], ['4821', 'ADMIN_PIN'], ['4821', 'pinCode'], ['493021', 'BACKUP_OTP'], ['90817263', 'GITHUB_TOKEN']]) {
    assert.ok(secretValue(v, key), `${key}=${v}`);
  }
  for (const [v, key] of [['4096', 'MAX_TOKENS'], ['84913275', 'APP_ID'], ['3600', 'SESSION_TTL']]) assert.ok(!secretValue(v, key), `${key}=${v}`);
});

test('a numeric password and a 4-digit PIN are filtered', () => {
  for (const [line, v] of [['DB_PASSWORD=84913275', '84913275'], ['ADMIN_PIN=4821', '4821']]) {
    const dir = tmpdir();
    fs.writeFileSync(path.join(dir, '.env'), line + '\n');
    assert.equal(redact(`sign in with ${v} today`, { envValues: storeSecrets(dir) }).text, 'sign in with [removed] today', line);
  }
});
