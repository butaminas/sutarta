// Random-looking strings in the person's own files, by what stands around them: secrets go, ids stay without a
// question, the rest is asked about. Every string is made here, so none that a scanner knows stands in the repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitGuesses, looksRandom, randomPart, findSecrets } from '../../core/secrets.js';
import { NOTES, count, maker } from '../lib/notes.mjs';

const make = maker(4242);
/** A string the filter finds random: one in some dozens of made ones reads like words. */
const rand = (type = 'alnum', n = 32) => { for (;;) { const v = make(type, n); if (looksRandom(v)) return v; } };
const run = (text) => splitGuesses(`# Shop\n\n${text}\n`);
const gone = (text, v) => { const r = run(text); assert.ok(r.removed && !r.text.includes(v), `${text}\n -> ${r.text}`); };
const plain = (text) => { const r = run(text); assert.deepEqual([r.removed, r.guesses], [0, []], `${text}\n -> ${r.text}`); };
const asks = (text) => { const r = run(text); assert.ok(!r.removed && r.guesses.length, text); };

test('a hundred notes: how many questions, ids taken out, and secrets left without a word', () => {
  const { which, ...n } = count(NOTES);
  const show = `${JSON.stringify(n)}\n${Object.entries(which).map(([k, s]) => `${k}:\n  ${[...s].join('\n  ')}`).join('\n')}`;
  assert.equal(n.ordinary + n.secrets, 100);
  // Before the surroundings were read: 37 questions, 1 taken out, 14 secrets taken out.
  assert.ok(n.questions <= 15 && n.wronglyRemoved <= 3 && n.removed >= 42, show);
  // The few missed are strings of 20 that happen to read like words, as in 0.3.2.
  assert.ok(n.missed <= 1, show);
});

test('a string called a secret is taken out, however the label is written', () => {
  for (const name of ['API key', 'token', 'Password', 'client secret', 'signing key', 'credentials', 'refresh token', 'deploy key']) {
    const v = rand(), dash = name.replace(' ', '-').toLowerCase(), snake = name.replace(' ', '_').toLowerCase();
    for (const t of [
      `- **${name}:** ${v}`, `- **${name}**: ${v}`, `- **${name}:** \`${v}\``, `- ${name} — ${v}`, `- ${name} → ${v}`, `- ${name} for staging: ${v}`, `- ${name} (staging): ${v}`, `- the ${name} for the build is ${v}`,
      `- ${v} is the ${name}`, `- ${v} (${name}, staging)`, `| Service | ${name} |\n|---|---|\n| Maps | ${v} |`, `Service | ${name}\n--- | ---\nMaps | ${v}`, `| ${name} | ${v} |`,
      `${name}:\n\n\`\`\`\n${v}\n\`\`\``, `${name}:\n- web: ${v}`, `## ${name}\n\n- web: ${v}`, `**${name}**\n\n${v}`, `The ${name} is\n${v}`, `\`\`\`yaml\n${snake}:\n  web: ${v}\n\`\`\``, `\`\`\`sh\n# ${name}\nexport MAPS=${v}\n\`\`\``,
      `run it with --${dash} ${v}`, `run it with --${dash}=${v}`, `${snake} := "${v}"`, `:${snake} => '${v}'`, `<${dash}>${v}</${dash}>`, `<add key="${dash}" value="${v}" />`, `{ "${snake}": "${v}" }`,
    ]) gone(t, v);
  }
  const v = rand();
  gone(`authorization: bearer ${v}`, v);
});

