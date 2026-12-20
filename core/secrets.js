// @ts-check
// The secret filter. Nothing the plugin keeps may hold a secret (an .env value, a key, a token), so
// every write goes through redact() first, and the write guards use findSecrets() on what the agent is
// about to write into instruction files.
//
// Three kinds of evidence:
//   1. Values from the project's .env files. A *strong* value (random-looking, base64:, or long and
//      mixed) is matched whole, without a `base64:` prefix, and by any 12-character window (a slice
//      still leaks), everywhere. A *weak* one (a short value under a secret-sounding name, such as
//      DB_PASSWORD=hunter2) is matched whole, as a word, in knowledge only: the store, instruction
//      files, skills and the agent's own memory. In ordinary code a word like `postgres` is not a leak.
//   2. Known shapes: provider key prefixes, JWTs, PEM private keys, credentials in URLs, bearer
//      tokens, `NAME_TOKEN=value` assignments.
//   3. Long random-looking tokens (high entropy, letters mixed with digits).
// Ordinary values such as DB_PATH=data/app.sqlite or PORT=3000 are not secrets and stay usable.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { walkTree, walkScope, recorded, note, absent } from './walk.js';

/** @import { EnvEntry, EnvValue, SecretKind, SecretSpan } from './types.js' */
/** @typedef {[start: number, end: number, kind: SecretKind]} Span */
/** @typedef {{ envValues?: EnvValue[], scope?: 'knowledge'|'code', envOnly?: boolean, kinds?: SecretKind[]|null }} FindOptions */

export const REMOVED = '[removed]';
const WINDOW = 12;
const PIECE = WINDOW / 2;
// Does an .env name say its value is secret? One of its segments (split on _ - . and camelCase) is
// one of these words: API_KEY, dbPassword, GITHUB_TOKEN; not AUTHOR_NAME, SHIPPING_ZONE, MAX_TOKENS.
// The long words also count glued to what comes before (PGPASSWORD, NGROK_AUTHTOKEN). The rarer ones
// don't count before a suffix that says what the value is instead (SESSION_COOKIE_NAME).
const SECRET_SEGMENT = /(?:PASSWORD|PASSWD|SECRET|TOKEN)\d*$|^(?:PASS|PWD|APIKEY|KEY|PIN|AUTH|CREDENTIALS?|PRIVATE)\d*$/i;
const RARE_SEGMENT = /^(?:PASSPHRASE|PINCODE|PASSCODE|TOK|PW|OTP|DSN|COOKIE|SALT|SIGNATURE|CERT)\d*$/i;
const PIN_SEGMENT = /^(?:PIN|PINCODE|PASSCODE|OTP)\d*$/i;
const NOT_SECRET_SUFFIX = /_(?:NAME|PATH|URL|URI|FILE|DIR|TTL|LENGTH|LEN|HEADER|DRIVER|GUARD|HOST|PORT|TYPE|MODE|ENABLED|TIMEOUT|EXPIRY|EXPIRES|ID_FIELD|ALGO|ALGORITHM)$/i;
/** @param {string} name */
const segments = (name) => String(name).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').split(/[\s_.-]+/);

/** @param {string} name */
export function secretEnvName(name) {
  const parts = segments(name);
  return parts.some((x) => SECRET_SEGMENT.test(x)) || (!NOT_SECRET_SUFFIX.test(name) && parts.some((x) => RARE_SEGMENT.test(x)));
}
// A name whose value may be a plain number and still a secret.
/** @param {string} name */
const pinName = (name) => !NOT_SECRET_SUFFIX.test(name) && segments(name).some((x) => PIN_SEGMENT.test(x));
// The same, or a licence or serial: what the store treats as a secret's name.
/** @param {string} name */
const secretKey = (name) => secretEnvName(name) || /(?:^|_)(?:LICEN[CS]E|SERIAL)$/i.test(name);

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

