// @ts-check
// Where Claude Code keeps sutarta's data, for the agents beside it (../others.js).
import { dataIn, homeOf } from '../plugin-data.js';

/** @type {import('../others.js').Folders} */
export const folders = { home: '.claude', variable: 'CLAUDE_CONFIG_DIR', dataIn, homeOf };
