// About a hundred notes as they end up in a project's instruction files: half with ordinary ids, half with
// secrets in the ways people write them down. notes.test.mjs counts what happens to each. Strings are made when
// the test runs, so none stands in the repo: {{hex:40}} becomes 40 hex digits, {{!alnum:32}} is one that is a
// secret, and a known prefix stands apart from the rest of its key.
import { splitGuesses } from '../../core/secrets.js';

const SETS = {
  hex: '0123456789abcdef', lower: 'abcdefghijklmnopqrstuvwxyz0123456789', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', digits: '0123456789',
  alnum: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  base58: 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz123456789', age: 'QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L',
  base64: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
};
/** @param {number} seed */
export function maker(seed) {
  let x = seed;
  const rnd = (n) => (x = (x * 48271) % 2147483647) % n;
  const make = (type, n) => {
    if (type === 'uuid') return [8, 4, 4, 4, 12].map((k) => make('hex', k)).join('-');
    const set = SETS[type];
    return Array.from({ length: n }, (_, i) => (i === 1 && n >= 16 ? String(2 + rnd(8)) : i === 2 && n >= 16 && type !== 'digits' ? pickLetter(set, rnd) : set[rnd(set.length)])).join('');
  };
  return make;
}
const pickLetter = (set, rnd) => { const l = [...set].filter((c) => /[A-Za-z]/.test(c)); return l[rnd(l.length)]; };

/** @param {string} text @param {number} seed @returns {{ text: string, secrets: string[] }} */
export function fill(text, seed) {
  const make = maker(seed);
  const secrets = [];
  const out = text.replace(/\{\{(!?)(\w+)(?::(\d+))?\}\}/g, (_, bang, type, n) => { const v = make(type, Number(n || 0)); if (bang) secrets.push(v); return v; });
  return { text: out, secrets };
}

// What happens to a note: asked (a question comes), removed (something was taken out), and for one that holds
// secrets, which of them stay without a question.
/** @param {{ text: string }} note @param {number} seed */
export function outcome(note, seed, split = splitGuesses) {
  const { text, secrets } = fill(note.text, seed);
  const file = `# Shop\n\nHow we work here.\n\n${text}\n`;
  const r = split(file, {});
  return { text, asked: r.guesses.length > 0, removed: r.removed > 0, left: secrets.filter((s) => r.text.includes(s)), missed: secrets.filter((s) => r.text.includes(s) && !r.guesses.some((g) => g.value.includes(s) || s.includes(g.value))) };
}

/** @param {{ secret: boolean, text: string }[]} notes */
export function count(notes, { seeds = 5, split = splitGuesses } = {}) {
  const ordinary = notes.filter((n) => !n.secret), secret = notes.filter((n) => n.secret);
  const sum = { ordinary: ordinary.length, questions: 0, wronglyRemoved: 0, secrets: secret.length, removed: 0, asked: 0, missed: 0 };
  /** @type {Record<string, Set<string>>} */
  const which = { questions: new Set(), wronglyRemoved: new Set(), asked: new Set(), missed: new Set() };
  for (let k = 0; k < seeds; k++) {
    const seed = (n) => 1000 * (k + 1) + notes.indexOf(n) + 7;
    for (const n of ordinary) {
      const o = outcome(n, seed(n), split);
      if (o.asked) { sum.questions++; which.questions.add(n.text); }
      if (o.removed) { sum.wronglyRemoved++; which.wronglyRemoved.add(n.text); }
    }
    for (const n of secret) {
      const o = outcome(n, seed(n), split);
      if (o.missed.length) { sum.missed++; which.missed.add(n.text); } else if (o.left.length) { sum.asked++; which.asked.add(n.text); } else sum.removed++;
    }
  }
  for (const k of ['questions', 'wronglyRemoved', 'removed', 'asked', 'missed']) sum[k] = Math.round((sum[k] / seeds) * 10) / 10;
  return { ...sum, which };
}

const ids = (/** @type {string[]} */ ...l) => l.map((text) => ({ secret: false, text }));
const keys = (/** @type {string[]} */ ...l) => l.map((text) => ({ secret: true, text }));