const SHAPES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bglpat-[A-Za-z0-9_-]{16,}/g,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
  /\bbase64:[A-Za-z0-9+/]{16,}={0,2}/g,
];
// Groups: 1 = the part kept, 2 = the secret.
const KEEP_PREFIX = [
  /([a-z][a-z0-9+.-]*:\/\/[^\s:@/]*:)([^\s@/]+)(?=@)/gi,                  // a password inside a URL, before the @
  /(\b(?:Bearer|Basic|Token)\s+)((?=[A-Za-z0-9._~+/=-]*[0-9])[A-Za-z0-9._~+/=-]{12,}|[A-Za-z0-9._~+/=-]{20,})/g, // Authorization headers
  /(\b([A-Za-z][A-Za-z0-9_.-]*)["']?\s*[:=]\s*["']?)([^\s"'`,;]{8,})/g,  // name = value, when the name says secret
];

/** @param {string} s */
export function entropy(s) {
  const counts = new Map();
  for (const ch of s) counts.set(ch, (counts.get(ch) || 0) + 1);
  let h = 0;
  for (const n of counts.values()) { const p = n / s.length; h -= p * Math.log2(p); }
  return h;
}

// A segment made of words (CamelCase or acronyms) and short digit groups: a name, not a key.
const CAMEL = /^(?:[A-Z]?[a-z]{2,}|[A-Z]{2,}(?![a-z])|\d{1,4})+$/;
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

// Words and defaults that are no secret under any name: treating one as a secret damages every rule
// that says it (a path named postgres/, the admin screens).
const ORDINARY = new Set([...STOCK, 'password1', 'password123', 'passw0rd', 'p@ssw0rd', 'changeit', 'change_me', 'change-me', 'changethis', 'letmein1', 'qwerty123', 'admin123', 'root1234', 'rootroot', 'postgres123', 'secret123', 'secretkey', 'test1234', 'testtest', 'username', 'your-secret', 'your_secret',
  'test', 'tests', 'demo', 'dummy', 'sample', 'local', 'user', 'users', 'pass', 'main', 'node', 'token', 'bearer', 'basic', 'string', 'value', 'empty', 'app', 'api', 'web', 'dev', 'git', 'deploy']);
const BOOLEANISH = /^(?:true|false|null|none|yes|no|on|off|enabled|disabled|undefined)$/i;
/** @param {string} v */
const common = (v) => ORDINARY.has(v.toLowerCase()) || BOOLEANISH.test(v);
// A plain number (a port, a limit, an address) is a setting under every name but a PIN's.
const NUMBER = /^\d+(?:[.,:]\d+)*$/;
// A host, a path, or a URL without credentials: a setting too, unless it is a random value.
const STRUCTURAL = [
  /^(?:(?:localhost|(?:[a-z0-9-]+\.)+[a-z]{2,})(?::\d+)?|[a-z0-9-]+:\d+)$/i,
  /^(?:~|\.{1,2})?\//,
  /^[a-z][a-z0-9+.-]*:\/\/[^\s/?#@]*(?:[/?#]\S*)?$/i,
];
// Is this value, under this name, a secret at all? Under a secret name: 4 characters or more and no
// common default. Under any other: 8 or more, no common word, and not structural.
/** @param {string} v @param {string} [key] */
export const secretValue = (v, key = '') => !common(v) && (!NUMBER.test(v) || pinName(key)) && (secretKey(key)
  ? v.length >= 4
  : v.length >= 8 && (firmValue(v) || !STRUCTURAL.some((re) => re.test(v))));
// The user and password of a URL (user:pass@) are secrets however short and under whatever name. The
// URL itself is caught at any length (KEEP_PREFIX); alone, from 3 characters and unless a common word.
/** @param {string} v */
const credential = (v) => v.length >= 3 && !common(v);

// A secret given in words: "the staging DB password is bluefish43", "PIN: 4821", "the API key for
// prod is `abc…`". The value must look like one (a digit, mixed case, or quoted), so "the password is
// required" or "the token is in the vault" are not secrets.
const SAID = /\b(pass(?:word|wd|phrase|code)?|pwd|pin|token|secret|(?:api|access|secret|private|licen[cs]e|deploy)[ _-]?key|credentials?|otp)\b((?:\s+(?:for|of|on|to|in|at)\s+(?:the\s+)?[\w.-]+(?:\s+[\w.-]+)?)?\s*(?:is|was|are|=|:|reads|equals|-)\s*(?:now\s+|still\s+|just\s+|always\s+)?)(["'`]?)([^\s"'`,;()]{3,})\3/gi;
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

// Installed or built code and tool caches: no project keeps its own secrets there.
const ENV_SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'venv', 'target', '__pycache__', '.git', '.venv', '.svn', '.hg', '.next', '.nuxt', '.output', '.cache', '.gradle', '.terraform', '.turbo', '.yarn', '.pnpm-store', '.tox']);
// A safety bound on one repo's walk, not a cap: past it the set is incomplete and nothing new is kept.
export const MAX_ENV_DIRS = 50000;

// What keeps the set of known values from being complete: a file or folder that may hold some and
// couldn't be read.
/** @type {Set<string>|null} */
let gaps = null;
/** @param {string} what */
export function gap(what) { gaps?.add(what); }
/** @template T @param {() => T} fn @returns {{ value: T, gaps: string[] }} */
export function collectGaps(fn) {
  const had = gaps;
  const mine = new Set();
  gaps = mine;
  try { return { value: fn(), gaps: [...mine] }; } finally { gaps = had; if (had) for (const g of mine) had.add(g); }
}

const ENV_NAME = /^(?:\.env(?:\..+)?|.+\.env|\.envrc)$/;
/** @param {string} name */
const isEnvName = (name) => ENV_NAME.test(name) && !/\.(example|sample|template|dist)$/.test(name) && !/^\.env\.(example|sample|template)/.test(name);
/** @param {string} p */
const statOf = (p) => { try { return fs.statSync(p); } catch (e) { if (!absent(e)) gap(p); return null; } };
/** An env file's text, or null (said as a gap when it is there and can't be read). @param {string} p */
const envText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { if (!absent(e)) gap(p); return null; } };
/** @param {string} p */
const realOf = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
/** @param {string} name */
const entered = (name) => !ENV_SKIP.has(name);

