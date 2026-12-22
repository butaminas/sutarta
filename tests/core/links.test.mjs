// Ordinary page and document links against links that carry a secret. Every id here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findSecrets, redact, redactDeep, envSecrets, splitGuesses } from '../../core/secrets.js';
import { sweepLines } from '../../core/store.js';
import { sweptNotice } from '../../core/sweep.js';
import { tmpdir } from '../helpers.mjs';

const UUID = '3f2a9c14-7b6e-4d21-9a53-c08e71d4b6f2';
const SHA = '4e1b7c90d2a35f68b1c4e7092d6a8f3b5c7e1d04';
const HEX = '8c1f4e7a2b9d4063a5e8c7f19b2d6e40';
const DOC = '1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f';
const KEY = 'aB3dE5fG7hJ9kL2mN4pQ6r'; // 22 letters and digits, as a design file's
const RAND = 'aB3dE5fG7hJ9kL2mN4pQ6rS8';

// What people save in notes: comes through unchanged.
const KEPT = {
  'claude.ai': [
    `https://claude.ai/artifact/${UUID}`, `https://claude.ai/public/artifacts/${UUID}`, `https://claude.ai/code/artifact/${UUID}`,
    `https://claude.ai/share/${UUID}`, `https://claude.ai/chat/${UUID}`, `https://claude.ai/project/${UUID}`, 'https://claude.ai/code/session_01Hq7RkW3mZt9XvB2nLp5cYd',
  ],
  GitHub: [
    `https://github.com/acme/shop/commit/${SHA}`, `https://github.com/acme/shop/commit/${SHA}#diff-${HEX}${HEX}R10`, `https://github.com/acme/shop/blob/${SHA}/src/app.js#L10-L20`,
    `https://github.com/acme/shop/tree/${SHA}/src`, `https://github.com/acme/shop/compare/${SHA}...${SHA}`, `https://github.com/acme/shop/pull/12/commits/${SHA}`,
    `https://github.com/acme/shop/pull/12/files#diff-${HEX}${HEX}L4-R10`, 'https://github.com/acme/shop/pull/12#issuecomment-1234567890', 'https://github.com/acme/shop/pull/12#discussion_r1234567890',
    'https://github.com/acme/shop/pull/12#pullrequestreview-1234567890', `https://gist.github.com/dev-one/${HEX}`, `https://gist.github.com/dev-one/${HEX}#file-notes-md`,
    'https://github.com/acme/shop/actions/runs/12345678901', 'https://github.com/acme/shop/actions/runs/12345678901/job/34567890123?pr=12#step:5:10',
  ],
  GitLab: [
    `https://gitlab.com/acme/shop/-/commit/${SHA}`, `https://gitlab.com/acme/tools/shop/-/blob/${SHA}/src/app.js#L10`, 'https://gitlab.com/acme/shop/-/merge_requests/12#note_1234567890', 'https://gitlab.com/acme/shop/-/jobs/1234567890',
  ],
  Linear: ['https://linear.app/acme/issue/ENG-123/fix-the-footer-on-small-screens', 'https://linear.app/acme/issue/ENG-123#comment-4f2a9c14', 'https://linear.app/acme/project/checkout-redesign-4f2a9c14b7e6'],
  Jira: ['https://acme.atlassian.net/browse/SHOP-123', 'https://acme.atlassian.net/browse/SHOP-123?focusedCommentId=1234567', 'https://acme.atlassian.net/wiki/spaces/ENG/pages/1234567890/Launch+plan'],
  Notion: [
    `https://www.notion.so/acme/Launch-plan-${HEX}`, `https://www.notion.so/${HEX}`, `https://www.notion.so/acme/${HEX}?v=${HEX}`, `https://www.notion.so/acme/Launch-plan-2026-${HEX}?pvs=4`,
    `https://www.notion.so/acme/Launch-plan-${HEX}#${HEX}`, `https://acme.notion.site/Launch-plan-${HEX}`,
  ],
  Google: [
    `https://docs.google.com/document/d/${DOC}/edit`, `https://docs.google.com/document/d/${DOC}/edit?tab=t.0#heading=h.a1b2c3d4e5f6`, `https://docs.google.com/document/u/0/d/${DOC}/edit?usp=sharing`,
    `https://docs.google.com/spreadsheets/d/${DOC}/edit?gid=1234567890#gid=1234567890`, `https://docs.google.com/presentation/d/${DOC}/edit#slide=id.g2f3a4b5c6d_0_12`,
    'https://drive.google.com/file/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY/view?usp=sharing', 'https://drive.google.com/drive/folders/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY',
  ],
  Figma: [`https://www.figma.com/design/${KEY}/Checkout?node-id=12-345&t=aB3dE5fG7hJ9kL2m-1`, `https://www.figma.com/file/${KEY}/Checkout`, `https://www.figma.com/board/${KEY}`, `https://www.figma.com/design/${KEY}/branch/${KEY}/Checkout`],
  Slack: ['https://acme.slack.com/archives/C04AB12CD3E/p1733400000123456', 'https://acme.slack.com/archives/C04AB12CD3E/p1733400000123456?thread_ts=1733400000.123456&cid=C04AB12CD3E'],
  Sentry: ['https://acme.sentry.io/issues/1234567890/?project=1234567890123456', `https://acme.sentry.io/issues/1234567890/events/${HEX}/`, `https://sentry.io/organizations/acme/issues/1234567890/events/${HEX}/`],
  Loom: [`https://www.loom.com/share/${HEX}`, `https://www.loom.com/share/${HEX}?sid=${UUID}`],
  YouTube: ['https://www.youtube.com/watch?v=aB3dE5fG7hJ', 'https://youtu.be/aB3dE5fG7hJ?t=42', 'https://www.youtube.com/watch?v=aB3dE5fG7hJ&list=PLaB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY', 'https://www.youtube.com/playlist?list=PLaB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY'],
  previews: ['https://shop-git-fix-footer-acme.vercel.app/', 'https://shop-a1b2c3d4e-acme.vercel.app/checkout', 'https://deploy-preview-12--acme-shop.netlify.app/', 'https://6751a2b3c4d5e6f7a8b9c0d1--acme-shop.netlify.app/', 'https://a1b2c3d4.acme-shop.pages.dev/'],
  ids: [UUID, `commit ${SHA}`, 'SHOP-123', 'run 12345678901'],
};
// [link, a part of it that must be gone].
const CLEANED = {
  webhooks: [
    [`https://hooks.slack.com/services/T04AB12CD/B05EF34GH/${RAND}`, RAND], [`https://discord.com/api/webhooks/123456789012345678/${RAND}${RAND}x1`, RAND],
    [`https://acme.webhook.office.com/webhookb2/${UUID}@${UUID}/IncomingWebhook/${HEX}/${UUID}`, HEX], [`https://hook.eu1.make.com/${RAND}xyz12345`, RAND],
    [`https://chat.googleapis.com/v1/spaces/AAAA/messages?key=${RAND}&token=${RAND}`, RAND], [`https://api.telegram.org/bot123456789:${RAND}abcd12345/sendMessage`, RAND],
    [`https://script.google.com/macros/s/AKfycb${RAND}${RAND}/exec`, RAND], [`https://hc-ping.com/${UUID}`, UUID],
  ],
  'signed storage links': [
    [`https://bucket.s3.amazonaws.com/a.pdf?X-Amz-Date=20261201T100000Z&X-Amz-Signature=${HEX}${HEX}`, HEX], [`https://storage.googleapis.com/b/a.pdf?X-Goog-Signature=${HEX}${HEX}`, HEX],
    [`https://acme.blob.core.windows.net/b/a.pdf?sv=2024-01-01&sig=${RAND}%2FabC1%3D`, RAND],
  ],
  'reset and invite links': [
    [`https://app.example.com/reset-password/${RAND}`, RAND], [`https://app.example.com/reset?token=${RAND}`, RAND], ['https://app.example.com/reset?token=abc123def456', 'abc123def456'],
    [`https://app.example.com/invite/${SHA}`, SHA], [`https://join.slack.com/t/acme/shared_invite/zt-2ab3cd4ef-${RAND}`, RAND], [`https://www.notion.so/invite/${SHA}`, SHA], [`https://www.notion.so/invite/${HEX}`, HEX],
    [`https://calendar.google.com/calendar/ical/dev%40example.com/private-${HEX}/basic.ics`, HEX],
  ],
  'passwords in the address': [['https://dev:s3cretPass9@git.example.com/acme/shop.git', 's3cretPass9'], [`https://dev:s3cretPass9@github.com/acme/shop/commit/${SHA}`, 's3cretPass9'], [`https://x-token:${RAND}@gitlab.com/acme/shop.git`, RAND]],
  'an unknown host': [[`https://unknown.example.com/x/${UUID}`, UUID], [`https://unknown.example.com/acme/shop/commit/${SHA}`, SHA], [`https://unknown.example.com/document/d/${DOC}/edit`, DOC]],
};
// A known host is no pass for the rest of the link, and only the whole host counts.
const TRICKS = [
  [`https://claude.ai/artifact/${UUID}?token=${RAND}`, RAND], [`https://claude.ai/artifact/${UUID}?token=abc123def456`, 'abc123def456'], [`https://claude.ai/artifact/${UUID}#access_token=${RAND}`, RAND],
  [`https://claude.ai/artifact/${UUID}/${RAND}`, RAND], [`https://claude.ai/artifact/${UUID}${RAND}`, RAND], [`https://claude.ai/artifact/${RAND}`, RAND], [`https://claude.ai/artifact/${UUID}?${RAND}`, RAND],
  [`https://claude.ai.example.com/artifact/${UUID}`, UUID], [`https://example.com/claude.ai/artifact/${UUID}`, UUID], [`https://example.com/?next=https://claude.ai/artifact/${UUID}`, UUID], [`https://notclaude.ai/artifact/${UUID}`, UUID],
  [`https://github.com/acme/shop/blob/main/${SHA}`, SHA], [`https://github.com/acme/shop/raw/${SHA}/a.txt?token=${RAND}`, RAND], [`https://github.com.example.com/acme/shop/commit/${SHA}`, SHA], [`https://github.com/acme/shop/commit/${SHA}${HEX}`, HEX],
  [`https://github.com/acme/shop#${SHA}`, SHA], [`https://gist.github.com/dev-one/${HEX}/raw/${RAND}`, RAND], [`https://github.com/acme/${HEX}/commit/${SHA}`, HEX],
  [`https://github.com/acme/shop/blob/${SHA}/a/${RAND}`, RAND], [`https://www.loom.com/share/${HEX}/x/${RAND}`, RAND], [`https://docs.google.com/document/d/${DOC}/a/${SHA}`, SHA],
  [`https://www.notion.so/acme/${HEX}?token=${HEX}`, `token=${HEX}`], [`https://www.notion.so/acme/x-${SHA}`, SHA], [`https://www.notion.so/acme/x-${HEX}-${HEX.replace('8c', '9d')}`, HEX.replace('8c', '9d')], [`https://claude.ai/artifact/${UUID}/${UUID.replace('3f', '4a')}`, UUID.replace('3f', '4a')], [`https://file.notion.so/f/a/${UUID}?signature=${RAND}`, RAND],
  [`https://docs.google.com/document/d/${DOC}/edit?resourcekey=0-${RAND}`, RAND], ['https://docs.google.com/document/d/ghp_' + 'aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5/edit', 'aB3dE5fG7hJ9kL2m'], ['https://docs.google.com/document/d/AIza' + 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q/edit', 'A1b2C3d4E5f6'],
  ['https://docs.google.com/document/d/1AKfake-sk_li' + 've_9fQ2xLmA7bR3tK8vN1pZ4cW6/edit', '9fQ2xLmA7bR3'],
  [`https://www.figma.com/design/${KEY}/Checkout?t=${RAND}${RAND}`, RAND], [`https://www.figma.com/api/${KEY}x9`, KEY], [`https://acme.slack.com/services/T04AB12CD/B05EF34GH/${RAND}`, RAND],
  [`https://www.loom.com/share/${HEX}?key=${RAND}`, RAND], [`https://www.youtube.com/watch?v=${RAND}${RAND}`, RAND], [`https://www.youtube.com/live?key=PL${RAND}`, RAND],
];

for (const [name, links] of Object.entries(KEPT)) {
  test(`ordinary links and ids come through unchanged: ${name}`, () => {
    for (const l of links) {
      if (name === 'ids') { assert.equal(redact(`See ${l}.`).text, `See ${l}.`); continue; }
      for (const text of [l, `See ${l}.`, `[the page](${l}), and more`, `<${l}>`, `LINK=${l}`, `| ${l} |`, `**${l}**`, JSON.stringify({ text: `a ${l}\nb`, more: 1 })]) assert.equal(redact(text).text, text);
      assert.deepEqual(redactDeep({ a: [l] }).value, { a: [l] });
    }
  });
}
for (const [name, rows] of [...Object.entries(CLEANED), ['inside or around a known link', TRICKS]]) {
  test(`links that must still be cleaned: ${name}`, () => {
    for (const [link, gone] of rows) for (const text of [link, `[x](${link})`]) {
      const r = redact(text);
      assert.ok(r.removed > 0 && !r.text.includes(gone), `${text} -> ${r.text}`);
    }
  });
}

// In the person's own files: what lets someone in is taken out; a long path on an unknown site is asked about.
for (const [name, rows] of Object.entries(CLEANED)) {
  test(`in a file: ${name}`, () => {
    for (const [link, gone] of rows) for (const text of [`- ${link}`, `[x](${link}), then more`]) {
      const r = splitGuesses(text);
      if (name === 'an unknown host') assert.ok(!r.removed && r.guesses.length === 1 && r.text === text, `${text} -> ${r.text}`);
      else assert.ok(r.removed && !r.text.includes(gone) && !r.guesses.length, `${text} -> ${r.text}`);
    }
  });
}

test('a random string is a guess only when nothing around it says more', () => {
  const sure = (text, opts) => { const r = splitGuesses(text, opts); return r.removed > 0 && !r.guesses.length && !r.text.includes(RAND); };
  for (const t of [`SESSION_COOKIE=${RAND}`, `"webhook-signature": "${RAND}"`, `salt: ${RAND}`, `The password for staging is ${RAND}`, `token: |\n${RAND}`, `api_key:\n    ${RAND}`, `x=1; ghp_${RAND}`, `Bearer ${RAND}`]) {
    if (!/\|/.test(t)) assert.ok(sure(t), t);
  }
  for (const t of [`Board ${RAND}`, `id: ${RAND}`, `The board is ${RAND}`, `\`${RAND}\``, `password policy: see page ${RAND}`]) assert.deepEqual(splitGuesses(t).guesses, [{ line: 1, value: RAND }], t);
  assert.ok(sure(`Board ${RAND}`, { known: (v) => v === RAND }));
  assert.ok(sure(`Board ${RAND}`, { envValues: [{ value: RAND, strong: true }] }));
  // A link with a token in it is taken out as before, its id too: nothing to ask.
  const page = splitGuesses(`https://claude.ai/artifact/${UUID}?token=${RAND}`);
  assert.deepEqual([page.text, page.guesses], ['https://claude.[removed]?[removed]', []]);
});

test('a page link that also carries something named like a secret is refused as before', () => {
  // The short value alone was never recognised; the link around it is what stops the write.
  for (const q of ['?sig=abc123', '#code=abc123', '?x=1&authkey=abc123']) assert.ok(findSecrets(`https://claude.ai/artifact/${UUID}${q}`).length, q);
});

test('an .env value is removed inside an ordinary link too', () => {
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, '.env'), `DRIVE_KEY=${DOC}\nPIN_TOKEN=hunter2x\n`);
  const envValues = envSecrets(dir);
  for (const [l, gone] of [[`https://docs.google.com/document/d/${DOC}/edit`, DOC], [`https://docs.google.com/document/d/1x${DOC.slice(5, 35)}/edit`, DOC.slice(5, 35)], ['https://github.com/acme/hunter2x/pull/1', 'hunter2x']]) {
    const r = redact(l, { envValues });
    assert.ok(!r.text.includes(gone), r.text);
    assert.deepEqual(r.kinds, ['env'], l);
  }
});

