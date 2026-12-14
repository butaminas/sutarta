// @ts-check
'use strict';
// Remembers which Node binary worked, so the next hook or sutarta run tries it first. This is the one
// file outside store.js that writes to the data root ($SUTARTA_DATA, which the launchers set): it
// runs before the ES modules load.
var fs = require('fs');
var path = require('path');
/** @param {string} execPath */
exports.remember = function (execPath) {
  var data = process.env.SUTARTA_DATA;
  if (!data) return;
  var file = path.join(data, 'node-path');
  try {
    if (fs.readFileSync(file, 'utf8').trim() === execPath) return;
  } catch (e) { /* not written yet */ }
  try {
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(file, execPath + '\n');
  } catch (e) { /* not fatal */ }
};