test('named or placed as an id, or a hash named as one: no question; called a secret as well: asked', () => {
  const sha = rand('hex', 40), id = rand('alnum', 24), hex = rand('hex', 32), uuid = make('uuid');
  for (const t of [`Fixed in commit ${sha}`, `SHA-256: ${rand('hex', 64)}`, `uses: acme/x@${sha}`, `The deployment id is ${id}`, `| Build ID |\n|---|\n| ${id} |`, `{ "boardId": "${id}" }`, `BUILD_ID=${id}`, `web-${uuid}-prod`,
    `https://ci.example.com/builds/${id}`, `https://x.example.com/view?boardId=${id}`, `public/media/${hex}.png`, `backup-${hex}.sql.gz`, `s3://acme/exports/${hex}/orders.csv`]) plain(t);
  for (const t of [id, `Maps: ${id}`, `The board is ${id}`, `Since ${sha}`, 'Maps: L6dVAXf+fua4UPJZJdo7oQUnGw' + 'cPx/wuc/l5TvVhG0qe', `Project id 7: ${id}`, `https://x.example.com/v3/${hex}`, `https://x.example.com/key/${id}`, `https://x.example.com/s/${id}`, `https://x.example.com/view?q=${id}`,
    `The token refresh was fixed, checksum ${sha.slice(0, 32)}`, `See the token page, https://x.example.com/projects/${id}`, `The password hash is ${hex}`, `## API keys\n\n- web id: ${id}`]) asks(t);
  for (const t of [`build token: ${id}`, `token for project id 7: ${id}`, `the key (id 4) is ${id}`, `web-${uuid}-token`]) gone(t, t.includes(id) ? id : uuid);
});

test('one id is one string: alone, in links and paths, with a suffix', () => {
  for (const id of [rand('alnum', 24), rand('hex', 32), rand('lower', 25)]) {
    for (const t of [id, `shop-${id}`, `${id}-prod`, `shop-web-${id}-v2`, `https://x.example.com/s/${id}`, `https://y.example.com/a/b/${id}/edit`, `builds/out/${id}/index.html`, `/srv/data/${id}`, `BOARD=${id}`]) {
      const f = findSecrets(t, { kinds: ['random'] });
      if (f.length) assert.equal(randomPart(t.slice(f[0].start, f[0].end)), id, t);
    }
  }
  const spread = 'aB3dE5-' + 'fG7hJ9_' + 'kL2mN4-pQ6rS8';
  assert.equal(randomPart(`shop-${spread}`), randomPart(spread));
});

test('the prefixes services give their keys are certain, with nothing said about them', () => {
  const keys = [
    ['npm_', 'alnum', 36], ['SG.', 'alnum', 22, '.', 43], ['hf_', 'alnum', 34], ['whsec_', 'alnum', 32], ['shpat_', 'hex', 32], ['shpss_', 'hex', 32], ['GOCSPX-', 'base64url', 28], ['pypi-', 'base64url', 100], ['dckr_pat_', 'base64url', 27], ['lin_api_', 'alnum', 40], ['hvs.', 'base64url', 90],
    ['ASIA', 'upper', 16], ['glrt-', 'base64url', 20], ['dop_v1_', 'hex', 64], ['rubygems_', 'hex', 48], ['sntryu_', 'hex', 64], ['glsa_', 'alnum', 32, '_', 8], ['pscale_tkn_', 'alnum', 43], ['sbp_', 'hex', 40], ['pul-', 'hex', 40], ['tskey-auth-', 'alnum', 30], ['dapi', 'hex', 32], ['dp.st.', 'alnum', 40],
    ['NRAK-', 'upper', 27], ['phx_', 'alnum', 43], ['key-', 'hex', 32], ['re_', 'alnum', 8, '_', 24], ['xapp-1-', 'upper', 40], ['SK', 'hex', 32], ['sq0csp-', 'base64url', 43], ['ntn_', 'alnum', 46], ['figd_', 'base64url', 40], ['pat-na1-', 'uuid', 0], ['ATATT3x', 'base64url', 60], ['PMAK-', 'hex', 59],
    ['gsk_', 'alnum', 52], ['r8_', 'alnum', 37], ['xai-', 'alnum', 80], ['pplx-', 'alnum', 48], ['AGE-SECRET-KEY-1', 'upper', 58], ['ops_eyJ', 'alnum', 200], ['sgp_', 'hex', 40], ['CLOJARS_', 'lower', 60],
  ];
  for (const [prefix, type, n, dot, more] of keys) {
    const v = prefix + make(type, n) + (dot ? dot + make('alnum', more) : '');
    const r = run(`- Publish with ${v} from now on`);
    assert.deepEqual([r.text.includes('- Publish with [removed] from now on'), r.kinds], [true, [['shape']]], `${prefix} -> ${r.text}`);
  }
  // Names that only begin like one.
  plain('- `npm_config_registry`, `hf_hub_download_model_files`, `re_export_all_the_modules_now`, `key-value-store-for-sessions`');
});