export const NOTES = [
  ...ids(
    '- The footer bug was fixed in commit {{hex:40}}.',
    '- Regression since {{hex:40}}, do not cherry-pick it.',
    '- Pin the deploy action: `uses: acme/deploy-action@{{hex:40}} # v4.1`',
    '- Submodule `docs` points at {{hex:40}} on purpose.',
    '- The token refresh was fixed in commit {{hex:40}}.',
    '- Last good build: {{alnum:24}}',
    '- The build id for the 2.4 release is `{{lower:25}}`.',
    '- Roll back to deployment dpl_{{alnum:28}} if checkout breaks.',
    '- Deployment `{{uuid}}-prod` is the one behind shop.example.com.',
    '- Preview: https://shop-preview.example.com/builds/{{hex:40}}/index.html',
    '- Failing run: https://ci.example.com/acme/shop/runs/{{alnum:22}}?tab=logs',
    '- Traces for the slow query: https://traces.example.com/trace/{{hex:32}}',
    '- Dashboard: https://grafana.example.com/d/{{lower:14}}/checkout?orgId=1&var-pod=shop-web-{{hex:10}}-x2k9p',
    '- Design board: https://boards.example.com/board/{{alnum:24}}',
    '- Spec: https://docs.example.com/documents/{{alnum:32}}/edit',
    '- Ticket with the logs: https://support.example.com/tickets/{{uuid}}',
    '- Artifact: https://github.com/acme/shop/commit/{{hex:40}}',
    '- Launch plan: https://www.notion.so/acme/Launch-plan-{{hex:32}}',
    '- The hero video lives at `public/media/{{hex:32}}.mp4`.',
    '- `dist/assets/index-{{hex:20}}.js` is generated, never edit it.',
    '- Cached layers sit in /var/lib/docker/overlay2/{{hex:64}}/merged.',
    '- Test snapshots go to tests/__snapshots__/{{hex:32}}/login.png',
    '- sha256 of the installer: {{hex:64}}',
    '- Base image: `node:22-slim@sha256:{{hex:64}}`',
    '## Checksums\n\n```\n{{hex:64}}  shop-cli-darwin.tar.gz\n{{hex:64}}  shop-cli-linux.tar.gz\n```',
    '- MD5 of the seed dump is {{hex:32}}; re-download it when it differs.',
    '```html\n<script src="https://cdn.example.com/lib.js" integrity="sha384-{{base64:64}}"></script>\n```',
    '- The staging cluster logs to stream `shop-api-{{uuid}}`.',
    '- Backups are named `backup-shop-{{hex:32}}.sql.gz`.',
    '- The test tenant is {{uuid}}.',
    '- Request id {{hex:32}} shows the timeout in the logs.',
    '- Trace ID: `{{hex:32}}`',
    '| Service | Deployment id |\n|---|---|\n| web | {{alnum:24}} |\n| worker | {{alnum:24}} |',
    '| Release | Commit |\n|---|---|\n| 2.4 | {{hex:40}} |\n| 2.5 | {{hex:40}} |',
    '- Google Analytics property G-{{upper:10}}, container GTM-{{upper:7}}.',
    '- Stripe test customer: cus_{{alnum:24}}, price price_{{alnum:24}}.',
    '- Run migrations before `2026_12_01_120000_add_index_to_orders_table`.',
    '```yaml\nenv:\n  RELEASE_SHA: {{hex:40}}\n  BUILD_ID: {{lower:26}}\n```',
    '```json\n{ "projectId": "prj_{{alnum:28}}", "orgId": "team_{{alnum:24}}" }\n```',
    '- The CDN bucket is `acme-uploads-{{hex:20}}`.',
    '- The S3 prefix for exports is `s3://acme-exports/daily/{{hex:32}}/orders.csv`.',
    '- Subnet subnet-{{hex:17}} has no NAT, so the worker cannot reach the internet.',
    '- Deploy host key: `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI{{base64:43}} deploy@example.com`',
    '- Client id for the login page is {{lower:32}}.',
    '- The auth service was last deployed from {{hex:40}}.',
    '- When auth fails, look for error id {{hex:32}} in the log viewer.',
    '- Password reset mails use template d-{{hex:32}}.',
    '- Get a new token at https://console.example.com/projects/{{alnum:24}}/settings when it expires.',
    '- Order {{uuid}} is the fixture for refunds; keep it.',
    '- The shared sheet is {{alnum:44}}, tab "Prices".',
  ),
  ...keys(
    '- **API key:** {{!alnum:32}}',
    '- **Password**: {{!alnum:24}}',
    '| Service | API key |\n|---|---|\n| Maps | {{!alnum:39}} |\n| Mail | {{!alnum:32}} |',
    'API key:\n\n```\n{{!alnum:40}}\n```',
    '- Deploy with `shopctl deploy --token {{!alnum:32}}`.',
    '```go\ntoken := "{{!alnum:32}}"\n```',
    '```xml\n<server>\n  <username>deploy</username>\n  <password>{{!alnum:24}}</password>\n</server>\n```',
    '- Requests need the header `authorization: bearer {{!alnum:40}}`.',
    '- The staging API key is {{!hex:32}}.',
    '- Use {{!alnum:32}} as the token for the mail service.',
    '- Mail service token — {{!alnum:32}}',
    '- Token for the deploy pipeline: {{!alnum:40}}',
    '- staging admin password → {{!base64url:24}}',
    '- pw for the demo account: {{!alnum:20}}',
    '- creds: admin / {{!alnum:24}}',
    '## API keys\n\n- Maps: {{!alnum:39}}\n- Mail: {{!alnum:32}}',
    '## Credentials\n\nStaging\n: {{!alnum:32}}',
    'Secrets for staging:\n\n1. {{!alnum:32}}\n2. {{!hex:40}}',
    '| | staging | production |\n|---|---|---|\n| Token | {{!alnum:32}} | {{!alnum:32}} |',
    'The token for the preview environment is\n{{!alnum:36}}',
    'Log in with this password:\n{{!alnum:24}}',
    '```bash\n# API key for the search service\nexport SEARCH={{!alnum:32}}\n```',
    '```env\nSEARCH_API_KEY={{!alnum:32}}\nSEARCH_HOST=search.example.com\n```',
    '```yaml\nmail:\n  password: {{!alnum:24}}\n```',
    '```yaml\ntokens:\n  staging: {{!alnum:32}}\n  production: {{!alnum:32}}\n```',
    '```json\n{ "apiKey": "{{!alnum:32}}", "region": "eu" }\n```',
    '```ini\n[mail]\nsecret = {{!base64:40}}\n```',
    '```hcl\nprovider "mail" {\n  api_token = "{{!alnum:40}}"\n}\n```',
    '```\nmachine git.example.com login deploy password {{!alnum:24}}\n```',
    "```ruby\nclient = Mail.new(:token => '{{!alnum:32}}')\n```",
    '```bash\ncurl -H "X-Api-Key: {{!alnum:32}}" https://api.example.com/v1/orders\n```',
    '```bash\ncurl -u deploy:{{!alnum:24}} https://git.example.com/api\n```',
    '- Login: `psql postgres://shop:{{!alnum:20}}@db.example.com/shop`',
    '- Export link: https://files.example.com/export.csv?token={{!alnum:32}}',
    '- Alerts go to https://hooks.slack.com/services/T04AB12CD/B05EF34GH/{{!alnum:24}}',
    '- Publish with npm_' + '{{!alnum:36}}',
    '- Mail goes through SG.' + '{{!base64url:22}}.{{!base64url:43}}',
    '- Model downloads: hf_' + '{{!alnum:34}}',
    '- Shop admin: shpat_' + '{{!hex:32}}',
    '- Signed events use whsec_' + '{{!alnum:32}}',
    '- Google login: GOCSPX-' + '{{!base64url:28}}',
    '- Tickets are read with lin_api_' + '{{!alnum:40}}',
    '- Vault: hvs.' + '{{!base64url:90}}',
    '- Registry login is dckr_pat_' + '{{!base64url:27}}',
    // Nothing says what it is: a question is right.
    '- Maps: {{!alnum:39}}',
    '- {{!alnum:32}} is for the staging mail account.',
    '- For the weather service use {{!hex:32}}.',
    '- RPC endpoint: https://mainnet.example.com/v3/{{!hex:32}}',
    '- Acme gave us {{!alnum:40}} for the sandbox.',
    '```\n{{!base64:40}}\n```',
  ),
];
