// The hosts sutarta runs in, by name (adapters/<name>/). The sutarta command picks one from
// SUTARTA_HOST, which the host's session start hands it; Claude Code is the default.
export const HOSTS = {
  'claude-code': () => import('./claude-code/host.js'),
};
export const DEFAULT_HOST = 'claude-code';

export async function loadHost(name = DEFAULT_HOST) {
  const load = HOSTS[name || DEFAULT_HOST];
  if (!load) throw new Error(`unknown host "${name}" (SUTARTA_HOST); known: ${Object.keys(HOSTS).join(', ')}`);
  return load();
}
