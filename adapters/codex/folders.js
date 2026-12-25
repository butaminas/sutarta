// @ts-check
// Where Codex keeps sutarta's data, for the agents beside it (../others.js).
import { dataIn, homeOf } from '../plugin-data.js';

/** @type {import('../others.js').Folders} */
export const folders = { home: '.codex', variable: 'CODEX_HOME', dataIn, homeOf };
