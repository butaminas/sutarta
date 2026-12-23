// Taking secrets out of a file (core/store.js, sweepLines), and how a string that only looks random is known
// again (core/guess.js). That it happens after a tool call, and what is said, is in tests/contract/secrets.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Store, sweepLines } from '../../core/store.js';
import { marksIn } from '../../core/guess.js';
import { tmpdir } from '../helpers.mjs';

const RAND = 'aB3dE5fG7hJ9kL2mN4pQ6rS8';

test('a secret goes from the file, also when what tells it stands on another line', () => {
  const file = path.join(tmpdir(), 'NOTES.md');
  const key = (kind) => [`-----BEGIN ${kind}-----`, 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7', 'Vb3kT9xQ2mZ7pL4wR8sY1nH6cD5gJ0fA+uE/iO3tK2vB9qX4zM7N', `-----END ${kind}-----`].join('\n');
  for (const [text, gone] of [
    [key('PRIVATE KEY'), 'Vb3kT9xQ2mZ7pL4w'], [key('PGP PRIVATE KEY BLOCK'), 'Vb3kT9xQ2mZ7pL4w'], ['- https://dev:s3cretPass9@git.example.com/a.git', 's3cretPass9'], [`- Authorization: Bearer ${RAND}`, RAND], [`- token:\n  ${RAND}`, RAND],
    [`- WEBHOOK_SIGNATURE=${RAND}`, RAND], [`- https://app.example.com/reset-password/${RAND}`, RAND], [`| Service | API key |\n|---|---|\n| Maps | ${RAND} |`, RAND], [`API key:\n\n\`\`\`\n${RAND}\n\`\`\``, RAND],
  ]) {
    fs.writeFileSync(file, `# Notes\n\n${text}\n`);
    const r = sweepLines(file, []);
    assert.ok(r.removed && !r.guesses.length, text);
    assert.ok(!fs.readFileSync(file, 'utf8').includes(gone), text);
    assert.ok(fs.readFileSync(file, 'utf8').startsWith('# Notes\n'), text);
  }
});

test('one string is one, wherever it stands', () => {
  const store = new Store({ data: tmpdir(), project: { key: 'abcdef0123456789', root: '/x', git: true } });
  const [mark, ...more] = marksIn(store, `- The board is ${RAND}`);
  assert.ok(mark && !more.length);
  for (const text of [`- https://x.example.com/s/${RAND}`, `- https://y.example.com/view/${RAND}/more`, `- files are in ./shared/${RAND}`, `- also shop-${RAND}-staging`]) assert.deepEqual(marksIn(store, text), [mark], text);
});
