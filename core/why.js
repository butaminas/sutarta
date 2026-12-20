// @ts-check
// `sutarta why <path>`: every rule about one file or folder, with who, why and what it does there. The
// file may be in another repo than the session's: the rules are those of the repo it is in, and of the
// repos around that one.
import { reach } from './shared-rules.js';
import path from 'node:path';
import { identify } from './project.js';
import { openStore, readIdentity, shownMeta } from './store.js';
import { chainOf, realish } from './repos.js';
import { hitsPath, conditionMet } from './rules.js';
import { inForce } from './check.js';
import { sharedRules } from './shared-rules.js';
import { provenanceLines, folderOf, stripFrontmatter } from './lines.js';
import { matchesAny } from './glob.js';
import { attribution } from './render.js';
import { whoami } from './project.js';
import { PROV, rulePart } from './text.js';

// A reason ends with one full stop, whether or not it was given with one.
const stop = (/** @type {string} */ t) => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);

/** @import { Host } from './host.js' */
/** @import { Memory } from './types.js' */

const ENDED_DAYS = 14;
const first = (/** @type {string} */ body) => body.split('\n')[0];

/** @param {string} target an absolute path, which needn't exist @param {{ host: Host, own: string }} at @returns {{ lines: string[], shown: string }} */
export function whyPath(target, { host, own }) {
  const real = realish(target);
  const roots = chainOf(real);
  if (!roots.length) roots.push(own);
  /** @type {string[]} */
  const out = [];
  let shown = '';
  for (const root of roots) {
    const rel = path.relative(root, real).split(path.sep).join('/') || '.';
    if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
    if (!shown) shown = rel;
    const where = roots.length > 1 ? ` (a rule of ${path.basename(root)})` : '';
    const me = whoami(root);
    const store = openStore(readIdentity(host.dataRoot || '', root) || identify(root), { data: host.dataRoot, env: host.env, push: 'none', hostName: host.name });
    const who = (/** @type {Memory} */ m) => `${attribution(shownMeta(m), { me })}. Why: ${stop(shownMeta(m).why || 'no reason was given')}${store.delivery && (m.room || m.meta.repos) ? ` Applies in ${reach(shownMeta(m)).applies}${reach(shownMeta(m)).said ? `; said in ${reach(shownMeta(m)).said}` : ''}.` : ''}`;
    // A glob that matched, as printed: the rule's cleaned globs where they differ from the stored ones.
    const glob = (/** @type {Memory} */ m, /** @type {'paths'|'files'} */ key, /** @type {string} */ found) => {
      const list = shownMeta(m)[key] || [];
      return JSON.stringify(list) === JSON.stringify(m.meta[key] || []) ? found : list.join(', ');
    };
    const add = (/** @type {Memory} */ m, /** @type {string} */ what, /** @type {string} */ does) => out.push(`- ${what}${where}: "${first(m.body)}"\n  ${who(m)}\n  ${does} Id: ${m.meta.id}.`);
    for (const m of inForce({ root, store, host, kind: ['hold', 'block', 'note'] })) {
      const { meta } = m;
      const found = hitsPath(rel, meta.kind === 'note' ? meta.files : meta.paths, root);
      if (!found) continue;
      const hit = glob(m, meta.kind === 'note' ? 'files' : 'paths', found);
      if (meta.kind === 'hold') add(m, 'On hold', `It covers ${hit}: ${host.words.agent} may read it and doesn't change it until: ${shownMeta(m).until || 'someone lifts it'}.`);
      else if (meta.kind === 'block') add(m, 'Blocked', `It covers ${hit}: ${meta.state === 'active' ? 'every change to it is stopped' : 'the first change to it is held back as a reminder, the next one is stopped'}. Only the person can lift it.`);
      else add(m, 'A fact to account for', 'It comes up when this file is worked on.');
    }
    // Decisions and conventions kept in a shared space: those for this folder, and those for all of it.
    for (const m of sharedRules(store, root, host)) {
      const hit = (m.meta.paths || []).length ? hitsPath(rel, m.meta.paths, root) : '';
      if (hit !== null) add(m, 'A shared rule', hit ? `It covers ${glob(m, 'paths', hit)}.` : 'It applies to the whole project.');
    }
    // Rules in the instruction files: the ones for this folder in full, the project-wide ones by number.
    for (const f of host.folderRules ? host.folderRules(root) : []) {
      if (!matchesAny(f.paths, rel) && !matchesAny(f.paths, `${rel}/x`)) continue;
      const body = stripFrontmatter(f.body).split('\n').map((l) => l.trim()).filter((l) => l && !/^#/.test(l));
      for (const l of body.slice(0, 12)) out.push(`- A rule for this folder${where}, in ${f.file}: ${said(l, me)}`);
    }
    let wide = 0;
    for (const l of provenanceLines(root, host.files)) {
      if ((host.folderRules ? host.folderRules(root) : []).some((f) => f.file === l.file)) continue;
      const folder = path.dirname(l.file) !== '.' && !host.files.ownDirs.includes(l.file.split('/')[0]) ? path.dirname(l.file) : folderOf(root, l.text, host.files.ownDirs);
      if (!folder) wide++;
      else if (rel === folder || rel.startsWith(`${folder}/`)) out.push(`- A rule for ${folder}/${where}, in ${l.file} line ${l.line}: ${said(l.text, me)}`);
    }
    if (wide) out.push(`- ${wide} rule${wide > 1 ? 's' : ''} for the whole project${where}, in ${host.files.main(root)}: ${wide > 1 ? 'they apply' : 'it applies'} here too.`);
    const now = Date.now();
    for (const m of store.list({ status: 'ended', kind: ['hold', 'block'] })) {
      if (m.meta.ended_at && now - new Date(m.meta.ended_at).getTime() < ENDED_DAYS * 864e5 && hitsPath(rel, m.meta.paths, root)) out.push(`- No longer in force${where}: "${first(m.body)}" (${attribution(shownMeta(m), { me })}) ended on ${String(m.meta.ended_at).slice(0, 10)}: ${shownMeta(m).ended_why || 'lifted'}.`);
    }
  }
  return { lines: out, shown: shown || target };
}

// A line of an instruction file, with its who and when read out.
/** @param {string} text @param {string|null} me */
function said(text, me) {
  const m = PROV.exec(text);
  if (!m) return `"${text.replace(/^[-*]\s+/, '')}"`;
  return `"${rulePart(text)}" (${m[1] === me ? 'you' : m[1]}, ${m[2]}). Why: ${stop(m[3] || 'no reason was given')}`;
}
