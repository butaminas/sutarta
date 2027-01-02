// @ts-check
// The secret filter. Code acts by itself only on what it can know, and the agent judges the rest:
//
//   certain  (CERTAIN) taken out or refused in every file and every kept rule:
//            'env'    a value from the project's .env files. A *strong* value (random-looking, base64:, or long and
//                     mixed) is matched whole, without a `base64:` prefix, and by any 12-character window (a slice
//                     still leaks), everywhere. A *weak* one (a short value under a secret-sounding name, such as
//                     DB_PASSWORD=postgres) is matched whole, as a word, in knowledge only: the store, instruction
//                     files, skills and the agent's own memory. In ordinary code a word like `postgres` is not a leak.
//            'shape'  a key in the full shape its service publishes, or a private key block
//            'url'    the password in a URL, unless it is a placeholder or the address a local one
//   maybe    (maybeSecrets) never taken out: in the person's own files the agent is told where it is, once (guess.js);
//            before one goes into a kept rule, it is asked once (cli.js):
//            'assignment', 'said'   a value given under a name like token or password, or in words
//            'random' a long random-looking string
//
// What no agent sees before it is kept or sent (remarks kept by sutarta itself, session records, logs, the text for the
// background check) loses all of them: findSecrets and redact without `kinds`.

import fs from 'node:fs';
import path from 'node:path';
import { walkTree, walkScope, cachedList } from './walk.js';

/** @import { EnvEntry, EnvValue, SecretKind, SecretSpan } from './types.js' */
/** @typedef {[start: number, end: number, kind: SecretKind]} Span */
/** @typedef {{ envValues?: EnvValue[], scope?: 'knowledge'|'code', envOnly?: boolean, kinds?: SecretKind[]|null }} FindOptions */

export const REMOVED = '[removed]';
const WINDOW = 12;
const WORDS = 'KEY|TOKEN|TOK|SECRET|PASSWORD|PASSWD|PASSPHRASE|PASS|PWD|PW|PIN|OTP|AUTH|CREDENTIALS?|PRIVATE|DSN|COOKIE|SALT|SIGNATURE|CERT';
const SECRET_WORD = new RegExp(`(?:${WORDS})\\d*$`, 'i');
const NOT_SECRET_SUFFIX = /_(?:NAME|PATH|URL|URI|FILE|DIR|TTL|LENGTH|LEN|HEADER|DRIVER|GUARD|HOST|PORT|TYPE|MODE|ENABLED|TIMEOUT|EXPIRY|EXPIRES|ID_FIELD|ALGO|ALGORITHM)$/i;

// Does an .env name say its value is secret? A segment must end with the word: API_KEY, DB_PASS,
// JWT_SECRET, SECRET_KEY_BASE, APIKEY. Not AUTHOR_NAME, SSH_KEY_PATH, SESSION_COOKIE_NAME.
/** @param {string} name */
export function secretEnvName(name) {
  if (NOT_SECRET_SUFFIX.test(name)) return false;
  return String(name).split(/[_.]+/).some((seg) => SECRET_WORD.test(seg));
}

// Does a code or config name say its value is secret? The *last* word of the name must be one:
// api_key, apiKey, token, client-secret, DB_PASSWORD. Not tokenizer, Keybinding, author,
// Authorization, authHeaders, password_hash.
const LAST_WORDS = new Set(['key', 'apikey', 'token', 'secret', 'password', 'passwd', 'pwd', 'pass', 'auth', 'credential', 'credentials', 'private', 'dsn']);
/** @param {string} name */
export function secretName(name) {
  const words = String(name).replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[\s_.-]+/).filter(Boolean);
  const last = (words[words.length - 1] || '').toLowerCase();
  return LAST_WORDS.has(last) && !(words.length === 1 && last === 'key');
}
const TOKEN_CHARS = /[A-Za-z0-9_\-+/=]/;