// The env files of each root, with the folders they were found by. keepEnvLists: where that is kept
// between runs (store.js), so that a repo seen before is only stat'ed, not walked again. Paths and
// folder times only, never a value.
/** @typedef {{ v?: string, scope: string, dirs: [string, number|null][], files: string[] }} EnvList */
/** @type {{ load: (root: string) => EnvList|null, save: (root: string, list: EnvList) => void }|null} */
let lists = null;
/** @param {typeof lists} io */
export function keepEnvLists(io) { lists = io; }
// Within fn, each root's list is checked once.
/** @type {Map<string, string[]>|null} */
let pin = null;
/** @template T @param {() => T} fn @returns {T} */
export function pinned(fn) { const had = pin; pin = had || new Map(); try { return fn(); } finally { pin = had; } }
/** @param {[string, number|null][]} dirs */
const unchanged = (dirs) => dirs.every(([d, m]) => { const st = statOf(d); return st ? st.mtimeMs === m : m === null; });

// Which code finds .env files, by its own text: nobody has to remember to number it.
let scannerId = '';
const scanner = () => (scannerId ||= crypto.createHash('sha256').update(['./secrets.js', './walk.js'].map((f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('')).digest('hex').slice(0, 12));
/** @param {string} root @returns {string[]} */
function envFiles(root) {
  const had = pin?.get(root);
  if (had) return had;
  const scope = walkScope(root);
  const kept = lists?.load(root);
  let files;
  // A list another scanner made (an older build) may leave files out: walked again.
  if (kept && kept.v === scanner() && kept.scope === scope && kept.dirs.length && unchanged(kept.dirs)) files = kept.files;
  else {
    const found = recorded(() => collectGaps(() => findEnvFiles(root, scope === 'tree')));
    files = found.value.value;
    // A walk that missed something is not kept: walked again, until it can be read.
    if (!found.value.gaps.length) lists?.save(root, { v: scanner(), scope, dirs: found.dirs, files });
    else return files;
  }
  pin?.set(root, files);
  return files;
}
// Every folder of a git work tree but installed code and tool caches (ENV_SKIP); outside one, only the
// folder's own, so ~ and / are never walked. Links are followed: a .env that is one, a linked folder,
// and every linked checkout (an orchestrator's repos).
/** @param {string} root @param {boolean} tree */
function findEnvFiles(root, tree) {
  /** @type {string[]} */
  const out = [];
  /** @type {string[]} */
  const linked = [];
  if (!statOf(root)) { note(root, null); return out; }
  const top = realOf(root), home = realOf(os.homedir());
  // Home and / are never walked, and nothing is followed from them.
  const wide = (/** @type {string} */ p) => p === home || path.dirname(p) === p;
  let left = MAX_ENV_DIRS;
  /** @param {string} base @param {number} maxDepth */
  const walk = (base, maxDepth) => {
    const r = walkTree(base ? path.join(root, base) : root, {
      maxDepth,
      maxDirs: left,
      enter: (e) => entered(e.name),
      file: (e, rel) => {
        const at = base ? `${base}/${rel}` : rel;
        if (e.isSymbolicLink()) {
          const st = statOf(path.join(root, at));
          // A link to nothing yet: looked at again once it leads somewhere.
          if (!st) note(path.join(root, at), null);
          if ((!st || st.isFile()) && isEnvName(e.name)) out.push(at);
          else if (st?.isDirectory() && entered(e.name)) linked.push(at);
        } else if (e.isFile() && isEnvName(e.name)) out.push(at);
      },
    });
    left -= r.visited;
    if (r.capped) gap(`${root}: more than ${MAX_ENV_DIRS} folders`);
    r.unread.forEach(gap);
  };
  walk('', tree ? Infinity : 0);
  if (wide(top)) return out;
  // Outside a git work tree, only a checkout inside the folder is looked into, linked or not.
  if (!tree) {
    try {
      for (const e of fs.readdirSync(root, { withFileTypes: true })) {
        if (!(e.isDirectory() || e.isSymbolicLink()) || !entered(e.name)) continue;
        linked.push(e.name);
        if (e.isDirectory()) note(path.join(root, e.name), statOf(path.join(root, e.name))?.mtimeMs ?? null);
      }
    } catch (e) { if (!absent(e)) gap(root); }
  }
  const seen = new Set();
  // The list grows while it is read (a link inside a linked folder); each real folder is walked once.
  for (let i = 0; i < linked.length; i++) {
    const rel = linked[i];
    const real = realOf(path.join(root, rel));
    if (seen.has(real) || wide(real) || top === real || top.startsWith(real + path.sep)) continue;
    const checkout = !!statOf(path.join(real, '.git'));
    // A checkout is followed wherever it is; another folder only on the same disk, a few levels.
    if (!checkout && (!tree || statOf(real)?.dev !== statOf(top)?.dev)) continue;
    seen.add(real);
    walk(rel, checkout ? Infinity : 4);
  }
  return out;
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
    const text = envText(path.join(root, f));
    if (text !== null) for (const e of parseEnv(text)) out.push(e);
  }
  return out;
}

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
  let missed = false;
  for (const f of files) {
    const text = envText(path.join(root, f));
    if (text === null) { missed = true; continue; }
    for (const { key, value } of parseEnv(text)) {
      const u = urlParts(value);
      if (u.password && credential(u.password)) add(u.password, strongValue(u.password));
      for (const q of u.query) if (secretEnvName(q.key) && secretValue(q.value, q.key)) add(q.value, strongValue(q.value));
      if (!secretValue(value, key)) continue;
      const strong = strongValue(value, key);
      if (!strong && !secretEnvName(key)) continue;
      add(value, strong);
      const bare = value.replace(/^base64:/, '');
      if (bare !== value && bare.length >= 8) add(bare, true);
    }
  }
  /** @type {EnvEntry[]} */
  const list = [...values].map(([value, strong]) => ({ value, strong, firm: strong && firmValue(value) }));
  const named = new Map(); for (const e of envEntries(root)) named.set(e.value, e.key);
  for (const e of list) e.key = named.get(e.value) || [...named].find(([v]) => v.includes(e.value))?.[1];
  if (!missed) envCache.set(root, { stamp, values: list });
  return list;
}

