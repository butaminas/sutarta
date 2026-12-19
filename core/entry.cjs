// @ts-check
'use strict';
// Entry point for hooks and the sutarta command. Written in plain CommonJS so that even an old Node can
// parse it and report "too old" (exit 86); the callers then try another Node.
var major = parseInt(process.versions.node.split('.')[0], 10);
if (!(major >= 22)) process.exit(86);

//   entry.cjs cli …                    the sutarta command (adapters/cli.js picks the host)
//   entry.cjs sync …                   the git transport's background push (transports/git.js)
//   entry.cjs judge                    the background check of a message (judge.js)
//   entry.cjs hook <adapter> <event>   a host's hook (adapters/<adapter>/hook.js)
var path = require('path');
// Compiled code is kept between calls (Node 22.1+, in Node's own temp folder): a hook starts a few ms sooner.
try {
  var mod = require('node:module');
  if (typeof mod.enableCompileCache === 'function' && !process.env.SUTARTA_NO_COMPILE_CACHE) mod.enableCompileCache();
} catch (e) { /* compiled each time */ }
var mode = process.argv[2];
var args = process.argv.slice(3);
/** @type {string} */
var target;
if (mode === 'cli') target = path.join(__dirname, '../adapters/cli.js');
else if (mode === 'sync') target = path.join(__dirname, 'transports', 'git.js');
else if (mode === 'judge') target = path.join(__dirname, 'judge.js');
else {
  var adapter = args.shift() || '';
  if (!/^[a-z0-9-]+$/.test(adapter)) process.exit(0);
  target = path.join(__dirname, '../adapters', adapter, 'hook.js');
}
import(path.join(__dirname, 'store.js')).then(function (store) {
  // Which Node worked, so the next hook or sutarta run tries it first ($SUTARTA_DATA: the launchers set it).
  store.rememberNode(process.env.SUTARTA_DATA, process.execPath);
  return import(target);
}).then(function (m) {
  return m.main(args);
}).then(function (code) {
  process.exitCode = typeof code === 'number' ? code : 0;
}, function (err) {
  // A hook must never break the session: report on stderr (shown only in debug) and exit 0.
  process.exitCode = mode === 'cli' ? 1 : 0;
  return import(path.join(__dirname, 'out.js')).then(function (out) { out.warn('sutarta: ' + (err && err.stack || err)); });
});