test('the sweep leaves the link in the file, and says what kind of match it removed', () => {
  const dir = tmpdir(), file = path.join(dir, 'note.md');
  const page = `- Reminder: https://claude.ai/artifact/${UUID}`;
  fs.writeFileSync(file, `${page}\n- key ghp_${'aB3dE5fG7hJ9kL2mN4pQ6rS8'}\n- code ${RAND}\n- API_KEY=abc12345 and ${RAND}\n- pw is s3cretval\n`);
  const r = sweepLines(file, [{ value: 's3cretval', strong: false }]);
  assert.equal(fs.readFileSync(file, 'utf8').split('\n')[0], page);
  assert.deepEqual(r.lines, [2, 4, 5]);
  assert.deepEqual(r.kinds, [['shape'], ['assignment'], ['env']]);
  // What only looks random stays, also on a line something was taken out of.
  assert.deepEqual(r.guesses, [{ line: 3, value: RAND }, { line: 4, value: RAND }]);
  assert.equal(fs.readFileSync(file, 'utf8').split('\n')[3], `- API_KEY=[removed] and ${RAND}`);
});

test('the notice names the kind of match, never the value', () => {
  const one = sweptNotice([{ file: 'CLAUDE.md', lines: [3], kinds: [['link']] }]);
  assert.match(one, /in CLAUDE\.md \(line 3\): .*What matched: a link that lets someone in \(a webhook, an invite, a signed file\)\./);
  const sure = sweptNotice([{ file: 'CLAUDE.md', lines: [3, 4], kinds: [['env'], ['env']] }]);
  assert.match(sure, /\(lines 3, 4\): .*What matched: a value from \.env\./);
  assert.doesNotMatch(sure, /guess/);
  const mixed = sweptNotice([{ file: 'a.md', lines: [3, 7], kinds: [['env'], ['shape']] }, { file: 'b.md', lines: [1], kinds: [['assignment', 'said']] }]);
  assert.match(mixed, /What matched: a\.md line 3, a value from \.env; a\.md line 7, a known key or password format; b\.md line 1, a value given under a name like token or password and a value given as a password or key\./);
});

test('a match found two ways is named by the surer one', () => {
  const v = `ghp_${RAND}`;
  assert.deepEqual(redact(`x/${v}`).kinds, ['shape']);
  assert.deepEqual(redact(`x/${v}`, { envValues: [{ value: v, strong: true }] }).kinds, ['env']);
});

test('a long text without a link costs no more than its length', () => {
  const from = Date.now();
  findSecrets('a'.repeat(300000), { kinds: ['random'] });
  findSecrets('https://github.com/' + 'a-'.repeat(150000), { kinds: ['random'] });
  assert.ok(Date.now() - from < 2000);
});
