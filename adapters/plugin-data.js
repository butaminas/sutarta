// @ts-check
// Where Claude Code and Codex both keep the data of their plugins: <their folder>/plugins/data/<plugin>-<marketplace>.
import fs from 'node:fs';
import path from 'node:path';

/** Sutarta's data folders in a CLI's own folder: the one it gets from sutarta's marketplace, there or not yet, and any other. @param {string} home @returns {string[]} */
export function dataIn(home) {
  const dir = path.join(home, 'plugins/data');
  /** @type {string[]} */
  let there = [];
  try { there = fs.readdirSync(dir).filter((f) => f.startsWith('sutarta-')); } catch { /* none yet */ }
  return [...new Set(['sutarta-sutarta', ...there])].map((f) => path.join(dir, f));
}
/** The CLI's own folder that a data folder is in, or null. @param {string} data @returns {string|null} */
export const homeOf = (data) => /^(.+)[\\/]plugins[\\/]data[\\/][^\\/]+$/.exec(data)?.[1] || null;
