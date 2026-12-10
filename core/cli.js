// sutarta: the command the agent runs (in its shell) to record, place, end and list project memories.
// Host details (data folder, wording, instruction files) come from the host object main() is given.
// Exit codes: 0 done; 2 a field is missing or wrong (stderr says what to add); 3 refused, it holds a
// secret; 4 refused once, it belongs elsewhere (stderr says how to override).
import fs from 'node:fs';
import path from 'node:path';
import { identify, whoami } from './project.js';
import { openStore, readIdentity, SecretError, shortHash, ID_RE } from './store.js';
import { attribution, localDate } from './render.js';
import { place, resolveWho, resolveWhen, Refusal } from './place.js';
import { provenanceLines } from './lines.js';
import { findSecrets, envNamesIn } from './secrets.js';
import { PROV, rulePart, normLine } from './text.js';
import { parseUntil, conditionMet, taskWords, noteTopics } from './rules.js';
import { commands as shellCommands } from './shell.js';
import { canonical, tooBroad } from './rules.js';
import { teamConfig, connect, describe, otherProjects, noteHint } from './team.js';
import { reposUnder } from './repos.js';

// A program name that resolves: a path to a file, or a name found on PATH.
function onPath(prog) {
  if (!prog || !/^[\w./+-]+$/.test(prog)) return false;
  if (prog.includes('/')) return fs.existsSync(prog);
  return String(process.env.PATH || '').split(path.delimiter).some((d) => { try { return fs.statSync(path.join(d, prog)).isFile(); } catch { return false; } });
}
import { splitGlobs, validGlob } from './glob.js';
import { unsaidWords, unsaidRefusal } from './heard.js';

// Whether the person's last message asks to share this project's memory ("share it with the team",
// "connect it", or a yes to the agent's question). Fails closed: a transcript that can't be read is no.
// Only the last message: "sync the lockfile" an hour ago is not a yes to pushing memory to a remote.
// 'yes!': a message that agreed to what was asked (host.heard marks it).
const SHARE_WORDS = ['share', 'shari', 'yes!'];
function askedToShare(host) {
  let heard = null;
  try { heard = host.lastHeard ? host.lastHeard() : null; } catch { /* unreadable */ }
  if (!heard) return false;
  return SHARE_WORDS.some((w) => heard.has(w)) || (heard.has('conne') && ['memor', 'share'].some((w) => heard.has(w)));
}
import { TEMP } from './text.js';

const HELP = (title) => `${title}

  sutarta place --kind decision|convention|lesson --text '…' --who '…' [--when '…'] --why '…' --where <folder>|all
      a lesson learned from a failure: --failed '<the command that failed>' instead of --who
      Where a lasting rule goes and the exact line to write. Writes nothing itself.
  sutarta remember --kind hold|task|moment|block|note --text '…' --who '…' [--when '…'] --why '…'
      hold:   --until '<what ends it>' --paths '<glob>[,<glob>]'
      task:   --task '<the kind of task, in the words people use>' [--trigger '<command>[,<command>]'] [--until '<when it ends>']
      moment: --before '<command>' --run '<the command that must run first>' [--until '<when it ends>']
      block:  --run '<commands that break the rule, comma-separated>' and/or --paths '<files it protects>' [--written '<file that already says so>']
      note:   --about '<topics, comma-separated>'  team mode: a fact the team's other repos must account for
      Keeps a rule that ends or applies only at one moment. The plugin brings it up by itself.
  sutarta end <id> --why '…'        a kept rule no longer applies
  sutarta list [--all] [--kind k]    what is recorded (--all includes ended ones)
  sutarta status                     where this project's memories are kept
  team mode only:
  sutarta remember … --audience me   keep it for yourself (personal, or only for today); default: the team
  sutarta move <id> --to team|me     share a memory with the team, or keep it just for yourself
  sutarta team status|connect [--team <url>] [--as <name>]  the team repos, and sharing this project's memory with one of them (--as: this repo is the listed repo <name>, reached under another URL, such as an ssh host alias)
`;

const BOOLEAN = new Set(['all', 'as-is', 'json']);

