// A memory's id names a file, not a rule: two shared spaces can hold the same id (a copy, an edit).
// Looking something up by id alone has let an unrelated file end, decline or hide a rule. So every
// place that does it is listed here with why it is right; anything else is keyed by space and file
// (keyOf), with the id alone read only as an earlier version's record (namesOf, listed).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CODE, REPO } from '../helpers.mjs';

const ID = String.raw`(?:(?<![\w$.])id(?![\w$:'"(])|[\w$?]+(?:\.[\w$?]+)*\.meta\.id\b)`;
const LOOKUPS = [
  String.raw`\[[^\][]*${ID}[^\][]*\]`, // map[id], map[`${id}@…`]
  String.raw`\.(?:includes|has|get|set|add|delete|indexOf|hasOwn)\([^()]*${ID}`,
  String.raw`${ID}\s*(?:===|!==)|(?:===|!==)\s*${ID}`,
  String.raw`=>\s*${ID}\s*\)`, // a list of ids
  String.raw`\$\{${ID}\}[@:]`, // a key made of one
  String.raw`\.(?:read|update|end|teamRead|roomOf|readIn|updateOwn|updateIn)\([^()]*${ID}`,
  String.raw`\b(?:readMemory|findInRooms|endIn)\([^;]*${ID}`,
].map((p) => new RegExp(p));
const isLookup = (line) => !/^\s*(\/\/|\*|\/\*\*)/.test(line) && LOOKUPS.some((re) => re.test(line));

