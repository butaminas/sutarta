// Ordinary page and document links against links that carry a secret. Every id here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { KEY_FORMATS, findSecrets, redact, redactDeep, envSecrets, splitGuesses } from '../../core/secrets.js';
import { Store, sweepLines } from '../../core/store.js';
import { sweptNotice } from '../../core/sweep.js';
import { REPO, tmpdir } from '../helpers.mjs';
import { KEYS, PREFIXES } from '../lib/keys.mjs';
import { fill } from '../lib/notes.mjs';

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
    `https://app.notion.com/p/${HEX}`, `https://app.notion.com/p/Launch-plan-${HEX}`, `https://app.notion.com/p/acme/${HEX}?v=${HEX}`, `https://app.notion.com/p/acme/Launch-plan-${HEX}#${HEX}`,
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
    [`https://app.example.com/invite/${SHA}`, SHA], [`https://join.slack.com/t/acme/shared_invite/zt-2ab3cd4ef-${RAND}`, RAND], [`https://www.notion.so/invite/${SHA}`, SHA], [`https://www.notion.so/invite/${HEX}`, HEX], [`https://app.notion.com/p/invite/${HEX}`, HEX], [`https://app.notion.com/invite/${HEX}`, HEX],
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
  for (const t of [`SESSION_COOKIE=${RAND}`, `"webhook-signature": "${RAND}"`, `salt: ${RAND}`, `The password for staging is ${RAND}`, `token: |\n${RAND}`, `deploy_key: >-\n  ${RAND}`, `api_key:\n    ${RAND}`, `x=1; ghp_${RAND}`, `Bearer ${RAND}`]) assert.ok(sure(t), t);
  for (const t of [`Board ${RAND}`, `The board is ${RAND}`, `\`${RAND}\``, `Build ${RAND} is broken`, `id: ${RAND}`, `The board id is ${RAND}`]) assert.deepEqual(splitGuesses(t).guesses, [{ line: 1, value: RAND }], t);
  assert.ok(sure(`Board ${RAND}`, { envValues: [{ value: RAND, strong: true }] }));
  // A link with a token in it is taken out as before, its id too: nothing to ask.
  const page = splitGuesses(`https://claude.ai/artifact/${UUID}?token=${RAND}`);
  assert.deepEqual([page.text, page.guesses], ['https://claude.[removed]?[removed]', []]);
});

// The filter as 0.3.5 had it, before the formats of keys were added.
async function before035() {
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  for (const f of ['secrets.js', 'walk.js', 'links.js']) fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', `v0.3.5:core/${f}`], { cwd: REPO }));
  return import(pathToFileURL(path.join(dir, 'secrets.js')).href);
}

test('no link 0.3.5 kept is cleaned, whatever key its title begins or ends like', async () => {
  const old = await before035();
  const title = /Launch-plan-2026|Launch-plan|Launch\+plan|Checkout|checkout-redesign|fix-the-footer-on-small-screens|(?<=\/)(?:acme|shop)(?=\/)/g;
  let kept = 0;
  for (const l of Object.values(KEPT).flat()) for (const m of ['', ...l.matchAll(title)]) for (const p of PREFIXES) {
    const put = (t) => (m ? l.slice(0, m.index) + t + l.slice(m.index + m[0].length) : l);
    // pypi-<id>, pypi-plan-<id>, my-pypi-<id>.
    for (const t of [put(p.replace(/[-_.~]$/, '')), put(`${p}plan`), put(`my-${p.replace(/[-_.~]$/, '')}`)]) {
      if (old.redact(t).text !== t) continue;
      kept++;
      assert.equal(redact(t).text, t);
      const r = splitGuesses(`- ${t}`);
      assert.deepEqual([r.removed, r.guesses], [0, []], t);
    }
  }
  assert.ok(kept > 5000, String(kept));
  for (const p of ['pypi', 'key', 'ico', 'my-key', 'primary-key', 'glrt', 'favicon-ico', 'tskey-auth-rotation']) for (const t of [`https://www.notion.so/${p}-${HEX}`, `https://www.notion.so/acme/${p}-${HEX}?pvs=4`, `https://acme.notion.site/${p}-${HEX}#${HEX}`]) assert.equal(redact(t).text, t);
});

