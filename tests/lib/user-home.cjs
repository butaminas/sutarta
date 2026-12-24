// Loaded into every Node process a test starts (NODE_OPTIONS, set in ../helpers.mjs): the system's own record of the
// person's home folder is then the test's temp one too. sutarta goes by that record and not by $HOME (core/machine.js),
// so without this a test would write to the real place of the person running it.
const os = require('node:os');
const { TEST_USER_HOME: homedir } = process.env, userInfo = os.userInfo;
if (homedir) os.userInfo = (...a) => ({ ...userInfo(...a), homedir });