// [file, a part of the line, why it is right]
const ALLOWED = [
  ['core/store.js', 'return this.refused.has(id);', "this store's own files only (asShown): a file name is one rule there"],
  ['core/store.js', "this.refused = new Set(this.updateState('move-refused'", "this store's own file, whose move was refused"],
  // the id of a file in one known store or space
  ['core/cli.js', 'const own = readMemory(store.memDir, id, host.name);', "this machine's own file"],
  ['core/cli.js', 'm = here ? store.readIn(here, id) : null', 'in one space, for every space in turn'],
  ['core/cli.js', 'findInRooms(dataRoot, host.env, id, host.name, r.id)', 'in one space'],
  ['core/cli.js', 'const e = endIn(away.room, id);', 'the space the named rule is in'],
  ['core/cli.js', 'findInRooms(dataRoot, host.env, id, host.name, inRoom)', 'in one space'],
  ['core/cli.js', 'const e = endIn(sib.room, sib.m.meta.id);', 'a linked part, in its space'],
  ['core/cli.js', 'if (store.team.store.hasOwn(id)) throw', "whether one space has a file of that name"],
  ['core/route.js', 'const m = readMemory(path.join(r.dir,', 'in one space, for every space in turn'],
  ['core/route.js', 'const file = readMemory(path.join(r.dir,', 'the same file read again'],
  ['core/session.js', 'p.m.meta.id !== id || p.room.id !== room.id', 'space and id together'],
  ['core/session.js', 'unlike[`${room.id}:${id}`]', 'space and id together'],
  ['core/session.js', 'const file = readMemory(at.memDir, id, host.name);', 'in one space'],
  ['core/session.js', 'store.fromRoom(here, at.read(id), { scoped: false })', 'in one space'],
  ['core/session.js', 'at.updateOwn(id, at.ending(', 'in one space'],
  ['core/session.js', "const [id, space] = from.split('@');", 'space and id together'],
  ['core/session.js', 'r.store.hasOwn(id)', 'which spaces have the file'],
  ['core/session.js', 'markHere(store, project.root, `${id}@${r.id}`', 'space and id together'],
  ['core/session.js', 'r.store.update(id, (cur)', 'in one space'],
  ['core/store.js', 'export const keyOf', 'the key itself'],
  ['core/store.js', 'export const namesOf', 'the key, and the id as an earlier version noted it'],
  ['core/store.js', 'for (const id of new Set(rules.map((m) => m.meta.id)))', 'rekey: moving records an earlier version kept'],
  ['core/store.js', 'rules.filter((m) => m.meta.id === id).map(keyOf)', 'rekey'],
  ['core/store.js', 'moved[keys[0]] = moved[id]', 'rekey'],
  ['core/store.js', 'delete moved[id];', 'rekey'],
  ['core/store.js', 'const own = all[`${m.meta.id}@${room.id}`];', 'space and id together'],
  ['core/store.js', 'let earlier = all[m.meta.id];', "0.3.0's overlay, kept by id"],
  ['core/store.js', 'readMemory(r.store.memDir, id, this.hostName)', 'one space, for every other space in turn'],
  ['core/store.js', 'cur[id] = { ...cur[id], ...clean };', "shared_delivery off: 0.3.0's overlay"],
  // shared_delivery off: what 0.3.0 did.
  ['core/session.js', 'e.m.meta.id === m.meta.id', "a part 0.3.0 split off isn't its own sibling"],
  ['core/session.js', 'const k = twin ? `${keyOf(', 'space and id when two spaces have it; else the id, as 0.3.0 noted it'],
  ['core/session.js', 'markHere(store, project.root, space && has.length > 1', 'space and id when two spaces have it'],
  ['core/store.js', 'if (m.room) return this.readIn(m.room, m.meta.id);', "the memory's own space"],
  ['core/store.js', 'const own = readMemory(this.memDir, m.meta.id, this.hostName);', 'own file, read again'],
  ['core/store.js', 'return r ? this.readIn(r, id) : null;', 'teamRead: by id is what it is for'],
  ['core/store.js', 'const own = readMemory(this.memDir, id, this.hostName);', 'read: by id is what it is for'],
  ['core/store.js', 'return own ? this.asShown({ ...own, space: this.space }) : this.teamRead(id);', 'read'],
  ['core/store.js', 'const twin = this.delivery || this.rooms.some(', 'which other spaces have the file'],
  ['core/store.js', 'const room = this.rooms.length && !this.hasOwn(id) ? this.roomOf(id) : null;', 'update: by id is what it is for; callers that have the memory use updateMemory'],
  ['core/store.js', 'return room ? this.updateIn(room, id, patch) : this.updateOwn(id, patch);', 'update'],
  ['core/store.js', "return m.room ? this.updateIn(m.room, m.meta.id, patch)", "the memory's own space"],
  ['core/store.js', 'const key = `${id}@${room.id}`;', 'space and id together'],
  ['core/store.js', 'const was = this.readIn(room, id);', 'in one space'],
  ['core/store.js', 'const now = this.readIn(room, id);', 'in one space'],
  ['core/store.js', 'cur[key] = { ...cur[id], ...(cur[key] || {}), ...clean };', "0.3.0's overlay carried into the new key"],
  ['core/store.js', 'const r = room.store.updateOwn(id, patch);', 'in one space'],
  ['core/store.js', 'const cur = readMemory(this.memDir, id, this.hostName);', 'own file'],
  ['core/store.js', 'const raw = readMemory(memDir, id, this.hostName);', 'the file as stored, in its own store or space'],
  ['core/store.js', 'end(id, opts) { return this.update', 'by id is what it is for'],
  ['core/store.js', 'hasOwn(id) { return !!readMemory', 'own file'],
  ['core/store.js', '[root]: { ...cur[root], [id]:', 'markHere: the caller gives the key'],
  ['core/store.js', 'r.store.read(id)', 'which space teamRead reads'],
  ['core/store.js', 'readIn(room, id) { return', 'in one space'],
  ['core/store.js', 'const r = this.roomOf(id);', 'teamRead'],
  ['core/store.js', 'if (this.hasOwn(id)) fs.rmSync', "removing this store's own file"],
  ['core/store.js', 'export function readMemory(dir, id', 'one folder'],
  ['core/route.js', 'export function findInRooms(', 'every space in turn, or the one named'],
  ['core/shared-rules.js', 'here[`${m.meta.id}@${r.id}`]', 'space and id together'],
  // what an earlier version noted by id alone
  ['core/pending.js', 'here[m.meta.id]', "0.3.0's mark for a convention placed or declined"],
  ['core/session.js', 'seen.includes(`${m.meta.id}:${repo}`)', 'a decline 0.3.0 already told'],
  ['core/session.js', 'had.includes(c.meta.id)', "0.3.0's way of telling a pending convention once (docs/roadmap.md)"],
  ['core/session.js', 'cur.pending = [...new Set(', "0.3.0's way of telling a pending convention once"],
  ['core/session.js', 'session.pending = [...had,', "0.3.0's way of telling a pending convention once"],
  ['core/stats.js', '!ever.has(m.meta.id)', 'what came up, as an earlier version counted it'],
  ['core/cli.js', 'told.includes(id)', 'what was told, as an earlier version noted it'],
  // ids that are not a memory's
  ['core/remarks.js', 'l.find((r) => r.id === id)?.muted', 'a remark'],
  ['core/remarks.js', 'if (r.id !== id) return r;', 'a remark'],
  ['core/remarks.js', 'export function dropRemark', 'a remark'],
  ['core/repos.js', 'seen.has(id)', 'a repo'],
  ['core/repos.js', 'seen.add(id)', 'a repo'],
  ['core/route.js', 'if (seen.has(id)) return;', 'a repo'],
  ['core/route.js', 'seen.add(id); out.push(', 'a repo'],
  ['core/reverted.js', 'const [id, by, message', 'a commit'],
  ['core/session.js', 'Already decided: don', 'the words "--from <id>"'],
  ['core/stale.js', 'now.includes(id)', 'a name in code'],
  ['core/stale.js', 'oldNames.has(id)', 'a name in code'],
  ['core/store.js', 'yesFromSetting(data, id)', 'a space'],
  ['core/transports/git.js', 'const [, data, url, id', 'a space'],
  ['core/unused.js', 'for (const id of ids)', 'keys (keyOf), despite the name'],
  ['adapters/claude-code/setting.js', 'Object.hasOwn(all, id)', 'a plugin'],
  ['adapters/claude-code/setting.js', "id.startsWith('sutarta@')", 'a plugin'],
];

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.(js|cjs)$/.test(e.name) ? [path.join(dir, e.name)] : []));

