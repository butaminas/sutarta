// Every kind of rule, for the tests that hold for all of them: how one is saved, and what shows that it is in force.
import { localDate } from '../../core/render.js';
import { tmpdir } from '../helpers.mjs';
import { edit, git, kept, put, shell } from './drivers.mjs';

// In force: as a fresh session in the repo it was said in (here) sees it, or in another repo of the shared space (there).
export const EVERY = {
  hold: { args: ['--paths', 'docs/**'], inForce: ({ here }) => here().tries(edit('docs/CONTRIBUTING.md')).refused },
  task: { args: ['--task', 'cut a release', '--trigger', 'git tag'], inForce: ({ here }) => here().tries(shell('git tag v9')).refused },
  moment: { args: ['--before', 'git commit', '--run', 'npm test'], inForce: ({ here }) => here().tries(shell('git commit -m x')).refused },
  block: { args: ['--run', 'npm run db:fresh', '--start', 'strict'], inForce: ({ here }) => here().tries(shell('npm run db:fresh')).refused },
  note: { args: ['--about', 'login, user session'], onlyShared: true, inForce: ({ there }) => there().says('Fix the login page').context },
  // Lines in the project's own files: no end yet, and an end given for one is refused, not dropped.
  decision: { line: true }, convention: { line: true }, lesson: { line: true },
};
export const TEXT = 'Ana wants it this way';
export const TODAY = localDate(new Date());

// Two repos, web and api; shared: with a folder both keep rules in.
export function repos(host, shared) {
  const folder = tmpdir(), data = tmpdir();
  if (shared) put(folder, 'repos.json', JSON.stringify({ version: 1, name: 'team', repos: Object.fromEntries(['web', 'api'].map((n) => [n, { match: [`example.invalid/acme/${n}`] }])) }));
  const [web, api] = ['web', 'api'].map((n) => { const root = host.project(); git(root, 'remote', 'add', 'origin', `https://example.invalid/acme/${n}.git`); return root; });
  const start = (root) => host.session(root, { data, env: shared ? { SUTARTA_SHARED: folder } : {} });
  return { web, api, here: () => start(web), there: () => start(api), files: () => kept(shared ? folder : data).filter((f) => /memories\/[^/]+\.md$/.test(f.file)) };
}
/** The command that saves one; a hold always has an end. */
export const rule = (kind, text, ...more) => [EVERY[kind].line ? 'place' : 'remember', '--kind', kind, '--text', text, '--who', 'Ana', '--why', 'none', ...(EVERY[kind].args || []), ...(kind === 'hold' && !more.includes('--until') ? ['--until', 'Ana says so'] : []), ...more];
export const save = (s, kind, ...more) => s.sutarta(...rule(kind, TEXT, ...more));