// After a change to the team clone: push it now, and say what happened.
function shareNote(store, { ended = false } = {}) {
  if (!store.team) return '';
  if (store.team.inFolder) return ended ? '' : ` Kept in the shared memory in ${store.team.dir}.`;
  const c = store.team.lastCommit || {};
  if (c.error) return ` Not shared: ${c.error}.`;
  const p = store.team.transport.send({ envValues: store.envValues });
  return p.error ? ` Saved for the team; the push failed (${p.error}) and is retried at the next session start.` : ' Shared with the team.';
}

// --flag value, --flag=value; boolean flags never take a value (so `--all hold` keeps `hold`).
export function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (BOOLEAN.has(k)) opt[k] = v === undefined ? true : !/^(0|false|no)$/i.test(v);
      else if (v !== undefined) opt[k] = v;
      else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) opt[k] = argv[++i];
      else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}

// The host this run serves (set by main).
let host = null;
const open = (project, opts) => openStore(project, { data: host.dataRoot, env: host.env, hostName: host.name, ...opts });

function projectHere(env = process.env) {
  const dir = env.SUTARTA_PROJECT_ROOT || process.cwd();
  const data = host.dataRoot;
  return (data && readIdentity(data, dir)) || identify(dir);
}

// Mark the current turn in the session scratch (read when the turn ends).
function markTurn(store, patch) {
  const sid = process.env.SUTARTA_SESSION;
  if (!sid) return;
  try { store.updateSession(sid, (cur) => { cur.turn = { ...(cur.turn || {}), ...patch }; }); } catch { /* best effort */ }
}

// When a rule with an end ends, as sutarta list shows it.
function endsWhen(meta) {
  if (meta.status === 'ended') return `ended ${String(meta.ended_at || '').slice(0, 10)}`;
  if (meta.branch) return `ends when ${meta.branch} is merged into ${meta.into}${meta.last_day ? ` or after ${meta.last_day}` : ''}`;
  if (meta.last_day) return `ends by itself after ${meta.last_day}`;
  return 'ends only with sutarta end';
}

const out = (s) => process.stdout.write(s.endsWith('\n') ? s : s + '\n');
const err = (s) => process.stderr.write(s.endsWith('\n') ? s : s + '\n');

