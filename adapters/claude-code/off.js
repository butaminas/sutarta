// @ts-check
// What would switch sutarta off in Claude Code: its plugin commands, enabledPlugins and disableAllHooks in a settings
// file, and the installed copy. That is the person's to do, so they are asked. Plain calls are read, as everywhere
// (docs/adr/0008); what a script or a variable does isn't seen, nor another claude started without hooks.
import fs from 'node:fs';
import path from 'node:path';
import { callsOf, undoes, writesInto } from '../../core/guards.js';
import { realish } from '../../core/repos.js';
import { configDir } from './knowledge.js';
import { commandsIn, pluginId, withoutTexts } from './setting.js';

/** @import { Env, ToolCall } from '../../core/host.js' */

const CLAUDE = /(?:^|[/(`])claude(?:\.exe)?$|(?:^|\/)claude-code(?:@[\w.-]*)?$|\/claude\/versions\/[\d.]+$/;
// The one an organisation sets for everyone on the machine.
const MANAGED = ['/Library/Application Support/ClaudeCode', '/etc/claude-code'].map((d) => path.join(d, 'managed-settings.json'));
// A shell line that writes a settings file is about this when it says so; what else it leaves out of the file isn't seen.
// Not one that turns it on: "disableAllHooks": false, or del(.disableAllHooks).
const SAYS_SO = new RegExp([
  /(?<!\bdel\([^()]*)disableAllHooks(?!["'\]\\]*\s*[:=]\s*false)/, /sutarta@[\w.-]+["'\]\\]*\s*[:=]\s*false/, /sutarta[^\n/]*\/[^\n/]*false/, // sed s/…sutarta…/…false/
  /\bdel\([^()]*enabledPlugins(?:[^()]*sutarta[^()]*)?\s*\)/, /sutarta[^\n/]*\/d\b/,
].map((r) => r.source).join('|'));
const read = (/** @type {string} */ file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };

/** What one of Claude Code's own commands would do to sutarta, '' when nothing. @param {string} command @param {string} market */
function byCommand(command, market) {
  for (const argv of callsOf(command, CLAUDE)) {
    const at = argv.findIndex((w) => /^plugins?$/.test(w));
    const args = argv.slice(at + 1), [verb = '', ...of] = args.filter((w) => !w.startsWith('-'));
    if (at < 0 || args.some((w) => /^(?:-h|--help|--dry-run)$/.test(w))) continue;
    const us = of.some((w) => /^sutarta(?:@|\W*$)/i.test(w));
    if (verb === 'disable' && (us || args.some((w) => /^(?:-a|--all)$/.test(w)))) return 'switches sutarta off';
    if (/^(?:uninstall|remove|rm)$/.test(verb) && us) return `uninstalls sutarta${args.includes('--keep-data') ? '' : ', and may delete the holds, blocks and notes it keeps for you'}`;
    if (/^(?:prune|autoremove)$/.test(verb)) return 'removes plugins that came with others, which can be sutarta';
    if (verb === 'marketplace' && /^(?:remove|rm)$/.test(of[0] || '') && of.slice(1).includes(market)) return 'removes the marketplace sutarta came from, and sutarta with it';
  }
  return '';
}

/** Two objects that differ in the order of their keys say the same. @param {string} _ @param {unknown} v */
const inOrder = (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
/** What a settings file, or Claude Code's list of plugins or marketplaces, says of sutarta. @param {string} text @param {string} market */
function says(text, market) {
  try {
    const all = JSON.parse(text.trim() || '{}'), of = (/** @type {object} */ o) => Object.entries(o || {}).filter(([k]) => /^sutarta@/.test(k));
    return {
      noHooks: all.disableAllHooks === true,
      off: of(all.enabledPlugins).some(([, v]) => v === false),
      on: of(all.enabledPlugins).some(([, v]) => v !== false),
      // Of a marketplace, where it is: whether it updates by itself is no matter here.
      from: [...[all.extraKnownMarketplaces?.[market], all[market]].map((m) => m && [m.source, m.installLocation]), ...of(all.plugins)].filter(Boolean).map((x) => JSON.stringify(x, inOrder)).join('\n'),
    };
  } catch { return { noHooks: /"disableAllHooks"\s*:\s*true/.test(text), off: /"sutarta@[^"]*"\s*:\s*false/.test(text), on: /"sutarta@[^"]*"\s*:\s*(?!false)\S/.test(text), from: '' }; }
}
/** What an edit takes from sutarta, '' when nothing. @param {{ before: string, after: string }} edit @param {string} market */
function byEdit({ before, after }, market) {
  const was = says(before, market), will = says(after, market);
  if (will.noHooks && !was.noHooks) return 'switches off all hooks, and sutarta with them';
  if ((will.off && !was.off) || (was.on && !will.on)) return 'switches sutarta off';
  return was.from && was.from !== will.from ? 'changes where Claude Code finds sutarta' : '';
}

/** What this call would do that switches sutarta off, for the person to decide, or null. @param {ToolCall} call @param {{ cwd: string, env: Env, transcriptPath: string|null, plugin: string }} at @returns {string|null} */
export function switchesOff(call, { cwd, env, transcriptPath, plugin }) {
  const home = configDir(transcriptPath, env), market = pluginId(env).split('@')[1];
  const lists = ['installed_plugins.json', 'known_marketplaces.json'].map((f) => path.join(home, 'plugins', f));
  const copy = /[\\/]plugins[\\/]cache[\\/]/.test(plugin) ? plugin : null; // a checkout the person works on is a project like any other
  const COPY = 'changes or removes the installed copy of sutarta, or what Claude Code needs to load it';
  if (call.kind === 'shell') {
    const lines = commandsIn(String(call.command || '')), does = lines.map((c) => byCommand(c, market)).find(Boolean);
    if (does) return does;
    const mine = [...new Set([cwd, env.CLAUDE_PROJECT_DIR || cwd])].flatMap((d) => ['settings.json', 'settings.local.json'].map((f) => path.join(d, '.claude', f)));
    if (SAYS_SO.test(String(call.command)) && lines.some((c) => writesInto(c, cwd, [path.join(home, 'settings.json'), ...mine, ...MANAGED]))) return 'changes whether Claude Code runs sutarta';
    // Many a line is about the whole project; only one that names this folder is asked about.
    const held = lines.some((c) => /\.claude\b/.test(c)) ? mine.filter((f) => says(read(f), market).on) : [];
    return lines.some((c) => undoes(c, cwd, { home, copy, files: [path.join(home, 'settings.json'), ...lists, ...held] }) || writesInto(c, cwd, [], lists)) ? COPY : null;
  }
  if (call.kind !== 'write' || !call.file) return null;
  const file = realish(path.resolve(cwd, call.file));
  if (copy && !path.relative(realish(copy), file).startsWith('..')) return COPY;
  const settings = MANAGED.map(realish).includes(file) || /^settings(?:\.local)?\.json$/i.test(path.basename(file)) && (/^\.claude/i.test(path.basename(path.dirname(file))) || path.dirname(file) === realish(home));
  return ((settings || lists.map(realish).includes(file)) && call.edit && byEdit(call.edit, market)) || null;
}

// About whether sutarta runs, on or off, and nothing else of sutarta.
const RUNS = /disableAllHooks|enabledPlugins[^\n]*sutarta|sutarta@[\w.-]+["'\]\\]*\s*[:=]\s*(?:true|false)/, MORE = /pluginConfigs|shared_space|SUTARTA_|\bconfigure\b|--config\b/;
/** Is this for the person to answer, or no matter, and not for the guard on where repos share rules (setting.js)? It switches sutarta off, or turns it on in another file than the person's own settings. @param {ToolCall} call @param {Parameters<typeof switchesOff>[1]} at */
export function onlyRuns(call, at) {
  const c = String(call.command || '');
  if (call.kind !== 'shell' || MORE.test(c) || !(RUNS.test(c) || SAYS_SO.test(c))) return false;
  return !!switchesOff(call, at) || !writesInto(withoutTexts(c), at.cwd, [path.join(configDir(at.transcriptPath, at.env), 'settings.json')]);
}