// The keys services give out, each in its full shape (prefix, characters, length), as the published rules of gitleaks
// and trufflehog have them. Those have none for whsec_, GOCSPX- and lin_oauth_: the lengths there are of keys as seen.
// Left out: a shape those rules only trust next to the service's name (key-<32 hex> is also a page's title and id).
// A key stands alone: it starts and ends where a word does.
export const KEY_FORMATS = [
  // Code hosts, clouds, chat, models, payments.
  /gh[pousr]_[A-Za-z0-9]{36,}/, /github_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59}/, /glpat-([\w-]{20})/, /(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}/, /AIza[\w-]{35}/, /xox[abposr]-(?:\d+-)+[A-Za-z0-9-]{10,}/,
  /sk-ant-[a-z]+\d\d-[\w-]{93}AA/, /sk-(?:proj|svcacct|admin)-([\w-]{40,})/, /sk-(?:or-v1-)?(?=[A-Za-z]*\d)[A-Za-z0-9]{32,}/, /(?:sk|rk)_(?:live|test|prod)_[A-Za-z0-9]{24,99}/,
  /eyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}/, /base64:(?:[A-Za-z0-9+/]{43}=|[A-Za-z0-9+/]{22}==)/,
  // A webhook's address is its key.
  /hooks\.slack\.com\/services\/T\w{8,}\/B\w{8,}\/\w{24}/, /discord(?:app)?\.com\/api\/webhooks\/\d{17,20}\/[\w-]{60,}/,
  // Packages, registries, builds.
  /npm_[A-Za-z0-9]{36}/, /pypi-AgE(?:IcHlwaS5vcmc|NdGVzdC5weXBpLm9yZw)[\w-]{50,}/, /rubygems_[a-f0-9]{48}/, /dckr_pat_([\w-]{27})/, /dckr_oat_([\w-]{32})/, /CLOJARS_[A-Za-z0-9]{60}/, /pnu_[A-Za-z0-9]{36}/,
  /gl(?:dt|rt|ft|soat|ffct)-([\w-]{20})/, /gl(?:rt|pat)-(?:t\d_)?([\w-]{27,300})\.[0-9a-z]{9}/, /glcbt-[0-9a-zA-Z]{1,5}_([\w-]{20})/, /glptt-[0-9a-f]{40}/, /glimt-([\w-]{25})/, /glagent-([\w-]{50})/, /gloas-([\w-]{64})/,
  /CCIPAT_[A-Za-z0-9]{22}_[A-Fa-f0-9]{40}/, /sgp_(?:(?:[A-Fa-f0-9]{16}|local)_)?[A-Fa-f0-9]{40}/, /AKCp[A-Za-z0-9]{69}/,
  // Hosting, databases, infrastructure.
  /hvs\.([A-Za-z0-9]{24}|[\w-]{90,120})/, /hvb\.([\w-]{138,300})/, /do[opr]_v1_[a-f0-9]{64}/, /HRKU-AA([\w-]{58})/, /fm(?:1[ar]|2)_[A-Za-z0-9+/]{100,}={0,3}/, /fo1_([\w-]{43})/,
  /pscale_(?:tkn|pw)_(\w{43})/, /pscale_oauth_([\w.=-]{32,64})/, /sbp_[a-z0-9]{40}/, /pul-[a-f0-9]{40}/, /tskey-[a-z]+-(\w{8,}-\w{20,})/, /dapi[a-f0-9]{32}(?:-\d)?/, /dp\.(?:pt|st(?:\.[a-z0-9_-]{2,35})?|ct|sa|scim|audit)\.[A-Za-z0-9]{40,44}/,
  /[A-Za-z0-9]{14}\.atlasv1\.([\w=-]{60,70})/, /ops_eyJ[A-Za-z0-9+/]{250,}={0,3}/, /AGE-SECRET-KEY-1[QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7L]{58}/, /sha256~([\w-]{43})/, /ABSK[A-Za-z0-9+/]{109,269}={0,2}/,
  // Monitoring.
  /glsa_[A-Za-z0-9]{32}_[A-Fa-f0-9]{8}/, /glc_eyJ[A-Za-z0-9+/]{60,400}={0,3}/, /sntryu_[a-f0-9]{64}/, /sntrys_eyJ[A-Za-z0-9+/]{60,450}={0,2}_[A-Za-z0-9+/]{43}/, /NRAK-[A-Z0-9]{27}/, /NRJS-[a-f0-9]{19}/, /NRII-([\w-]{25,32})/, /phx_(\w{43,48})/,
  // Mail, chat, shops, payments.
  /SG\.([\w-]{20,24}\.[\w-]{39,50})/, /re_[1-9A-HJ-NP-Za-km-z]{8}_[1-9A-HJ-NP-Za-km-z]{24}/, /xkeysib-[a-f0-9]{64}-[A-Za-z0-9]{16}/, /xapp-\d-[A-Z0-9]{8,}-\d{8,}-[a-z0-9]{32,}/, /xoxe(?:\.xox[bp]-\d-[A-Za-z0-9]{163,166}|-\d-[A-Za-z0-9]{146})/,
  /\d{8,10}:AA[\w-]{33}/, /[MNO][\w-]{23,25}\.[\w-]{6}\.[\w-]{27,38}/, /SK[0-9a-fA-F]{32}/, /shp(?:at|ca|pa|ss)_[A-Fa-f0-9]{32}/, /shippo_(?:live|test)_[a-fA-F0-9]{40}/, /whsec_(?![a-z]*\/)[A-Za-z0-9+/]{32,}={0,2}/,
  /sq0atp-([\w-]{22,60})/, /sq0csp-([\w-]{40,50})/, /EAAA([\w-]{60})/, /EZ[AT]K[A-Za-z0-9]{54}/, /FLWSECK(?:_TEST)?-[a-z0-9]{32}-X/, /duffel_(?:live|test)_([\w=-]{43})/, /EAA[A-Z][A-Za-z0-9]{100,}/,
  // Work tools, sign-in.
  /lin_api_[A-Za-z0-9]{40}/, /lin_oauth_[A-Za-z0-9]{64}/, /ntn_\d{11}[A-Za-z0-9]{35}/, /fig(?:d|[our]h?)_([\w-]{40})/, /pat[A-Za-z0-9]{14}\.[a-f0-9]{64}/, /pat-(?:na|eu|ap)\d-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/, /ATATT3([\w=-]{186})/, /PMAK-[a-f0-9]{24}-[a-f0-9]{34}/, /rdme_[a-z0-9]{70}/,
  /GOCSPX-([\w-]{28})/, /[\w~.]{3}\dQ~[\w~.-]{31,34}/, /tfp_([\w.=-]{40,59})/,
  // Models.
  /(?:hf|api_org)_[A-Za-z0-9]{34}/, /gsk_[A-Za-z0-9]{52}/, /r8_([\w-]{37})/, /xai-(\w{80})/, /pplx-[A-Za-z0-9]{48}/,
].map((re) => new RegExp(`(?<!\\w)(?:${re.source})(?![\\w-])`, 'g'));
// Group 1 is the random part where it may hold - or _, as a title does: with two plain words in it, it is one.
const TITLED = /(?:^|[-_.])[A-Z]?[a-z]{3,}(?=[-_.]|$)/g;
const FILLER = /(.)\1{7}/; // xxxxxxxx
const PEM = '-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----';
// A block to its end, or, cut off, as far as its lines go. Its first line alone is only the name of one.
const KEY_BLOCKS = [new RegExp(`${PEM}(?=(?:(?!-----)[\\s\\S]){0,400}?[A-Za-z0-9+/]{16})(?:(?!-----)[\\s\\S])*-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----`, 'g'), new RegExp(`${PEM}(?:(?:\\\\[nr]|[\\s>"'+#])*[A-Za-z0-9+/=]{16,})+`, 'g')];
// A password in a URL, before the @, and the host after it.
const URL_PASSWORD = /([a-z][a-z0-9+.-]{0,30}:\/\/[^\s:@/]*:)([^\s@/]{3,})@(\[[^\]\s]*\]|[^\s/:?#"'`<>()|,\]]*)/gi;
const LOCAL = /^(?:[^.]*|127\.[\d.]+|0\.0\.0\.0|.*\.(?:localhost|local|test|internal))$/i; // localhost, a container's name
const PLACEHOLDER = /^(?:[<[{$%*].*|(.)\1+|(?:your|my|the)[-_ ]?.*|.*(?:password|passwd|change[-_]?me|example|placeholder)|pass|pwd|token|user|key)$/i;
// Looks like a key, whatever its length; a token in a header; `name = value`. Group 1: the part kept.
const LIKE_KEY = /()((?<![\w-])(?:(?:sk|pk|rk)_(?:live|test)_|sk-|gh[pousr]_|github_pat_|glpat-|xox[abposr]-|AIza|AKIA|base64:)[\w+/=-]{10,})/g;
const BEARER = /(\b(?:Bearer|Basic|Token)\s+)((?=[A-Za-z0-9._~+/=-]*[0-9])[A-Za-z0-9._~+/=-]{12,}|[A-Za-z0-9._~+/=-]{20,})/g;
const ASSIGNMENT = /(\b([A-Za-z][A-Za-z0-9_.-]*)["']?\s*[:=]\s*["']?)([^\s"'`,;]{8,})/g; // when the name says secret

/** @param {string} s */
export function entropy(s) {
  const counts = new Map();
  for (const ch of s) counts.set(ch, (counts.get(ch) || 0) + 1);
  let h = 0;
  for (const n of counts.values()) { const p = n / s.length; h -= p * Math.log2(p); }
  return h;
}

// A segment made of words (CamelCase or acronyms) and short digit groups: a name, not a key.
// Each run can be cut in one way only: with several (\d{1,4} over eleven digits) a failing match tries them all, for minutes.
const CAMEL = /^(?:[A-Z]?[a-z]{2,}(?![a-z])|[A-Z]{2,}(?![A-Za-z])|[A-Z]{2,}(?=[A-Z][a-z])|\d+(?!\d))+$/;
// Words with at most two runs of digits (a year, a version). A hex string like ab3451aef7faed2547…
// can split into "letters" and short digit runs too, but it has many of them, or a long one: random.
const HEX = /^(?=.*\d)(?=.*[a-f])[0-9a-f]{16,}$/i; // 16+ hex digits with letters and digits: a hash or key, not words
/** @param {string} x */
const wordLike = (x) => { const runs = x.match(/\d+/g) || []; return CAMEL.test(x) && !HEX.test(x) && runs.length <= 2 && runs.every((r) => r.length <= 8); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Does this token look like a random secret rather than a word, a path, a UUID or an identifier?
// Segments of only letters or only digits (words, dates, ticket numbers) don't count as random.
/** @param {string} token */
export function looksRandom(token) {
  const t = String(token).replace(/^[/=]+|[/=]+$/g, '');
  if (t.length < 20 || UUID.test(t)) return false;
  // An absolute path, unless it is a base64 value that happens to start with a slash: a part mixing
  // upper case, lower case and digits (8AFKDjZ1QRQP), or a + or a trailing =, and nothing a path has
  // but base64 doesn't (- _ . ~).
  const blob = (/** @type {string} */ x) => x.length >= 8 && /[a-z]/.test(x) && /[A-Z]/.test(x) && /\d/.test(x);
  if (/^(\/|~\/|\.\.?\/)/.test(token) && (token.match(/\//g) || []).length >= 2 && !(/^[A-Za-z0-9+/]{32,}=*$/.test(token) && (/[+]|=$/.test(token) || token.split('/').some(blob)))) return false;
  if (/^[A-Za-z_][A-Za-z0-9_]*=\d+$/.test(t)) return false; // NAME=number
  const segs = t.split(/[-_/.+=]+/).filter(Boolean);
  if (segs.every(wordLike)) return false; // words and years: AcmeDashboard2026Site, APIKeyV2
  // Letter-only parts don't count (words, names), except non-words in a base64-only value: sOomLRdG.
  const b64 = /^[A-Za-z0-9+/]+=*$/.test(String(token));
  const core = segs.filter((x) => !/^\d+$/.test(x) && (!/^[A-Za-z]+$/.test(x) || (b64 && !wordLike(x)))).join('');
  const words = segs.filter((x) => /^(?:[A-Z]?[a-z]{2,}|[A-Z]{3,})$/.test(x)).length;
  if (core.length < 16 && (words >= 2 || segs.every((x) => x.length < 12))) return false;
  const digits = (t.match(/[0-9]/g) || []).length;
  const upper = /[A-Z]/.test(t), lower = /[a-z]/.test(t);
  if (!(upper || lower)) return false;
  const h = entropy(t);
  if (digits && digits / t.length >= 0.15 && h >= 3.0) return true;
  if (upper && lower && t.length >= 24 && h >= 3.5 && digits > 0) return true;
  // No digit at all: random base64 (1 key in ~50), only in base64's own characters, with a + or / or
  // = padding, and not made of words (app/Http/Controllers/LoginController is a path).
  return upper && lower && t.length >= 32 && h >= 3.5 && /^[A-Za-z0-9+/]+=*$/.test(String(token)) && /[+/]|=$/.test(String(token)) && !segs.every(wordLike);
}

// A strong .env value: one that can't be an ordinary word, wherever it shows up. Random-looking or
// base64: values are *firm* (refused every time); a long value mixing lower case, upper case and
// digits is strong too (separators don't count: acme-prod-uploads-2024 is a name, not a key), unless
// its name says it is a name (S3_BUCKET, APP_REGION).
const NAME_LIKE = /_(?:NAME|BUCKET|REGION|HOST|HOSTNAME|ENV|ENVIRONMENT|URL|URI|PATH|DIR|DOMAIN|ZONE|PROJECT|DATABASE|DB|USER|USERNAME|QUEUE|TOPIC|CHANNEL|TABLE|SCHEMA|INDEX|PREFIX|LABEL|TAG|VERSION)$/i;
/** @param {string} v */
export function firmValue(v) { return /^base64:/.test(v) || looksRandom(v); }
/** @param {string} v @param {string} [key] */
export function strongValue(v, key = '') {
  if (firmValue(v)) return true;
  if (v.length < 16 || /[\s/.:]/.test(v) || NAME_LIKE.test(key)) return false;
  return [/[a-z]/, /[A-Z]/, /[0-9]/].every((re) => re.test(v));
}

// Stock development defaults (DB_PASSWORD=postgres): ordinary words in any project, never tracked.
const STOCK = new Set(['postgres', 'postgresql', 'mysql', 'mariadb', 'mongodb', 'redis', 'sqlite', 'root', 'admin', 'administrator', 'password', 'secret', 'changeme', 'localhost', 'database', 'homestead', 'laravel', 'sail', 'guest', 'testing', 'example', 'development', 'production', 'staging', 'docker', 'default']);

// A secret given in words: "the staging DB password is bluefish43", "PIN: 4821", "the API key for
// prod is `abc…`". The value must look like one (a digit, mixed case, or quoted), so "the password is
// required" or "the token is in the vault" are not secrets.
const SAID = /\b(pass(?:word|wd|phrase|code)?|pwd?|pin|token|secret|(?:api|access|secret|private|licen[cs]e|deploy)[ _-]?key|credentials?|otp)\b((?:\s+(?:for|of|on|to|in|at)\s+(?:the\s+)?[\w.-]+(?:\s+[\w.-]+)?)?\s*(?:is|was|are|=|:|reads|equals|-)\s*(?:now\s+|still\s+|just\s+|always\s+)?)(["'`]?)([^\s"'`,;()]{3,})\3/gi;
// The same with no word between: "log in with password `heron-42`". It must mix letters with digits or signs.
const SAID_NEXT = /\b(?:pass(?:word|wd|phrase|code)|pwd?|token|secret|(?:api|access|secret|private|deploy)[ _-]?key)\s+(["'`]?)(?=[^\s"'`,;()]*[A-Za-z])(?=[^\s"'`,;()]*[\d!@#$%^&*])([^\s"'`,;()]{6,})\1/gi;
const NOT_VALUE = /^(?:the|a|an|in|on|at|of|for|to|not|no|set|unset|empty|missing|wrong|expired|invalid|valid|required|optional|stored|kept|saved|needed|there|here|same|different|correct|changed|rotated|secret|private|public|ok|fine)$/i;
/** @param {string} s @param {Span[]} spans */
function saidSecrets(s, spans) {
  for (const m of s.matchAll(SAID)) {
    const v = m[4].replace(/[.!?]+$/, '');
    if (v.length < 3 || NOT_VALUE.test(v) || /^(?:\$|<|\{|process\.env|env\()/.test(v)) continue;
    if (/^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/.test(v) || /^\.env(?:\.\w+)?$/.test(v)) continue; // a variable's name (API_TOKEN), the file: not its value
    if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+(?:\(\))?$/.test(v) || /^[A-Za-z_$][\w$]*\(/.test(v)) continue; // config.apiKey, getToken(): code, not a value
    const quoted = !!m[3];
    const looks = /[0-9]/.test(v) || (/[A-Z]/.test(v) && /[a-z]/.test(v)) || /[^A-Za-z0-9]/.test(v);
    if (!quoted && !looks) continue;
    if (/^pin$/i.test(m[1]) && !/^\d{4,}$/.test(v) && !quoted) continue;
    const at = s.indexOf(v, m.index + m[1].length);
    spans.push([at, at + v.length, 'said']);
  }
  for (const m of s.matchAll(SAID_NEXT)) {
    const v = m[2].replace(/[.!?:]+$/, ''), at = m.index + m[0].length - m[2].length - m[1].length;
    if (v.length >= 6 && !/^(?:\$|<|\{)|[(/=]/.test(v)) spans.push([at, at + v.length, 'said']);
  }
}

/** @param {string} v */
function credentialLike(v) {
  if (/^(true|false|null|none|required|optional|enabled|disabled|undefined)$/i.test(v)) return false;
  if (/^(process\.env|env\(|\$\{?|<|\[)/.test(v)) return false; // a reference, not a value
  if (/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*\((?:[^()]*)\)?$/.test(v)) return false; // a call: authHeaders()
  if (/^[a-z_$][A-Za-z_$]*(?:\.[A-Za-z_$][A-Za-z_$]*)+$/.test(v)) return false; // a member: config.apiKey
  return /[0-9]/.test(v) || (/[A-Z]/.test(v) && /[a-z]/.test(v)) || v.length >= 16;
}

// --- .env values ---------------------------------------------------------------------------------

/** @typedef {{ stamp: string, values: EnvEntry[] }} EnvCache */
/** @type {Map<string, EnvCache>} */
const envCache = new Map();

/** @param {string} text */
export function parseEnv(text) {
  const out = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const m = raw.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    const q = value.match(/^(['"])(.*?)\1(?:\s+#.*)?$/);
    if (q) value = q[2];
    else value = value.replace(/\s+#.*$/, '');
    out.push({ key: m[1], value });
  }
  return out;
}

const ENV_SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'venv', 'target']);

const ENV_NAME = /^(?:\.env(?:\..+)?|.+\.env|\.envrc)$/;
// The project's env files: four levels down, not into dot folders (~/.ssh, ~/.aws, .git, .venv), bounded
// and kept for the session (core/walk.js); outside a git work tree, only the folder's own.
/** @param {string} root */
function envFiles(root) {
  return cachedList('env', root, () => {
    /** @type {string[]} */
    const out = [];
    walkTree(root, {
      maxDepth: walkScope(root) === 'tree' ? 4 : 0,
      enter: (e) => !ENV_SKIP.has(e.name) && !e.name.startsWith('.'),
      file: (e, rel) => {
        if (e.isFile() && ENV_NAME.test(e.name) && !/\.(example|sample|template|dist)$/.test(e.name) && !/^\.env\.(example|sample|template)/.test(e.name)) out.push(rel);
        return out.length < 40;
      },
    });
    return out;
  });
}

/** @param {string} root @param {string[]} files */
const stampOf = (root, files) => files.map((f) => { try { return f + ':' + fs.statSync(path.join(root, f)).mtimeMs; } catch { return f; } }).join('|');

// The credential parts of a URL value: its password, its user when there is a password, and the
// values of its query parameters (a password given before the host: the password, and the user
// for the store).
/** @param {string} value */
function urlParts(value) {
  const m = String(value).match(/^[a-z][a-z0-9+.-]*:\/\/(?:([^\s:@/]*):([^\s@/]+)@)?[^\s?#]*(?:\?([^\s#]*))?/i);
  if (!m) return { password: null, user: null, query: [] };
  const dec = (/** @type {string} */ x) => { try { return decodeURIComponent(x); } catch { return x; } };
  const query = (m[3] || '').split('&').map((kv) => kv.split('=')).filter(([k, v]) => k && v).map(([k, v]) => ({ key: dec(k), value: dec(v) }));
  return { password: m[2] ? dec(m[2]) : null, user: m[2] && m[1] ? dec(m[1]) : null, query };
}

// Every value of the project's env files with its name, for the stricter lists below.
/** @param {string} root */
function envEntries(root) {
  const out = [];
  for (const f of envFiles(root)) {
    let text;
    try { text = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; }
    for (const e of parseEnv(text)) out.push(e);
  }
  return out;
}

const BOOLEANISH = /^(?:true|false|null|none|yes|no|on|off|0|1)$/i;
// A short value under a secret name that is an ordinary lowercase word (DB_PASSWORD=test): too common
// to refuse every sentence holding it; the store still never keeps it in free text it can avoid.
/** @param {string} v */
const plainWord = (v) => /^[a-z]{1,7}$/.test(v);

// Values from the project's .env files (root and two levels down; not .env.example and friends),
// as [{value, strong}]. Ordinary settings (paths, ports, URLs without credentials) are left out.
/** @param {string|null|undefined} root @returns {EnvEntry[]} */
export function envSecrets(root) {
  if (!root) return [];
  const files = envFiles(root);
  const stamp = stampOf(root, files);
  const cached = envCache.get(root);
  if (cached && cached.stamp === stamp) return cached.values;
  const values = new Map();
  const add = (/** @type {string} */ value, /** @type {boolean} */ strong) => { if (!values.has(value) || strong) values.set(value, strong); };
  for (const f of files) {
    let text;
    try { text = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; }
    for (const { key, value } of parseEnv(text)) {
      const u = urlParts(value);
      if (u.password && u.password.length >= 3 && !STOCK.has(u.password.toLowerCase())) add(u.password, u.password.length >= 8 && strongValue(u.password));
      for (const q of u.query) if (secretEnvName(q.key) && q.value.length >= 3) add(q.value, q.value.length >= 8 && strongValue(q.value));
      if (value.length < 8 || STOCK.has(value.toLowerCase())) continue;
      const strong = strongValue(value, key);
      if (!strong && !secretEnvName(key)) continue;
      if (!strong && /^[a-z][a-z0-9+.-]*:\/\/[^\s:@]+$/i.test(value)) continue; // a URL without credentials
      add(value, strong);
      const bare = value.replace(/^base64:/, '');
      if (bare !== value && bare.length >= 8) add(bare, true);
    }
  }
  /** @type {EnvEntry[]} */
  const list = [...values].map(([value, strong]) => ({ value, strong, firm: strong && firmValue(value) }));
  const named = new Map(); for (const e of envEntries(root)) named.set(e.value, e.key);
  for (const e of list) e.key = named.get(e.value) || [...named].find(([v]) => v.includes(e.value))?.[1];
  envCache.set(root, { stamp, values: list });
  return list;
}

// What may not go into instruction and memory files: envSecrets, plus every value under a secret
// name however short (ADMIN_PIN=4821, DB_PASSWORD=hunter2), except stock defaults and plain short
// words (DB_PASSWORD=test), and a URL's password.
/** @type {Map<string, EnvCache>} */
const guardCache = new Map();
/** @param {string|null|undefined} root @returns {EnvEntry[]} */
export function guardSecrets(root) {
  if (!root) return [];
  const base = envSecrets(root);
  const stamp = stampOf(root, envFiles(root));
  const cached = guardCache.get(root);
  if (cached && cached.stamp === stamp) return cached.values;
  const seen = new Set(base.map((e) => e.value));
  const values = [...base];
  for (const { key, value } of envEntries(root)) {
    if (value.length < 3 || seen.has(value) || BOOLEANISH.test(value) || STOCK.has(value.toLowerCase()) || plainWord(value)) continue;
    if (!secretEnvName(key)) continue;
    seen.add(value);
    values.push({ value, strong: false, firm: false, key });
  }
  guardCache.set(root, { stamp, values });
  return values;
}

// What the plugin's own store must never hold: stricter again, because the store is kept between
// sessions and a rule there can always be worded without the value. On top of guardSecrets: stock
// values under secret names (DB_PASSWORD=postgres), a URL's user when it has a password, every query
// value, and any value that mixes letters and digits (TOK=a1b2c3d4) unless its name says it is a
// name (AWS_REGION=eu-west-1). Paths, URLs without credentials and plain words stay usable.
/** @type {Map<string, EnvCache>} */
const storeCache = new Map();
/** @param {string|null|undefined} root @returns {EnvEntry[]} */
export function storeSecrets(root) {
  if (!root) return [];
  const base = guardSecrets(root);
  const stamp = stampOf(root, envFiles(root));
  const cached = storeCache.get(root);
  if (cached && cached.stamp === stamp) return cached.values;
  const seen = new Set(base.map((e) => e.value));
  const values = [...base];
  const add = (/** @type {string|null} */ value, /** @type {string} */ key) => { if (value && value.length >= 3 && !seen.has(value) && !BOOLEANISH.test(value)) { seen.add(value); values.push({ value, strong: false, firm: false, key }); } };
  for (const { key, value } of envEntries(root)) {
    const u = urlParts(value);
    add(u.user, key);
    for (const q of u.query) add(q.value, key);
    const named = secretEnvName(key) || /(?:^|_)(?:LICEN[CS]E|SERIAL)$/i.test(key);
    const mixed = value.length >= 6 && /\d/.test(value) && /[A-Za-z]/.test(value) && !/[/:.\s@]/.test(value) && !NAME_LIKE.test(key);
    if (named && !(plainWord(value) && COMMON.has(value))) add(value, key);
    else if (mixed) add(value, key);
  }
  storeCache.set(root, { stamp, values });
  return values;
}

// Words too common to refuse in any kept rule, even as a password's value (DB_PASSWORD=test).
const COMMON = new Set(['test', 'tests', 'testing', 'dev', 'local', 'demo', 'dummy', 'foo', 'bar', 'user', 'app', 'web', 'api', 'node', 'main', 'docker', 'secret', 'pass']);

// The env names whose values appear in a text, to say which one a refusal is about.
/** @param {string} text @param {EnvEntry[]} values */
export function envNamesIn(text, values) {
  const s = String(text);
  return [...new Set(values.filter((e) => e.key && findSecrets(s, { envValues: [e], envOnly: true }).length).map((e) => e.key))];
}

// --- finding and redacting -----------------------------------------------------------------------

/** @param {string} text @param {number} start @param {number} end */
function expandToken(text, start, end) {
  while (start > 0 && TOKEN_CHARS.test(text[start - 1])) start--;
  while (end < text.length && TOKEN_CHARS.test(text[end])) end++;
  return [start, end];
}

/** @param {string|undefined} ch */
const isTokenChar = (ch) => ch !== undefined && /[A-Za-z0-9_]/.test(ch);
// A value glued to a one-letter flag, as command lines pass passwords: mysql -phunter2, redis-cli -a4821.
/** @param {string} s @param {number} i */
const flagGlued = (s, i) => i >= 2 && s[i - 2] === '-' && /[A-Za-z]/.test(s[i - 1]) && !isTokenChar(s[i - 3]) && s[i - 3] !== '-';

// Where a text's random-looking tokens are.
/** @param {string} text @returns {[number, number][]} */
function randomTokens(text) {
  /** @type {[number, number][]} */
  const out = [];
  for (const m of text.matchAll(/[A-Za-z0-9_\-+/=]{20,}/g)) {
    if (!looksRandom(m[0]) || /(?:\bsha(?:1|224|256|384|512)[:-]|\bcommit\s+|\brev(?:ision)?\s+)$/i.test(text.slice(Math.max(0, m.index - 12), m.index))) continue; // a digest or a commit
    out.push([m.index, m.index + m[0].length]);
  }
  return out;
}

// Returns [{start, end, kind}] sorted, merged. envValues: strings (strong) or {value, strong}.
// scope 'knowledge' (default) also matches weak .env values; scope 'code' doesn't.
// kinds: which detectors run ('env', 'shape', 'url', 'assignment', 'said', 'random'); all of them unless given.
/** @param {string} text @param {FindOptions} [opts] @returns {SecretSpan[]} */
export function findSecrets(text, { envValues = [], scope = 'knowledge', envOnly = false, kinds = null } = {}) {
  const on = (/** @type {SecretKind} */ k) => !kinds || kinds.includes(k);
  const s = String(text);
  /** @type {Span[]} */
  const spans = [];
  const strong = [], weak = [];
  for (const e of envValues) {
    if (typeof e === 'string') strong.push(e);
    else if (e.strong) strong.push(e.value);
    else weak.push(e.value);
  }
  if (scope === 'knowledge' && on('env')) {
    for (const v of weak) {
      let i = s.indexOf(v);
      while (i >= 0) {
        if ((!isTokenChar(s[i - 1]) || flagGlued(s, i)) && !isTokenChar(s[i + v.length])) spans.push([i, i + v.length, 'env']);
        i = s.indexOf(v, i + 1);
      }
    }
  }
  for (const v of on('env') ? strong : []) {
    let i = s.indexOf(v);
    while (i >= 0) { spans.push([i, i + v.length, 'env']); i = s.indexOf(v, i + 1); }
    if (v.length >= WINDOW) {
      for (let k = 0; k + WINDOW <= v.length; k++) {
        const w = v.slice(k, k + WINDOW);
        let j = s.indexOf(w);
        while (j >= 0) { const [a, b] = expandToken(s, j, j + WINDOW); spans.push([a, b, 'env']); j = s.indexOf(w, j + 1); }
      }
    }
  }
  if (envOnly) return mergeSpans(spans);
  if (on('shape')) {
    for (const re of KEY_BLOCKS) for (const m of s.matchAll(re)) spans.push([m.index, m.index + m[0].length, 'shape']);
    for (const re of KEY_FORMATS) for (const m of s.matchAll(re)) if ((m[1]?.match(TITLED)?.length || 0) < 2 && !FILLER.test(m[0])) spans.push([m.index, m.index + m[0].length, 'shape']);
  }
  for (const m of on('url') || on('assignment') ? s.matchAll(URL_PASSWORD) : []) {
    const kind = LOCAL.test(m[3]) || PLACEHOLDER.test(m[2]) || STOCK.has(m[2].toLowerCase()) ? 'assignment' : 'url', at = m.index + m[1].length;
    if (on(kind)) spans.push([at, at + m[2].length, kind]);
  }
  if (on('said')) saidSecrets(s, spans);
  if (on('assignment')) {
    for (const re of [LIKE_KEY, BEARER]) for (const m of s.matchAll(re)) spans.push([m.index + m[1].length, m.index + m[0].length, 'assignment']);
    // `name = value`: only when the name says secret and the value looks like a credential.
    for (const m of s.matchAll(ASSIGNMENT)) if (secretName(m[2]) && credentialLike(m[3])) spans.push([m.index + m[1].length, m.index + m[0].length, 'assignment']);
  }
  if (on('random')) for (const [a, b] of randomTokens(s)) spans.push([a, b, 'random']);
  return mergeSpans(spans).filter((f) => s.slice(f.start, f.end) !== REMOVED); // what was taken out already
}

/** The kinds code acts on by itself. @type {SecretKind[]} */
export const CERTAIN = ['env', 'shape', 'url'];
// An id nobody has to look at: a UUID, a commit.
const PLAIN_ID = /(?<![0-9a-z])(?:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|[0-9a-f]{40})(?![0-9a-z])/gi;
// A short one (recovery codes, a generated password): letters and digits that change places three times or more.
const SHORT = /(?<![\w-])(?=(?:[a-z]+\d+|\d+[a-z]+){2})[a-z0-9]{10,19}(?![\w-])/gi;
// What may be a secret and may not: the agent judges it. Without what is certain.
/** @param {string} text @param {{ envValues?: EnvValue[], sure?: SecretSpan[] }} [opts] @returns {SecretSpan[]} */
export function maybeSecrets(text, { envValues = [], sure = findSecrets(text, { envValues, kinds: CERTAIN }) } = {}) {
  const found = [...findSecrets(text, { kinds: ['assignment', 'said'] }), ...findSecrets(String(text).replace(PLAIN_ID, (id) => ' '.repeat(id.length)), { kinds: ['random'] })];
  for (const m of String(text).matchAll(SHORT)) found.push({ start: m.index, end: m.index + m[0].length, kind: 'random' });
  return mergeSpans(found.map((f) => [f.start, f.end, f.kind])).filter((f) => !sure.some((x) => f.start < x.end && x.start < f.end));
}

/** Each kind of match in the person's words: never the value, nor a part of it. @type {Record<SecretKind, string>} */
export const KIND = {
  env: 'a value from .env',
  shape: 'a known key format',
  url: 'the password in a URL',
  assignment: 'a value given under a name like token or password',
  said: 'a value given as a password or key',
  random: 'a random-looking string',
};
// Where something certain stands and what it is, for a refusal ("line 4, a known key format"); '' when nothing is.
// only: the lines that count (what a write adds). kinds, scope: as for findSecrets.
/** @param {string} text @param {{ envValues?: EnvEntry[], only?: (line: string) => boolean, kinds?: SecretKind[], scope?: 'knowledge'|'code' }} [opts] */
export function certainAt(text, { envValues = [], only = () => true, kinds = CERTAIN, scope } = {}) {
  const lines = String(text).split('\n');
  const places = findSecrets(text, { envValues, kinds, scope }).flatMap((f) => {
    const first = text.slice(0, f.start).split('\n').length, last = first + text.slice(f.start, f.end).split('\n').length - 1;
    const names = f.kind === 'env' ? envNamesIn(text.slice(f.start, f.end), envValues) : [];
    return lines.slice(first - 1, last).some(only) ? [`line ${first}, ${names.length ? `the value of ${names.join(', ')} from .env` : KIND[f.kind]}`] : [];
  });
  return [...new Set(places)].join('; ');
}

// Overlapping finds are one, named by the surest kind of match.
/** @type {SecretKind[]} */
const SUREST = ['env', 'shape', 'url', 'assignment', 'said', 'random'];
/** @param {Span[]} spans */
function mergeSpans(spans) {
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  /** @type {SecretSpan[]} */
  const merged = [];
  for (const sp of spans) {
    const last = merged[merged.length - 1];
    if (last && sp[0] <= last.end) {
      last.end = Math.max(last.end, sp[1]);
      if (SUREST.indexOf(sp[2]) < SUREST.indexOf(last.kind)) last.kind = sp[2];
      continue;
    }
    merged.push({ start: sp[0], end: sp[1], kind: sp[2] });
  }
  return merged;
}

// kinds: what kinds of match were removed, the surest first.
/** @param {string} text @param {FindOptions} [opts] @returns {{ text: string, removed: number, kinds: SecretKind[] }} */
export function redact(text, opts) {
  const s = String(text);
  const found = findSecrets(s, opts);
  if (!found.length) return { text: s, removed: 0, kinds: [] };
  return { text: takeOut(s, found), removed: found.length, kinds: kindsOf(found) };
}
const UNSEEN = /[\s\p{Default_Ignorable_Code_Point}]/u;
/** A text without the .env values in it that it breaks with a space or a new line, or that have some themselves: both are compared without any, and without characters nobody sees. Of a sure one also a longer piece; any other only whole and as words of its own. @param {string} text @param {EnvValue[]} [envValues] */
export function withoutBroken(text, envValues = []) {
  const s = String(text), at = [], bare = [];
  let i = 0;
  for (const c of s) { if (!UNSEEN.test(c)) for (let k = 0; k < c.length; k++) { at.push(i + k); bare.push(c[k]); } i += c.length; }
  const all = bare.join('');
  /** @type {Span[]} */
  const spans = [];
  for (const e of envValues) {
    const sure = typeof e === 'string' || e.strong, v = (typeof e === 'string' ? e : e.value).replace(/[\s\p{Default_Ignorable_Code_Point}]+/gu, '');
    if (v.length < 8) continue;
    const n = sure ? Math.min(v.length, WINDOW) : v.length;
    for (let k = 0; k + n <= v.length; k++) {
      const w = v.slice(k, k + n);
      for (let j = all.indexOf(w); j >= 0; j = all.indexOf(w, j + 1)) if (sure || (!isTokenChar(s[at[j] - 1]) && !isTokenChar(s[at[j + n - 1] + 1]))) spans.push([at[j], at[j + n - 1] + 1, 'env']);
    }
  }
  return takeOut(s, mergeSpans(spans));
}
/** @param {string} s @param {SecretSpan[]} found */
function takeOut(s, found) {
  let out = '', at = 0;
  for (const f of found) { out += s.slice(at, f.start) + REMOVED; at = f.end; }
  return out + s.slice(at);
}
/** @param {SecretSpan[]} found */
const kindsOf = (found) => SUREST.filter((k) => found.some((f) => f.kind === k));

// One of the person's own files: what is certain is taken out, the rest stays and is listed (guesses: its line, 1-based,
// the string and its kind). skip: lines left alone.
/** @param {string} text @param {{ envValues?: EnvValue[], skip?: (line: string) => boolean }} [opts] */
export function splitGuesses(text, { envValues = [], skip = () => false } = {}) {
  const sure = findSecrets(text, { envValues, kinds: CERTAIN }), maybe = maybeSecrets(text, { sure });
  let removed = 0, from = 0;
  /** @type {number[]} */
  const lines = [];
  /** @type {SecretKind[][]} */
  const kinds = [];
  /** @type {{ line: number, value: string, kind: SecretKind }[]} */
  const guesses = [];
  const out = text.split('\n').map((l, i) => {
    const at = from;
    from += l.length + 1;
    if (!l.trim() || skip(l)) return l;
    // The part of each find that is in this line.
    const here = (/** @type {SecretSpan[]} */ found) => found.filter((f) => f.start < at + l.length && f.end > at).map((f) => ({ ...f, start: Math.max(0, f.start - at), end: Math.min(l.length, f.end - at) }));
    for (const f of here(maybe)) guesses.push({ line: i + 1, value: l.slice(f.start, f.end), kind: f.kind });
    const cut = here(sure);
    if (!cut.length) return l;
    removed += cut.length;
    lines.push(i + 1);
    kinds.push(kindsOf(cut));
    return takeOut(l, cut);
  }).join('\n');
  return { text: out, removed, lines, kinds, guesses };
}

// Redact every string inside a JSON-like value.
/** @template T @param {T} value @param {FindOptions} [opts] @returns {{ value: T, removed: number }} */
export function redactDeep(value, opts) {
  let removed = 0;
  /** @type {(v: unknown) => unknown} */
  const walk = (v) => {
    if (typeof v === 'string') { const r = redact(v, opts); removed += r.removed; return r.text; }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { value: /** @type {T} */ (walk(value)), removed }; // the same shape: only text inside strings changes
}