test('a key in a page\'s place is still a key, and a name that only begins like one is none', () => {
  const all = KEYS.map((k, i) => fill(k, 100 + i).text);
  for (const re of KEY_FORMATS) assert.ok(all.some((k) => k.match(re)?.[0] === k), `a key for ${re}`);
  for (const k of all) {
    for (const t of [k, `Publish with ${k}, then stop.`, `KEY="${k}"`]) assert.deepEqual(findSecrets(t, { kinds: ['shape'] }).map((f) => t.slice(f.start, f.end)), [k], t);
    // In a link a key that happens to spell a word is found by its randomness instead. 32 digits after a title are the page's id.
    for (const t of [`https://x.example.com/${k}`, ...(/^(?:key|ico)-/.test(k) ? [] : [`https://www.notion.so/acme/${k}`])]) assert.ok(!redact(t).text.includes(k), t);
  }
  // Even where a document's id stands.
  const doc = `https://docs.google.com/document/d/${all.find((k) => /^npm_/.test(k))}/edit`;
  assert.deepEqual(findSecrets(doc).map((f) => f.kind), ['shape']);
  for (const p of PREFIXES) for (const id of [HEX, UUID, 'and-some-words-for-a-long-title', 'config_registry_url_of_the_shop']) {
    if (id === HEX && /^(?:key-|ico-|SK|dapi|shp.*_|dckr_oat_|pscale_oauth_|NRII-|sq0atp-|sk_prod_|whsec_)$/.test(p) || id === UUID && /^(?:pat-..1-|pscale_oauth_|sq0atp-)$/.test(p) || /^xoxe/.test(p)) continue; // the real shape; xox… is 0.3.5's
    assert.deepEqual(findSecrets(`${p}${id}`, { kinds: ['shape'] }), [], p + id);
  }
});

// Titles as people write them: dates, numbers, versions, mixed case.
const TITLES = ['Checkout-202612221530', 'Checkout-2026-12-22', '20261222-Checkout', 'Q4-Review-20261222-1530', 'iOS-App-v2', 'SHOP-1234567890', 'Launch-Plan-2026', 'ReleaseNotes2026Q4Final', '1234567890123', 'checkout_v12_FINAL_20261222', 'Untitled', 'A-b-C-1-2-3', 'Plan%20202612221530'];
const LETTERS = 'AbCdEfGhIjKlMnOpQrStUv';

test('a title with a date or numbers after a page id stays', () => {
  for (const id of [LETTERS, KEY, 'abcdefghijklmnopqrstuv', '1234567890123456789012']) for (const title of TITLES.filter((t) => !/Q4Final|checkout_v12/.test(t))) {
    for (const l of [`https://www.figma.com/design/${id}/${title}`, `https://www.figma.com/design/${id}/${title}?node-id=1-2`, `https://github.com/acme/shop/blob/${SHA}/docs/${title}.md`]) assert.equal(redact(`See ${l} today`).text, `See ${l} today`);
  }
  for (const title of ['Checkout-202612221530', 'Launch-Plan-2026', 'Q4-Review-20261222-1530']) assert.equal(redact(`https://www.notion.so/acme/${title}-${HEX}`).removed, 0, title);
});

// The filter as 0.3.2 had it.
async function before032() {
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  for (const f of ['secrets.js', 'walk.js']) fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', `v0.3.2:core/${f}`], { cwd: REPO }));
  return import(pathToFileURL(path.join(dir, 'secrets.js')).href);
}

// A second link touching the first, or in its query, is a link of its own: a code in it is still removed.
const CODE = '9d2e5f8b3c0e5174b6f9d8a20c3e7f51', CODE_ID = '7c1e4b92-5d3f-4a68-8e07-b29f6c5d1a34';
const SECOND = [`x.example.com/r?p=${CODE}`, `x.example.com/r?v=${CODE}`, `x.example.com/r?a=1&p=${CODE}`, `x.example.com/r#${CODE}`, `x.example.com/r#diff-${CODE}${CODE}`, `x.example.com/r?sid=${CODE_ID}`,
  'x.example.com/r?t=zY9xW8vU7tS6rQ5p-1', 'x.example.com/r?list=PLzY9xW8vU7tS6rQ5pO4nM3lK2jI1', `x.example.com/r/${CODE}`, `x.example.com/r/${CODE_ID}`];