const KEPT = {
  hold: { need: ['until', 'paths'], msg: "sutarta remember: a hold needs --until '<what ends it: a branch merged, a date, a file that appears>' and --paths '<what it covers>'" },
  task: { need: ['task'], msg: 'sutarta remember: a task rule needs --task \'<the kind of task it is for, e.g. "cutting a version">\'' },
  moment: { need: ['before', 'run'], msg: 'sutarta remember: a moment rule needs --before \'<the command it comes before, e.g. "git commit">\' and --run \'<the command that must run first>\'' },
  note: { need: ['about'], msg: "sutarta remember: a team note needs --about '<the topics that bring it up in the other repos, comma-separated, in the words someone working there would use: login, logout, user session>'" },
  block: { need: [], msg: "sutarta remember: a block needs --run '<every command that breaks the rule, comma-separated, as the project spells them (package scripts too)>' and/or --paths '<the files it protects>'" },
};
const list = (v) => String(v).split(',').map((x) => x.trim().replace(/^\.\//, '')).filter(Boolean);

const commands = {
  help() { out(HELP(host.words.title)); return 0; },

  status() {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const active = store.list().length, all = store.list({ status: null }).length;
    out(`project: ${project.root}\nstore: ${store.dir}\nmemories: ${active} active, ${all - active} ended\nnode: ${process.version}\n${describe(host.dataRoot, project, host.env, store.getState('team', {}).id || null)}`);
    return 0;
  },

  place({ opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const r = place(opt, { root: project.root, host, envValues: store.guardValues, heard: () => host.heard() });
    let hint = '';
    if (store.team) {
      const others = otherProjects(store.team.dir, store.team.names);
      if (others.length) hint = store.team.accepted
        ? `\nTeam mode: ${noteHint(others)} If it is one, run that instead of the edit above; if it only concerns this repo, make the edit.`
        : `\nTeam mode: ${store.team.url} also lists ${others.join(', ')}. If this is something those repos must account for, the person has to share this project first (sutarta team connect, with their yes); then record it as a team note (sutarta remember --kind note) instead of the edit above.`;
    }
    out(r.text + hint);
    markTurn(store, { placed: r.target, placed_line: shortHash(normLine(r.line)) });
    return 0;
  },

  remember({ opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const kind = opt.kind;
    if (['decision', 'convention', 'lesson'].includes(kind)) throw new Refusal(2, `sutarta remember: --kind ${kind} lives in the project's files. Use: sutarta place --kind ${kind} …`);
    if (!KEPT[kind]) throw new Refusal(2, 'sutarta remember: --kind must be hold, task, moment, block or note. For a decision, convention or lesson use: sutarta place');
    if (kind === 'note' && !store.team) throw new Refusal(2, "sutarta remember: a team note reaches the other repos of a team, and this project isn't in one (team mode is off, or no team.json lists it). A decision for this project goes to its files: sutarta place --kind decision …");
    if (kind === 'note' && !store.team.accepted) throw new Refusal(2, `sutarta remember: a team note is shared with every repo ${store.team.url} lists, and this project isn't shared from this machine yet. Ask the person; if they want it shared, run sutarta team connect, then this again. Otherwise record it for this project only: sutarta place --kind decision …`);
    if (!opt.text || opt.text === true) throw new Refusal(2, "sutarta remember: add --text '<the rule in one sentence, in the person's words>'");
    if (!opt.who || opt.who === true) throw new Refusal(2, "sutarta remember: add --who '<who said it>' (me = the person you are talking to)");
    if (!opt.why || opt.why === true) throw new Refusal(2, "sutarta remember: add --why '<the reason they gave>', or --why none if they gave none");
    if (unsaidWords(opt.why, () => host.heard()).length) throw new Refusal(2, unsaidRefusal('sutarta remember', opt.why));
    if (KEPT[kind].need.some((k) => !opt[k] || opt[k] === true)) throw new Refusal(2, KEPT[kind].msg);
    // A task or moment rule said for a while ("just for today") ends like a hold does.
    if ((kind === 'task' || kind === 'moment') && (!opt.until || opt.until === true)) {
      const t = TEMP.exec(String(opt.text));
      if (t) throw new Refusal(2, `sutarta remember: this ${kind} rule reads as temporary ("${t[0]}"). Add --until '<when it ends: today, Friday, a branch merged>' so it ends by itself. If it lasts after all, say so in --text.`);
    }
    if (kind === 'block' && typeof opt.run !== 'string' && typeof opt.paths !== 'string') throw new Refusal(2, KEPT.block.msg);
    const bad = typeof opt.paths === 'string' ? splitGlobs(opt.paths).find((g) => !validGlob(g)) : null;
    if (bad) throw new Refusal(2, `sutarta remember: --paths '${bad}' is not a glob I can read. Use folder/**, a file, or {a,b} with both braces.`);
    const all = typeof opt.paths === 'string' ? splitGlobs(opt.paths).find((g) => /^(?:\.\/?|\*+(?:\/\*+)*)$/.test(g.trim())) : null;
    if (all) throw new Refusal(2, `sutarta remember: --paths '${all}' covers every file, so it would stop all work. A ${kind} covers the folders or files it is about; a habit or preference ("keep commits to one file") is not a ${kind}. If it applies to one kind of task, it is a task rule (sutarta remember --kind task --task '<e.g. commit>', with --until '<when it ends>' if it is only for a while); if it lasts and applies to all work, it is a convention (sutarta place).`);
    const said = resolveWhen(opt.when ?? 'today');
    if (!said) throw new Refusal(2, `sutarta remember: --when '${opt.when}' is not a day I can resolve. Use today, yesterday, 'N days ago', a weekday name, or YYYY-MM-DD.`);
    const fields = [opt.text, opt.who, opt.why, opt.until, opt.paths, opt.task, opt.also, opt.before, opt.run, opt.trigger, opt.written, opt.about].filter((x) => typeof x === 'string');
    if (findSecrets(fields.join('\n'), { envValues: store.envValues }).length) {
      const names = envNamesIn(fields.join('\n'), store.envValues);
      throw new Refusal(3, `sutarta remember: the text holds what looks like a secret (${names.length ? `the value of ${names.join(', ')} from .env` : 'a password, key or token'}). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.`);
    }
    const me = whoami(project.root);
    const decided = String(resolveWho(opt.who, project.root)).split(/, | and /);
    const meta = { kind, decided_by: decided, said_at: said, recorded_by: me, why: /^none$/i.test(opt.why) ? null : opt.why };
    if (opt.audience !== undefined && !['me', 'team'].includes(opt.audience)) throw new Refusal(2, "sutarta remember: --audience is me (just for the person) or team.");
    // In team mode a kept rule is for the team unless it is personal; elsewhere every memory is personal.
    if (opt.audience === 'team' && store.team && !store.team.accepted) throw new Refusal(2, `sutarta remember: this project isn't shared from this machine yet (${store.team.url} lists it, but the person hasn't said yes). Ask them; if they want it shared, run: sutarta team connect. Or record it with --audience me.`);
    meta.audience = store.team && store.team.accepted && opt.audience !== 'me' ? 'team' : 'me';
    let ends = '';
    if (kind === 'hold') meta.paths = splitGlobs(opt.paths);
    if (['hold', 'task', 'moment'].includes(kind) && typeof opt.until === 'string') {
      meta.until = opt.until;
      const parsed = parseUntil(opt.until, { root: project.root });
      if (parsed.invalid) throw new Refusal(2, `sutarta remember: ${parsed.invalid} is not a date. Write it as YYYY-MM-DD.`);
      Object.assign(meta, parsed);
      ends = meta.branch ? ` It ends by itself once ${meta.branch} is merged into ${meta.into}${meta.last_day ? ` or after ${meta.last_day}` : ''}.`
        : meta.last_day ? ` It ends by itself after ${meta.last_day}.`
        : ` I can't tell when "${opt.until}" is over, so it stays until: sutarta end <id> --why '…'.`;
      if (conditionMet(meta, { root: project.root })) throw new Refusal(2, `sutarta remember: "${opt.until}" is already the case, so the ${kind} rule would end at once. Check the condition (a branch name as git knows it, a day still to come).`);
    }
    if (kind === 'task') {
      if (!taskWords(opt.task).length) throw new Refusal(2, `sutarta remember: --task '${opt.task}' has no word I can match a request against. Name the task as people ask for it, e.g. --task 'cut a release' --also 'ship, publish a version'.`);
      meta.task = opt.task;
      if (typeof opt.trigger === 'string') meta.trigger = opt.trigger;
      if (typeof opt.also === 'string') meta.also = opt.also;
    }
    if (kind === 'note') {
      const topics = noteTopics(opt.about);
      if (!topics.length) throw new Refusal(2, `sutarta remember: --about '${opt.about}' has only everyday words (user, server, test, page…), so it would come up in every session. Name the topics as specifically as someone working on them would: --about 'login, logout, user session' or 'horizon, queue workers'.`);
      meta.about = topics.join(', ');
      if (opt.audience === 'me') throw new Refusal(2, 'sutarta remember: a team note is for the team; for yourself, record nothing or a decision in this project (sutarta place).');
      ends = ` It comes up, for ${host.words.agent}, in every repo the team lists when the work touches: ${meta.about}.`;
    }
    if (kind === 'moment') {
      const prog = shellCommands(String(opt.before))[0]?.argv[0] || '';
      if (!onPath(prog)) throw new Refusal(2, `sutarta remember: --before '${opt.before}' doesn't start with a program I can find, so the rule could never fire. Give the command itself, e.g. --before 'git commit'.`);
      meta.before = opt.before; meta.run = opt.run;
    }
    if (kind === 'block') {
      meta.run = typeof opt.run === 'string' ? list(opt.run) : [];
      const broad = meta.run.find((r) => { const c = shellCommands(r); return c.length === 1 && tooBroad(canonical(c[0].argv)); });
      if (broad) throw new Refusal(2, `sutarta remember: --run '${broad}' would stop every use of that program. Give the command that breaks the rule, with its arguments (e.g. '${broad} <what it was run with>').`);
      meta.paths = typeof opt.paths === 'string' ? splitGlobs(opt.paths) : [];
      // A rule that was already written down was the reminder, and it failed: it blocks at once.
      // An unwritten one is watched: the next attempt is held back once, and a second breach blocks.
      const written = typeof opt.written === 'string' && fs.existsSync(path.resolve(project.root, opt.written)) ? opt.written : null;
      meta.written = written;
      meta.state = written ? 'active' : 'watch';
      meta.breaches = 1;
      ends = written
        ? ' It is in force now: what it covers is stopped before it runs. Only the person can lift it, in their own message.'
        : ' Next time, what it covers is held back once as a reminder; if it is broken again it is blocked.';
    }
    const saved_ = store.write(meta, String(opt.text));
    const saved = saved_.meta;
    if (kind === 'hold') { try { store.setHot(true); } catch { /* optional */ } }
    const shared = saved_.team ? shareNote(store) : store.team && !store.team.accepted ? ' Kept on this machine: sharing this project with the team needs the person\'s yes (sutarta team connect).' : store.team ? ' Kept for you only, not shared with the team.' : '';
    out(`Recorded ${kind} ${saved.id} (${attribution(saved, { me })}).${ends.replace('<id>', saved.id)}${shared} It is kept by the plugin and comes up by itself; don't also write it to ${host.words.keptElsewhere}.`);
    markTurn(store, { recorded: true });
    return 0;
  },

  end({ pos, opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const id = pos[0];
    const active = store.list();
    const listing = active.map(({ meta, body }) => `${meta.id} ${meta.kind} "${body.split('\n')[0].slice(0, 40)}"`).join('; ') || 'none';
    if (!id) throw new Refusal(2, `sutarta end: add the id. Active: ${listing}`);
    const cur = ID_RE.test(id) ? store.read(id) : null;
    if (!cur) throw new Refusal(2, `sutarta end: no memory ${id}. Active: ${listing}`);
    if (cur.meta.status === 'ended') { out(`Already ended on ${String(cur.meta.ended_at || '').slice(0, 10)}.`); return 0; }
    if (!opt.why || opt.why === true) throw new Refusal(2, "sutarta end: add --why '<what ended it>'");
    if (cur.meta.kind === 'block') {
      const sid = process.env.SUTARTA_SESSION;
      const turn = sid ? (store.getSession(sid).turn || {}) : {};
      if (!turn.unblock) throw new Refusal(4, 'sutarta end: only the person can lift a block, in their own message (for example "remove the block on the reset script"). Tell them what it stops and why; don\'t lift it for them.');
    }
    if (findSecrets(String(opt.why), { envValues: store.envValues }).length) throw new Refusal(3, 'sutarta end: the reason holds what looks like a secret. Run it again without the value.');
    const by = opt.who ? resolveWho(opt.who, project.root) : whoami(project.root);
    const r = store.end(id, { by, why: opt.why });
    out(`Ended ${id} (${cur.meta.kind}): "${cur.body.split('\n')[0]}". Reason: ${opt.why}.${r.team ? shareNote(store, { ended: true }).replace('Shared with', 'Ended for') : r.local ? ' Ended on this machine only: this project isn\'t shared from here, so the team still has it (to share: sutarta team connect).' : ''}`);
    markTurn(store, { recorded: true });
    return 0;
  },

  move({ pos, opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const id = pos[0], to = opt.to;
    if (!store.team) throw new Refusal(2, 'sutarta move: team mode is off for this project, so every memory is already just yours. (sutarta team status says why.)');
    if (!id || !['team', 'me'].includes(to)) throw new Refusal(2, 'sutarta move: give the id and --to team or --to me (sutarta list shows the ids).');
    const cur = ID_RE.test(id) ? store.read(id) : null;
    if (!cur || cur.meta.status !== 'active') throw new Refusal(2, `sutarta move: no active memory ${id} (sutarta list shows the ids).`);
    if (store.team.inFolder && (to === 'me' || !store.hasOwn(id))) { out(`${id} is already in the shared memory in ${store.team.dir}: with a folder, every memory of this project is kept there, for every agent on this machine. There is nothing to move.`); return 0; }
    if (to === 'team' && !store.team.accepted) throw new Refusal(2, `sutarta move: this project isn't shared from this machine yet. If the person wants it shared with ${store.team.url}: sutarta team connect, then move it.`);
    if ((cur.meta.audience === 'team') === (to === 'team')) { out(`${id} is already ${to === 'team' ? 'shared with the team' : 'just yours'}.`); return 0; }
    if (to === 'me' && cur.meta.kind === 'block') {
      const sid = process.env.SUTARTA_SESSION;
      if (!(sid ? (store.getSession(sid).turn || {}) : {}).unblock) throw new Refusal(4, 'sutarta move: taking a block out of the team memory lifts it for everyone; only the person can do that, in their own message.');
    }
    const { id: _id, status: _s, audience: _a, repo: _r, ...rest } = cur.meta;
    if (to === 'team') {
      const r = store.write({ ...rest, id: cur.meta.id, audience: 'team' }, cur.body);
      store.remove(cur.meta.id);
      out(`Moved ${id} to the team memory (${cur.meta.kind}: "${cur.body.split('\n')[0]}").${r.team ? shareNote(store) : ''}`);
    } else {
      const by = whoami(project.root);
      const { meta: mine } = store.write({ ...rest, audience: 'me' }, cur.body);
      store.end(id, { by, why: 'moved to personal' });
      out(`Kept just for you as ${mine.id}; ended in the team memory.${shareNote(store).replace('Shared with', 'Ended for')}`);
    }
    if (cur.meta.kind === 'hold') { try { store.setHot(true); } catch { /* optional */ } }
    markTurn(store, { recorded: true });
    return 0;
  },

  team({ pos, opt }) {
    const project = projectHere();
    const sub = pos[0] || 'status';
    if (sub === 'status') {
      let acc = null; try { acc = open(project, { push: 'none' }).getState('team', {}).id || null; } catch { /* none */ }
      let text = describe(host.dataRoot, project, host.env, acc);
      // A folder that isn't a repo (a workspace of checkouts): the repos in it, each with its own memory.
      if (!project.git) { const under = reposUnder(project.root); if (under.length) text += `\nthis folder is not a git repo; the repos in it: ${under.map((r) => path.relative(project.root, r)).join(', ')} (each is matched on its own)`; }
      out(text);
      return 0;
    }
    if (sub === 'connect') {
      const cfg = teamConfig(host.env, { dataRoot: host.dataRoot });
      if (!cfg) throw new Refusal(2, `sutarta team connect: team mode is off. ${host.words.teamOff}`);
      if (cfg.error) throw new Refusal(2, `sutarta team connect: ${cfg.error}`);
      const store = open(project, { push: 'none' });
      // A git repo takes this project's memory off the machine: only when the person asked for it.
      const consent = (t) => (t.kind !== 'folder' && !askedToShare(host) ? `sending this project's memory to ${t.url} needs the person's own yes, and they haven't asked for it in this conversation. Ask them; run this again once they say so.` : null);
      const r = connect(host.dataRoot, cfg, project, { name: typeof opt.name === 'string' ? opt.name : null, join: typeof opt.join === 'string' ? opt.join : null, as: typeof opt.as === 'string' ? opt.as : null, team: typeof opt.team === 'string' ? opt.team : null, envValues: store.envValues, consent });
      if (r.error) throw new Refusal(r.refused ? 2 : 1, `sutarta team connect: ${r.error}`);
      const others = otherProjects(r.dir, [r.name]);
      if (r.inFolder) {
        out(`This project now uses the shared memory in ${r.dir} as "${r.name}"${r.already ? ' (it was already listed)' : ''}. Holds, task and moment rules, blocks and notes recorded from now on are kept there, where every agent on this machine reads them, and notes reach the other repos it lists. It stays on this machine. To move one recorded earlier: sutarta move <id> --to team.${others.length ? ` ${noteHint(others)}` : ''}`);
        return 0;
      }
      store.setState('team', { id: r.id, url: r.url, name: r.name, at: new Date().toISOString() });
      out(`This project is now shared as "${r.name}" with ${r.url}${r.already ? ' (that team already listed it; from now on this machine shares too)' : ''}. Holds, task and moment rules and blocks recorded from now on are shared${r.already || r.pushed ? '' : ` (the push failed: ${r.pushError}; it is retried at the next session start)`}. To share one recorded earlier: sutarta move <id> --to team. Everyone with access to that team repo reads them, also people who can't open this project's own repo.${others.length ? ` ${noteHint(others)}` : ''}`);
      return 0;
    }
    throw new Refusal(2, 'sutarta team: status or connect');
  },

  list({ opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const items = store.list({ status: opt.all ? null : 'active', kind: typeof opt.kind === 'string' ? opt.kind : null });
    // Team notes from the team's other repos (active ones), after this project's own.
    if (!opt.kind || opt.kind === 'note') { try { const have = new Set(items.map((m) => m.meta.id)); items.push(...store.notes().filter((m) => !have.has(m.meta.id))); } catch { /* none */ } }
    const native = opt.kind ? [] : provenanceLines(project.root, host.files);
    if (!items.length && !native.length) { out('No memories recorded for this project.'); return 0; }
    const me = whoami(project.root);
    for (const { meta, body } of items) {
      const until = meta.until ? `; until: ${meta.until} (${endsWhen(meta)})` : '';
      const extra = meta.kind === 'hold' ? ` covers ${(meta.paths || []).join(', ')}${until}`
        : meta.kind === 'task' ? ` for: ${meta.task}${until}`
        : meta.kind === 'moment' ? ` before: ${meta.before}${until}`
        : meta.kind === 'note' ? ` about: ${meta.about}${meta.repo ? `; from ${meta.repo}` : ''}`
        : meta.kind === 'block' ? ` ${meta.state === 'active' ? 'blocks' : 'watches'}: ${[...(meta.run || []), ...(meta.paths || [])].join(', ')}` : '';
      const who = store.team ? (meta.audience === 'team' ? '  [team]' : '  [just you]') : '';
      out(`${meta.id}  ${meta.kind}${meta.status === 'ended' ? ' (ended)' : ''}${who}  ${attribution(meta, { me })}${extra}\n  ${body.split('\n')[0]}`);
    }
    if (native.length) {
      out('Recorded in project files:');
      for (const n of native) {
        const m = PROV.exec(n.text);
        out(`  ${n.file}:${n.line}  ${rulePart(n.text).slice(0, 80)}  (${m[1]}, ${m[2]})`);
      }
    }
    return 0;
  },
};

// The options each command takes. Any other is refused (exit 2), so a flag this version doesn't know
// is never silently dropped (a hold given --repos by a newer skill would otherwise apply everywhere).
const FLAGS = {
  help: [], status: [],
  place: ['kind', 'text', 'who', 'when', 'why', 'where', 'failed', 'as-is'],
  remember: ['kind', 'text', 'who', 'when', 'why', 'until', 'paths', 'task', 'trigger', 'before', 'run', 'written', 'about', 'also', 'audience'],
  end: ['who', 'why'],
  move: ['to', 'why'],
  team: ['team', 'as', 'join', 'name'],
  list: ['all', 'kind', 'json'],
};

// host: the host object (core/host.js) the adapter built for this run.
export async function main(argv, { host: h }) {
  host = h;
  const { pos, opt } = parseArgs(argv);
  const name = pos.shift() || 'help';
  const cmd = commands[name];
  if (!cmd) { err(`sutarta: unknown command "${name}". Run: sutarta help`); return 2; }
  const unknown = Object.keys(opt).filter((k) => !(FLAGS[name] || []).includes(k));
  if (unknown.length) { err(`sutarta ${name}: unknown option${unknown.length > 1 ? 's' : ''} ${unknown.map((k) => `--${k}`).join(', ')}: nothing was done. Run: sutarta help`); return 2; }
  if (name !== 'help') {
    if (!host.dataRoot) { err(`sutarta: ${host.words.noData}`); return 1; }
  }
  try {
    return cmd({ pos, opt });
  } catch (e) {
    if (e instanceof Refusal) { err(e.message); return e.code; }
    if (e instanceof SecretError) { err(`sutarta ${name}: the text holds what looks like a secret (a password, key, token or .env value). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.`); return 3; }
    throw e;
  }
}

export { localDate };
