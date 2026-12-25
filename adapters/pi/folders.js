// @ts-check
// Where pi keeps sutarta's data, for the agents beside it (../others.js): pi has no folder for the data of an extension,
// so it is one of sutarta's own in pi's.
import path from 'node:path';

/** @type {import('../others.js').Folders} */
export const folders = {
  home: '.pi/agent',
  variable: 'PI_CODING_AGENT_DIR',
  dataIn: (home) => [path.join(home, 'sutarta')],
  homeOf: (data) => (path.basename(data) === 'sutarta' ? path.dirname(data) : null),
};