test('a second link touching a known one is cleaned as 0.3.2 cleaned it', async () => {
  const before = await before032();
  const firsts = Object.entries(KEPT).filter(([k]) => k !== 'ids').flatMap(([, l]) => l);
  const kept = [];
  let n = 0;
  for (const first of firsts) for (const second of SECOND) {
    const joined = [
      ...['|', ')', ',', ']', '](', '),[b](', ';', '*', '}', '\\n'].flatMap((sep) => [`|${first}${sep}https://${second}|`, `|${first}${sep}${second}|`]),
      ...['?next=', '&next=', '#', '/', '', '?p=', '&v=', '&t=', '=', ':'].map((sep) => `${first}${sep}https://${second}`),
      `${first}?next=${second.replace(/#.*/, '')}`,
    ];
    for (const text of joined) {
      const from = text.lastIndexOf('x.example.com');
      const now = findSecrets(text);
      for (const w of before.findSecrets(text).filter((f) => f.end > from)) {
        n++;
        // All that 0.3.2 removed of the second link: the code in it, wherever its span began.
        const at = Math.max(w.start, text.search(/9d2e5f8b|7c1e4b92|zY9xW8vU|PLzY9xW8/));
        if (!now.some((f) => f.start <= at && f.end >= w.end)) kept.push(`${text} -> ${redact(text).text}`);
      }
    }
  }
  assert.ok(n > 5000, String(n));
  assert.deepEqual(kept.slice(0, 5), [], `${kept.length} of ${n}`);
});