// What may not go into instruction and memory files: envSecrets, plus every secret under a secret
// name, however weak it looks.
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
    if (!secretValue(value, key) || seen.has(value)) continue;
    if (!secretEnvName(key)) continue;
    seen.add(value);
    values.push({ value, strong: false, firm: false, key });
  }
  guardCache.set(root, { stamp, values });
  return values;
}

// What the plugin's own store must never hold: stricter again, because the store is kept between
// sessions and a rule there can always be worded without the value. On top of guardSecrets: a URL's
// user when it has a password, every query value, a licence or serial, and any value that mixes
// letters and digits (TOK=a1b2c3d4) unless its name says it is a name (AWS_REGION=eu-west-1). Paths,
// URLs without credentials and ordinary words stay usable (secretValue).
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
  const add = (/** @type {string} */ value, /** @type {string} */ key) => { if (!seen.has(value)) { seen.add(value); values.push({ value, strong: false, firm: false, key }); } };
  for (const { key, value } of envEntries(root)) {
    const u = urlParts(value);
    if (u.user && credential(u.user)) add(u.user, key);
    for (const q of u.query) if (secretValue(q.value, q.key)) add(q.value, key);
    const mixed = /\d/.test(value) && /[A-Za-z]/.test(value) && !/[/:.\s@]/.test(value) && !NAME_LIKE.test(key);
    if ((secretKey(key) || mixed) && secretValue(value, key)) add(value, key);
  }
  storeCache.set(root, { stamp, values });
  return values;
}

// A known value that is only an ordinary word (a URL's channel_binding=disallow): refused in what is
// kept, but not taken out of every sentence sutarta prints or a teammate wrote.
/** @param {EnvEntry} e */
export const ordinaryValue = (e) => !e.strong && /^[a-z-]+$/.test(e.value) && !secretEnvName(e.key || '');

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