test('nothing new looks a rule up by its id alone', () => {
  const used = new Set();
  const found = [];
  for (const file of CODE.flatMap(files)) {
    const rel = path.relative(REPO, file);
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, n) => {
      if (!isLookup(line)) return;
      const i = ALLOWED.findIndex(([f, part]) => f === rel && line.includes(part));
      if (i < 0) found.push(`${rel}:${n + 1}: ${line.trim()}`);
      else used.add(i);
    });
  }
  assert.deepEqual(found, [], 'a lookup by id alone: key it by space and file (keyOf, namesOf, listed), or list it here with why');
  assert.deepEqual(ALLOWED.filter((_, i) => !used.has(i)).map(([f, part]) => `${f}: ${part}`), [], 'listed, but no longer there');
});

test('the check sees the ways of doing it', () => {
  for (const line of ['if (told[m.meta.id]) return;', 'if (here[`${id}@x`]) continue;', 'seen.includes(m.meta.id)', 'const known = new Set(rules.map((m) => m.meta.id));', 'if (a.meta.id === b) x();', 'store.update(hit.b.meta.id, patch);', 'told.has(id)']) assert.ok(isLookup(line), line);
  for (const line of ['seen.includes(keyOf(m))', 'out.push(`[${meta.id}]`);', 'list.sort((a, b) => (a.meta.id < b.meta.id ? -1 : 1));']) assert.ok(!isLookup(line), line);
});
