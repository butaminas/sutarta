// A stand-in for the background judge (core/judge.js) in tests: no model, an answer from the words.
// FAKE_VERDICT gives a fixed answer; FAKE_JUDGE_LOG names a file each question is appended to.
import fs from 'node:fs';

const q = fs.readFileSync(0, 'utf8');
if (process.env.FAKE_JUDGE_LOG) fs.appendFileSync(process.env.FAKE_JUDGE_LOG, `${q}\n=== Q END\n`);
if (process.env.FAKE_VERDICT) { process.stdout.write(`${process.env.FAKE_VERDICT}\n`); process.exit(0); }
const message = (/=== MESSAGE\n([\s\S]*)\n=== END/.exec(q) || [])[1] || '';
const words = (s) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) || []);
const said = words(message);
const earlier = [...q.matchAll(/^(\d+)\. (.*)$/gm)];
const again = earlier.find(([, , text]) => [...words(text)].filter((w) => said.has(w)).length >= 3);
if (again) process.stdout.write(`RETURNING ${again[1]}\n`);
else if (/\b(?:always|never|has to|have to|must|until|instead|goes in|from now on|agreed|don't touch|leave)\b/i.test(message)) process.stdout.write('LESSON\n');
else process.stdout.write('NONE\n');