// Returns [{start, end, kind}] sorted, merged. envValues: strings (strong) or {value, strong}.
// scope 'knowledge' (default) also matches weak .env values; scope 'code' doesn't.
// kinds: which detectors run ('env', 'shape', 'assignment', 'random'); the guards use it to tell a
// value with provenance (refused every time) from one that only looks random (refused once).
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
  // Every value known on the machine is looked for: the text's short pieces are listed once, so that a
  // value none of whose pieces is there costs a lookup, not a search.
  /** @type {Set<string>|null} */
  let pieces = null;
  const has = (/** @type {string} */ piece) => {
    if (!pieces) { pieces = new Set(); for (let i = 0; i + PIECE <= s.length; i++) pieces.add(s.slice(i, i + PIECE)); }
    return pieces.has(piece);
  };
  const absent = (/** @type {string} */ v) => v.length >= PIECE && !has(v.slice(0, PIECE));
  if (scope === 'knowledge' && on('env')) {
    for (const v of weak) {
      if (absent(v)) continue;
      let i = s.indexOf(v);
      while (i >= 0) {
        if ((!isTokenChar(s[i - 1]) || flagGlued(s, i)) && !isTokenChar(s[i + v.length])) spans.push([i, i + v.length, 'env']);
        i = s.indexOf(v, i + 1);
      }
    }
  }
  for (const v of on('env') ? strong : []) {
    let i = absent(v) ? -1 : s.indexOf(v);
    while (i >= 0) { spans.push([i, i + v.length, 'env']); i = s.indexOf(v, i + 1); }
    if (v.length >= WINDOW) {
      // Any WINDOW of the value holds one of its PIECE-long steps whole: only those around one that is
      // in the text are searched for.
      let from = 0;
      for (let m = 0; m + PIECE <= v.length; m += PIECE) {
        if (!has(v.slice(m, m + PIECE))) continue;
        for (let k = Math.max(from, m + PIECE - WINDOW); k <= m && k + WINDOW <= v.length; k++) {
          const w = v.slice(k, k + WINDOW);
          let j = s.indexOf(w);
          while (j >= 0) { const [a, b] = expandToken(s, j, j + WINDOW); spans.push([a, b, 'env']); j = s.indexOf(w, j + 1); }
          from = k + 1;
        }
      }
    }
  }
  if (envOnly) return mergeSpans(spans);
  if (on('shape')) for (const re of SHAPES) for (const m of s.matchAll(re)) spans.push([m.index, m.index + m[0].length, 'shape']);
  if (on('said')) saidSecrets(s, spans);
  KEEP_PREFIX.forEach((re, n) => {
    const kind = n === 2 ? 'assignment' : 'shape'; // a URL password or an Authorization header is a shape
    if (!on(kind)) return;
    for (const m of s.matchAll(re)) {
      let value = m[2];
      if (n === 2) {
        // `name = value`: only when the name says secret and the value looks like a credential.
        if (!secretName(m[2])) continue;
        value = m[3];
        if (!credentialLike(value)) continue;
      }
      const start = m.index + m[1].length;
      spans.push([start, start + value.length, kind]);
    }
  });
  if (on('random')) {
    for (const m of s.matchAll(/[A-Za-z0-9_\-+/=]{20,}/g)) {
      if (!looksRandom(m[0])) continue;
      if (/(?:\bsha(?:1|224|256|384|512)[:-]|\bcommit\s+|\brev(?:ision)?\s+)$/i.test(s.slice(Math.max(0, m.index - 12), m.index))) continue; // a digest or a commit
      spans.push([m.index, m.index + m[0].length, 'random']);
    }
  }
  return mergeSpans(spans);
}

/** @param {Span[]} spans */
function mergeSpans(spans) {
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  /** @type {SecretSpan[]} */
  const merged = [];
  for (const sp of spans) {
    const last = merged[merged.length - 1];
    if (last && sp[0] <= last.end) { last.end = Math.max(last.end, sp[1]); continue; }
    merged.push({ start: sp[0], end: sp[1], kind: sp[2] });
  }
  return merged;
}

/** @param {string} text @param {FindOptions} [opts] */
export function redact(text, opts) {
  const s = String(text);
  const found = findSecrets(s, opts);
  if (!found.length) return { text: s, removed: 0 };
  let out = '', at = 0;
  for (const f of found) { out += s.slice(at, f.start) + REMOVED; at = f.end; }
  out += s.slice(at);
  return { text: out, removed: found.length };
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
