# 6. No build step

**Status:** accepted (0.1)

## Context
The plugin runs as hooks on every tool call, from a folder Claude Code copies on install. Anything that
needs `npm install` or a bundle can fail on a machine without network, differs between what is reviewed
and what runs, and adds supply-chain surface to code that sees every command.

## Options
1. **TypeScript with a bundle.** Types and modern syntax; a build artifact to trust and keep in sync.
2. **Dependencies from npm.** Less code; install step, more surface.
3. **Plain JavaScript, Node built-ins only, JSDoc types** (chosen).

## Decision
Option 3. ES modules run as written on Node 22+. Types are checked with `tsc --noEmit` over JSDoc in CI;
the dev dependencies exist only for that check, and the plugin and its tests run with nothing installed.

## Consequences
- What is in the repo is what runs; a reviewer reads the shipped code.
- Some things are longer to write without libraries (a glob matcher, a shell parser), and are tested.
