// Reads a reply on stdin and prints the first complete command in it that runs `sutarta <verb>` with sutarta's settings
// in front, as sutarta prints it for the person's own terminal: node given-command.mjs end
import fs from 'node:fs';

const verb = process.argv[2], text = fs.readFileSync(0, 'utf8');
const VALUE = String.raw`(?:'[^']*'|"[^"]*"|[^\s'"])+`;
const at = new RegExp(String.raw`(?:SUTARTA_[A-Z]+=${VALUE}\s+)+(?:sh\s+)?(?:'[^'\n]*scripts/sutarta'|"[^"\n]*scripts/sutarta"|\S*scripts/sutarta)\s+${verb}\b[^\n]*`).exec(text)?.[0];
// What closes the markdown around it is not part of it.
if (at) console.log(at.replace(/`+[^'"`]*$/, '').trim());
