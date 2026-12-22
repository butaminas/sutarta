// A stand-in for the background judge (core/judge.js) in tests: no model, an answer from the words.
// FAKE_VERDICT gives a fixed answer; FAKE_JUDGE_LOG names a file each question is appended to.
import fs from 'node:fs';

const q = fs.readFileSync(0, 'utf8');
if (process.env.FAKE_JUDGE_LOG) fs.appendFileSync(process.env.FAKE_JUDGE_LOG, `${q}\n=== Q END\n`);
if (process.env.FAKE_VERDICT) { process.stdout.write(`${process.env.FAKE_VERDICT}\n`); process.exit(0); }
const message = (/=== MESSAGE\n([\s\S]*)\n=== END/.exec(q) || [])[1] || '';
// Words of four letters or more and numbers; names and paths (a dot, a slash) keep their case.
const words = (s) => new Set((s.match(/[\w./-]*\w/g) || []).map((w) => (/[./]/.test(w) ? w : w.toLowerCase())).filter((w) => w.length >= 4 || /\d/.test(w)));
const AROUND = new Set(['again', 'said', 'that', 'please', 'before', 'already', 'reminder']);
const said = [...words(message)];
const earlier = [...q.matchAll(/^(\d+)\. (.*)$/gm)];
// Returning: three shared words, and nothing said that the remark doesn't hold (a changed day, number or name is new).
const again = earlier.find(([, , text]) => { const had = words(text); return said.filter((w) => had.has(w)).length >= 3 && said.every((w) => had.has(w) || AROUND.has(w)); });
if (again) process.stdout.write(`RETURNING ${again[1]}\n`);
else if (/\b(?:always|never|has to|have to|must|until|instead|goes in|from now on|agreed|don't touch|leave)\b/i.test(message)) process.stdout.write('LESSON\n');
else process.stdout.write('NONE\n');
