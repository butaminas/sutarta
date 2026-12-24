// Preloaded into the sutarta command (node --require): from the FULL_AT-th write of a rule's file on, the disk is full.
const fs = require('node:fs');
const from = Number(process.env.FULL_AT || 0), real = { writeFileSync: fs.writeFileSync, renameSync: fs.renameSync };
let n = 0;
const full = (f) => { if (from && /memories\/[^/]+\.md/.test(String(f)) && ++n >= from) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC', syscall: 'write' }); };
fs.writeFileSync = (f, ...a) => { full(f); return real.writeFileSync(f, ...a); };
fs.renameSync = (a, b) => { full(b); return real.renameSync(a, b); };
require('node:module').syncBuiltinESMExports();