test('a second link touching a known one: the code is gone', () => {
  for (const [first, second] of [
    [`https://www.notion.so/Plan-${HEX}`, `r?p=${CODE}`], [`https://www.notion.so/Plan-${HEX}`, `r?v=${CODE}`], [`https://www.notion.so/Plan-${HEX}`, `r#${CODE}`], [`https://www.notion.so/Plan-${HEX}?v=${HEX}`, `r?p=${CODE}`],
    [`https://www.loom.com/share/${HEX}`, `r?sid=${CODE_ID}`], [`https://www.figma.com/design/${KEY}/Checkout`, 'r?t=zY9xW8vU7tS6rQ5p-1'], ['https://www.youtube.com/watch?v=aB3dE5fG7hJ', 'r?list=PLzY9xW8vU7tS6rQ5pO4nM3lK2jI1'],
    [`https://github.com/acme/shop/commit/${SHA}`, `r#diff-${CODE}${CODE}`],
  ]) for (const sep of ['|', ')', ',', ']', '?next=', '&next=', '#']) {
    const text = `|${first}${sep}https://x.example.com/${second}|`, code = second.split(/[=#]/).pop();
    const r = redact(text);
    assert.ok(!r.text.includes(code), `${text} -> ${r.text}`);
  }
});

test('no link is cleaned more than 0.3.2 cleaned it, whatever its id and title look like', async () => {
  const before = await before032();
  let seed = 11;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const pick = (a) => a[rnd(a.length)];
  // The same link with another id: all letters, all digits, or mixed, as real ones may be.
  const other = (id) => { const mode = rnd(4); return id.replace(/[A-Za-z0-9]/g, (c, i) => {
    if (/^[0-9a-f-]+$/.test(id)) return mode === 0 ? pick('abcdef') : mode === 1 ? pick('0123456789') : pick('0123456789abcdef');
    if (i === 0 && /^[01]/.test(id)) return c;
    return mode === 0 ? pick('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ') : mode === 1 ? pick('0123456789') : mode === 2 ? pick('abcdefghijklmnopqrstuvwxyz0123456789') : pick('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  }); };
  const word = () => pick(['Checkout', 'plan', 'iOS', 'v2', 'Q4', 'API', 'x', 'FINAL', 'ReleaseNotes', '2026', '20261222', '202612221530', '1530', 'a1', 'B2C', '1.4.2', 'Launch%20Plan', RAND.slice(0, 1 + rnd(24))]);
  const title = () => Array.from({ length: 1 + rnd(5) }, word).join(pick(['-', '_', '', '/', '.', '+']));
  const links = [...Object.entries(KEPT).filter(([k]) => k !== 'ids').flatMap(([, l]) => l), ...Object.values(CLEANED).flat().map(([l]) => l), ...TRICKS.map(([l]) => l)];
  const worse = [];
  let n = 0;
  for (const link of links) for (let i = 0; i < 20; i++) {
    let l = i ? link.replace(/[A-Za-z0-9-]{20,}/g, (id) => (rnd(3) ? other(id) : id)) : link;
    const t = i % 3 ? title() : pick(TITLES);
    l = pick([l, `${l}/${t}`, `${l}-${t}`, `${l}?${pick(['q', 'node-id', 't', 'token'])}=${t}`, `${l}#${t}`, l.replace(/\/([^/]*)$/, `/${t}-$1`), l.replace(/\/([^/]*)$/, `/${t}/$1`)]);
    for (const text of [l, `[${t}](${l}), then ${t}`, `|${l}${pick(['|', ')', ',', ']', '?next=', '#', '&v='])}${pick(['', 'https://'])}${pick(SECOND)}|`, `|${l}${pick(['|', ',', ')'])}${pick(links)}|`]) {
      n++;
      const was = before.findSecrets(text);
      if (!findSecrets(text).every((f) => was.some((w) => w.start <= f.start && f.end <= w.end))) worse.push(`${text} -> ${redact(text).text} (0.3.2: ${before.redact(text).text})`);
    }
  }
  assert.ok(n > 4000);
  assert.deepEqual(worse.slice(0, 5), [], `${worse.length} of ${n}`);
});

test('a shared rule 0.3.2 kept with such a link can still be ended', () => {
  const s = new Store({ data: tmpdir(), project: { key: 'abcdef0123456789', root: '/x', git: true } });
  s.shared = true;
  const { meta } = s.write({ kind: 'hold', decided_by: ['Rasa'], said_at: '2026-12-04' }, 'Leave the design alone.');
  const body = `Leave https://www.figma.com/design/${LETTERS}/Checkout-202612221530 alone.`;
  fs.writeFileSync(s.memoryFile(meta.id), fs.readFileSync(s.memoryFile(meta.id), 'utf8').replace('Leave the design alone.', body));
  s.end(meta.id, { by: 'Rasa', why: 'done' });
  assert.equal(s.read(meta.id).body, body);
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
  fs.writeFileSync(file, `${page}\n- key ghp_${'aB3dE5fG7hJ9kL2mN4pQ6rS8'}\n- code ${RAND}\n- board ${RAND} by ghp_${'aB3dE5fG7hJ9kL2mN4pQ6rS8'}\n- pw is s3cretval\n`);
  const r = sweepLines(file, [{ value: 's3cretval', strong: false }]);
  assert.equal(fs.readFileSync(file, 'utf8').split('\n')[0], page);
  assert.deepEqual(r.lines, [2, 4, 5]);
  assert.deepEqual(r.kinds, [['shape'], ['shape'], ['env']]);
  // What only looks random stays, also on a line something was taken out of.
  assert.deepEqual(r.guesses, [{ line: 3, value: RAND }, { line: 4, value: RAND }]);
  assert.equal(fs.readFileSync(file, 'utf8').split('\n')[3], `- board ${RAND} by [removed]`);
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

test('of two links that touch, only the one that lets someone in is sure to hold a secret', () => {
  const door = [`https://hooks.slack.com/services/T04AB12CD/B05EF34GH/${RAND}`, `https://hook.eu1.make.com/${RAND}xyz12345`, `https://discord.com/api/webhooks/123456789012345678/${RAND}${RAND}x1`];
  const other = `https://x.example.com/r/${CODE}`;
  const kinds = (text) => findSecrets(text).map((f) => f.kind);
  for (const d of door) for (const sep of ['|', ')', ',', ']', '),[b](', ';']) {
    assert.deepEqual(kinds(`|${d}${sep}${other}|`), ['link', 'random'], `${d}${sep}${other}`);
    assert.deepEqual(kinds(`|${other}${sep}${d}|`), ['random', 'link'], `${other}${sep}${d}`);
    assert.deepEqual(kinds(`|https://www.notion.so/Plan-${HEX}${sep}${d}|`), ['link'], d);
  }
  // In a query: with the link around it, and on its own.
  for (const d of door) assert.deepEqual(kinds(`https://x.example.com/r?next=${d}`), ['link'], d);
  assert.deepEqual(kinds(`https://x.example.com/reset?next=${other}`), ['link']);
});
