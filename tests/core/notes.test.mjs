// Random-looking strings in the person's own files, by what stands around them: what is called a secret goes, the
// rest stays and is left to the agent to judge. Every string is made here, so none that a scanner knows stands in the repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { REPO, tmpdir } from '../helpers.mjs';
import { KEY_FORMATS, splitGuesses, looksRandom, randomPart, findSecrets } from '../../core/secrets.js';
import { NOTES, count, maker, fill } from '../lib/notes.mjs';
import { KEYS } from '../lib/keys.mjs';

const make = maker(4242);
/** A string the filter finds random: one in some dozens of made ones reads like words. */
const rand = (type = 'alnum', n = 32) => { for (;;) { const v = make(type, n); if (looksRandom(v)) return v; } };
const run = (text) => splitGuesses(`# Shop\n\n${text}\n`);
const gone = (text, v) => { const r = run(text); assert.ok(r.removed && !r.text.includes(v), `${text}\n -> ${r.text}`); };
const plain = (text) => { const r = run(text); assert.deepEqual([r.removed, r.guesses], [0, []], `${text}\n -> ${r.text}`); };
const asks = (text) => { const r = run(text); assert.ok(!r.removed && r.guesses.length, text); };

test('a hundred notes: what is certain is taken out, and no secret is left without the agent being told', () => {
  const { which, ...n } = count(NOTES);
  const show = `${JSON.stringify(n)}\n${Object.entries(which).map(([k, s]) => `${k}:\n  ${[...s].join('\n  ')}`).join('\n')}`;
  assert.equal(n.ordinary + n.secrets, 100);
  assert.ok(n.removed >= 42, show);
  // Of the ordinary ones, only those with a secret word beside the string.
  assert.ok(n.wronglyRemoved <= 3, show);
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

test('a label counts however it is glued to the string', () => {
  const v = rand('alnum', 36), cut = `${rand('alnum', 24)}/${make('alnum', 15)}`;
  for (const t of [`//npm.acme.example/:_authToken=${v}`, `<SecretAccessKey>${v}</SecretAccessKey>`, `<add path="a/b" password="${v}"/>`, `x.example.com/a|token|${v}`]) gone(t, v);
  gone(`<SecretAccessKey>${cut}</SecretAccessKey>`, cut);
});

test('a label counts whichever secret word it uses', () => {
  const v = rand('alnum', 36);
  for (const t of [
    `ngrok config add-authtoken ${v}`, `shopctl --pass ${v}`, `shopctl --auth ${v}`, `shopctl --auth=${v}`, `shopctl --proxy-auth '${v}'`, `| Host | Pass |\n|---|---|\n| box | ${v} |`, `| Host | Auth |\n|---|---|\n| box | ${v} |`,
    `DBPassword ${v}`, `Authorization: ${v}`, `curl -H "Authorization: ${v}" https://api.example.com`, `- Pass for the staging box: ${v}`, `- **Auth:** ${v}`, `APIKeys ${v}`, `passcode ${v}`, `Pass:\n\n\`\`\`\n${v}\n\`\`\``,
  ]) gone(t, v);
  // In a sentence "auth" and "pass" are only words, and a word that ends like one is none.
  for (const t of [`The auth service runs build ${v}`, `When auth fails, look for ${v}`, `All tests pass on ${v}`, `The monkey board is ${v}`, `The compass board is ${v}`, `See docs/auth/${v}`]) asks(t);
});

test('headings above the nearest one, the line above a table and a one-line fence are read', () => {
  const v = rand('alnum', 36), table = `| Service | Value |\n|---|---|\n| Mail | x |\n| Maps | ${v} |`;
  for (const t of [
    `## API keys\n\n### Staging\n\n- Maps: ${v}`, `## API keys\n\n### Staging\n\n#### Maps\n\n${v}`, `> ## API keys\n>\n> ### Staging\n>\n> - ${v}`, `## API keys\n\n**Staging**\n\n- Maps: ${v}`, `## API keys\n\n### Staging\n\n${table}`,
    `The API keys:\n\n${table}`, `The API keys:\n${table}`, `These are the API keys we use\n\n${table}`, `The API keys:\n\nService | Value\n--- | ---\nMaps | ${v}`,
    `\`\`\`npm test\`\`\`\n\n## API keys\n\n- Maps: ${v}`, `## API keys\n\n\`\`\`npm test\`\`\`\n\n- Maps: ${v}`,
  ]) gone(t, v);
  // A heading next to it, or one that ended, says nothing.
  for (const t of [`## API keys\n\nIn the vault.\n\n## Boards\n\n- Maps: ${v}`, `### API keys\n\nIn the vault.\n\n## Boards\n\n### Staging\n\n- Maps: ${v}`, `The API keys are in the vault.\n\nBoards:\n\n${table}`]) asks(t);
});

// Layouts whose label is in a pair of words, an option before quotes, a comment or section of a code block, or an
// underlined heading. v: a value; s: one with a slash.
const v36 = rand('alnum', 36), slashed = `${rand('alnum', 24)}/${make('alnum', 12)}`;
const LAYOUTS = [
  `- Staging user/password: bob / ${v36}`, `- **user/password:** bob / ${v36}`, `| Site | Login/Password |\n|---|---|\n| box | ${v36} |`, `## Keys/Tokens\n\n- Maps: ${v36}`,
  `mysql --pass "${slashed}"`, `shopctl --auth "${slashed}"`, `shopctl --auth='${slashed}'`, `shopctl --pass "${v36}"`,
  `\`\`\`sh\n# API keys\nMAPS=1\nMAIL=${v36}\n\`\`\``, `\`\`\`sh\n# API keys\n# (rotated in May)\nMAPS=1\n\nMAIL=${v36}\n\`\`\``, `\`\`\`toml\n[secrets]\nmaps = "${v36}"\n\`\`\``, `\`\`\`toml\n[secrets]\nregion = "eu"\n# for the map\nmaps = "${v36}"\n\`\`\``,
  `\`\`\`sh\nshopctl \\\n  --token \\\n  ${v36}\n\`\`\``, `API keys\n--------\n\n- Maps: ${v36}`, `Secrets\n=======\n\n- Maps: ${v36}`, `Secrets\n=======\n\n### Staging\n\n- Maps: ${v36}`, `API keys\n--------\n\n| a | b |\n|---|---|\n| x | ${v36} |`,
];
test('a label counts in a pair, before quotes, from a comment or section of a code block, and as an underlined heading', () => {
  for (const t of LAYOUTS) gone(t, t.includes(slashed) ? slashed : v36);
  for (const t of [
    `See a/b/password/${v36}`, `\`\`\`sh\n# API keys\nMAPS=1\n# Boards\nMAIN=${v36}\n\`\`\``, `\`\`\`toml\n[secrets]\nmaps = "x"\n[boards]\nmain = "${v36}"\n\`\`\``, `\`\`\`toml\n# API keys\n[boards]\nmain = "${v36}"\n\`\`\``,
    `API keys\n--------\n\nIn the vault.\n\nBoards\n------\n\n- Main: ${v36}`, `\`\`\`sh\nshopctl \\\n  --token-file x \\\n  --board ${v36}\n\`\`\``,
  ]) asks(t);
  // The description of a rules file stands above a line like that too, and is no heading.
  const r = splitGuesses(`---\ndescription: How tokens are kept\n---\n\n- Board ${v36}\n`);
  assert.deepEqual([r.removed, r.guesses.length], [0, 1]);
});

test('a line with very many spaces above a string costs no time', () => {
  for (const long of [' '.repeat(100000), `x${' '.repeat(100000)}x`, `# x${' '.repeat(100000)}x`, `**x${' '.repeat(100000)}x`, `- x${' #'.repeat(50000)}x`, `|${' -'.repeat(50000)}x`, '`'.repeat(100000), `${'>'.repeat(100000)}x`]) for (const t of [`${long}\n${v36}`, `${long}\n\n- Board ${v36}`, `${long}\n\`\`\`\n${v36}\n\`\`\``, `${long}|\n|---|\n| ${v36} |`]) {
    const from = performance.now();
    splitGuesses(t);
    assert.ok(performance.now() - from < 2000, `${JSON.stringify(long.slice(0, 8))}: ${Math.round(performance.now() - from)} ms`);
  }
});

test('whatever is taken out here, 0.3.5 took out too', async () => {
  const dir = tmpdir();
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  for (const f of ['secrets.js', 'walk.js', 'links.js']) fs.writeFileSync(path.join(dir, f), execFileSync('git', ['show', `v0.3.5:core/${f}`], { cwd: REPO }));
  const old = await import(pathToFileURL(path.join(dir, 'secrets.js')).href);
  const labels = ['password', 'API key', 'user/password', 'Auth', 'token', 'Board', 'the auth service', 'tests pass', 'Private board', 'signature'];
  const values = () => ['alnum', 'hex', 'lower', 'base64', 'base64url'].flatMap((k) => [20, 32, 44].map((n) => make(k, n))).concat(make('uuid'), 'fix-the-footer-on-small-screens', 'ReleaseNotes2026', 'a/b/c.md', '2026-12-23', '12345', 'required');
  const texts = [...LAYOUTS, ...[1, 2, 3].flatMap((k) => NOTES.map((n, i) => fill(n.text, 7000 * k + i).text))];
  for (const l of labels) for (const x of values()) texts.push(`- ${l}: ${x}`, `- ${l} ${x}`, `run --${l.replace(/\W/g, '-')} "${x}"`, `## ${l}\n\n- a: ${x}`, `${l}\n---\n\n${x}`, `| a | ${l} |\n|---|---|\n| b | ${x} |`, `\`\`\`\n# ${l}\nA=1\nB=${x}\n\`\`\``, `https://www.notion.so/acme/${l.replace(/\W/g, '-')}-${x}`);
  // A whole key in a format added since goes whole: 0.3.5 left the part that didn't look random.
  for (const t of texts.filter((x) => !KEY_FORMATS.some((re) => x.match(re)))) {
    const now = splitGuesses(t).text.split('\n');
    // What 0.3.5 left of a line is all still there.
    t.split('\n').forEach((line, i) => { for (const part of old.redact(line).text.split('[removed]')) assert.ok(now[i].includes(part), `${JSON.stringify(t)}\n  now: ${now[i]}\n  0.3.5: ${old.redact(line).text}`); });
  }
  assert.ok(texts.length > 1500, String(texts.length));
});

test('without a secret word the string stays, and the agent is told, whatever it seems to be; a UUID needs no judging', () => {
  const sha = rand('hex', 40), id = rand('alnum', 24), hex = rand('hex', 32), uuid = make('uuid');
  for (const t of [id, `Maps: ${id}`, `The board id is ${id}`, `Since ${sha}`, `| Build ID |\n|---|\n| ${id} |`, `BUILD_ID=${id}`, `https://ci.example.com/builds/${id}`, `public/media/${hex}.png`]) asks(t);
  for (const t of [uuid, `web-${uuid}-prod`, `Fixed in commit ${sha}`]) plain(t);
  for (let i = 0; i < 200; i++) plain(`web-${make('uuid')}-prod`);
  asks(`https://x.example.com/s/${uuid}`); // in a link it may be what opens it
  for (const t of [`build token: ${id}`, `the key (id 4) is ${id}`, `## API keys\n\n- web: ${id}`, `web-${uuid}-token`]) gone(t, t.includes(id) ? id : uuid);
  // A link or a path that says "token" is a place, not a word about the string.
  asks(`Board ${id}, see docs/tokens.md`);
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
  for (const [i, k] of KEYS.entries()) {
    const v = fill(k, 500 + i).text;
    const r = run(`- Publish with ${v} from now on`);
    assert.deepEqual([r.text.includes('- Publish with [removed] from now on'), r.kinds], [true, [['shape']]], `${k} -> ${r.text}`);
  }
  // Names that only begin like one.
  plain('- `npm_config_registry`, `hf_hub_download_model_files`, `re_export_all_the_modules_now`, `key-value-store-for-sessions`');
});

test('a long hash with long runs of digits, or a long run of letters, is read at once', () => {
  // Split so that no line of the repo holds the whole string. It took minutes: every way to cut a run in words was tried.
  const slow = ['87ee96582068230aba8ff081eea54066' + 'ae16981639724bee28165ed029131a55', 'ab'.repeat(40) + '1a', 'AB'.repeat(40) + '1a', '1234'.repeat(20) + 'a'];
  const script = `import { splitGuesses } from ${JSON.stringify(new URL('../../core/secrets.js', import.meta.url).href)}; for (const v of ${JSON.stringify(slow)}) splitGuesses('- Base image: node@sha256:' + v);`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { timeout: 10000 });
  assert.equal(r.status, 0, r.signal || String(r.stderr));
});
