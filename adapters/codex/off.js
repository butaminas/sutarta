// @ts-check
// What would switch sutarta off in Codex: its plugin commands, what its config.toml says of sutarta, of plugins and of
// hooks, and the installed copy. Codex can't ask the person from a hook, so a plain call that does it is refused, with
// the command for their own terminal. What a script or a variable does isn't seen (docs/adr/0008), nor another codex
// started without hooks.
import path from 'node:path';
import { callsOf, undoes, writesInto } from '../../core/guards.js';
import { realish } from '../../core/repos.js';
import { commandsIn } from '../claude-code/setting.js';

/** @import { ToolCall } from '../../core/host.js' */

const REMOVE = 'codex plugin remove sutarta@sutarta';
const refusal = (/** @type {string} */ does, /** @type {string} */ run) => `sutarta: this ${does}, which is the person's to do, and they can't be asked here. Nothing in this call ran. If they asked for it, give them this for their own terminal: ${run}`;
const CODEX = /(?:^|[/(`])codex(?:\.exe)?$|^@openai\/codex(?:@[\w.-]*)?$/;
const FEATURE = /^(?:codex_)?hooks$|^plugins$/; // codex_hooks: the old name of hooks
// A shell line that writes config.toml is about this when it says so; what else it leaves out of the file isn't seen.
// "enabled" alone is about every table, unless the line only adds to the file or names an MCP server.
const SAYS_SO = /^(?![^]*\btrue\b(?![^]*\bfalse\b))[^]*(?:sutarta@|marketplaces\.\W*sutarta)|(?:hooks|plugins)["']?\s*=\s*false|^(?![\s\S]*(?:mcp_servers|>>))[\s\S]*\benabled\b[^\n]*\bfalse\b/;

/** What one of Codex's own commands would do to sutarta, or null. @param {string} command @param {string} market */
function byCommand(command, market) {
  for (const argv of callsOf(command, CODEX)) {
    const at = argv.findIndex((w) => /^(?:plugin|features)$/.test(w));
    const args = argv.slice(at + 1), [verb = '', ...of] = args.filter((w) => !w.startsWith('-'));
    if (at < 0 || args.some((w) => /^(?:-h|--help)$/.test(w))) continue;
    if (argv[at] === 'features') { const f = of.find((w) => FEATURE.test(w)); if (verb === 'disable' && f) return refusal(`switches off all ${f === 'plugins' ? f : 'hooks'} in Codex, and sutarta with them`, `codex features disable ${f}`); }
    else if (verb === 'remove' && /^sutarta(?:@|\W*$)/i.test(of[0] || '')) return refusal('takes sutarta out of Codex', REMOVE);
    else if (verb === 'marketplace' && of[0] === 'remove' && of.slice(1).includes(market)) return refusal('removes the marketplace sutarta came from', `codex plugin marketplace remove ${market}`);
  }
  return null;
}

/**
 * What a config.toml says of sutarta, and which hooks or plugins it switches off: each line with the table it is in.
 * @param {string} text @param {string} market
 */
function says(text, market) {
  let table = '';
  return text.split('\n').flatMap((l) => {
    const line = l.trim(), head = /^\[+\s*(.*?)\s*\]+\s*(?:#.*)?$/.exec(line);
    if (!line || line.startsWith('#')) return [];
    if (head) table = `${head[1]}.`;
    const all = (head ? table : table + line).replace(/["'\s]/g, '');
    if (/^features\b/.test(all)) return /(?:^|[.{,])(?:codex_)?(?:hooks|plugins)=false\b/.test(all) ? [all.replace(/#.*/, '')] : [];
    return /^(?:plugins|hooks\.state)\b.*\bsutarta@/.test(all) || all.startsWith(`marketplaces.${market}.`) ? [all] : [];
  });
}

/** Why a call may not run: it would switch sutarta off; or null. @param {ToolCall} call @param {{ cwd: string, home: string, plugin: string }} at home: Codex's own folder @returns {string|null} */
export function guardOff(call, { cwd, home, plugin }) {
  const [, name] = /[\\/]plugins[\\/]cache[\\/]([^\\/]+)[\\/]/.exec(plugin) || [], market = name || 'sutarta';
  const copy = name ? plugin : null; // a checkout the person works on is a project like any other
  const config = path.join(home, 'config.toml'), COPY = refusal('changes or removes the installed copy of sutarta, or what Codex needs to load it', REMOVE);
  const SETS = refusal("changes what Codex's config.toml says of sutarta, or switches off its hooks or plugins", REMOVE);
  if (call.kind === 'shell') {
    const lines = commandsIn(String(call.command || '')), does = lines.map((c) => byCommand(c, market)).find(Boolean);
    if (does) return does;
    if (SAYS_SO.test(String(call.command)) && lines.some((c) => writesInto(c, cwd, [config, path.join(cwd, '.codex/config.toml')]))) return SETS;
    return lines.some((c) => undoes(c, cwd, { home, copy, files: [config] })) ? COPY : null;
  }
  if (call.kind !== 'write' || !call.file || !call.edit) return null;
  const file = realish(path.resolve(cwd, call.file));
  if (copy && !path.relative(realish(copy), file).startsWith('..')) return COPY;
  // The person's, one of their profiles (<name>.config.toml), or a project's.
  if (!/(?:^|\.)config\.toml$/i.test(path.basename(file)) || (path.dirname(file) !== realish(home) && !/^\.codex$/i.test(path.basename(path.dirname(file))))) return null;
  const was = says(call.edit.before, market), will = says(call.edit.after, market), off = /=false\b/;
  // Turning it on again is fine. The approval of its hooks (hooks.state) is the person's either way.
  return was.some((l) => !off.test(l) && !will.includes(l)) || will.some((l) => (off.test(l) || l.startsWith('hooks.state')) && !was.includes(l)) ? SETS : null;
}
