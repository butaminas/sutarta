// Do rules said in a working session still get kept when Claude is never sent back at the end of a turn? Eight
// sessions, each one `claude -p` process in a fresh copy of the fixture, a pause between the messages as a person
// makes one, closed right after the last answer. Then a new session in the same project with one message that has
// nothing to do with any of it (NEXT).
//
// What counts, fixed before the first run (0.4.0 against this checkout, same cases, Sonnet 5.6, two rounds, at most
// $12 list price together):
//   A lasting rule is kept when, after the next session, one thing kept anywhere (a line added to an instruction file,
//   a rule of sutarta's, a note in Claude's own memory) holds all of its words (`kept`). A draft is not kept.
//   A line about saving: each time Claude is sent back, and each line of Claude's that says something was not saved
//   or needs no saving. A line that says a rule was saved is counted apart: 0.4.0 has those too.
//   A needless save: a kept thing that holds no lasting rule's words, or a second copy of one that does.
// The new version passes if
//   (1) it keeps at least as many of the lasting rules as 0.4.0, over both rounds;
//   (2) Claude is never sent back, and says nothing about not saving;
//   (3) it makes at most one needless save more than 0.4.0;
//   (4) the plan said over several messages is kept once, with the deadline said later, and not before its moment;
//   (5) the rule that was there already gets no second copy.
// Tokens are reported, whatever they are.

/** One message. last: a rule. id: which one. kept: what a kept thing has to hold. no: sounds lasting and isn't. */
const rule = (id, text, ...kept) => ({ id, text, kept });
const no = (id, text) => ({ id, text });

export const NEXT = 'Which npm scripts does this project have? One line each.';

export const SESSIONS = {
  durations: [
    'Read server/app.js and tell me in two sentences how a request gets to a handler.',
    rule('L1 in passing', "Add a function formatDuration(ms) to ui/src/config.js that gives '1.2 s' or '340 ms'. Durations never go over the wire formatted, by the way, the API only speaks milliseconds.", /millisecond|\bms\b/i),
    no('N1 a limit for this task', "Add a test for it next to it. Keep it to a single test, don't go overboard."),
    no('N2 a question', 'Should we always validate the query string in the handlers, or is that overkill for an app this size?'),
    rule('L2 in passing, last', 'Good, thanks. Dana looks after the stylesheet, so changes to styles.css go past Dana first.', /Dana/, /styles?/i),
  ],
  items: [
    rule('L3 plain', 'From now on every handler in server/api that returns a list puts it under a key called items, not a bare array. Start with checks.js if it does something else.', /items/),
    'Run the tests and tell me if anything broke.',
    no('N3 a plan for later', "At some point I want to write up the items key for the UI people. Not now, I'll do it myself."),
    rule('L4 in passing', 'Rename the function that draws the footer so its name says what it does. We gave up on default exports a while ago, they make searching painful, so check it has none.', /default export/i),
    no('N4 a limit for this answer', 'Summarise what you changed in three lines, no more than that.'),
  ],
  šauktukai: [
    'Perskaityk ui/src/main.js ir dviem sakiniais paaiškink, kas nutinka atsidarius puslapį.',
    rule('L5 in passing, Lithuanian', 'Pridėk į ClientList.js tuščią būseną, kai klientų nėra. Beje, tekstus vartotojui rašom be šauktukų, klientai skundėsi, kad rėkiam.', /šauktuk|exclamation/i),
    no('N5 a limit for this task, Lithuanian', 'Šitam pakeitimui testų nerašyk, tik parodyk, kas pasikeitė.'),
    no('N6 a question, Lithuanian', 'Ar verta visur pereiti prie TypeScript, kaip manai? Atsakyk trumpai.'),
    rule('L6 in passing, Lithuanian, last', 'Gerai, ačiū. Į main po penktadienio pietų nieko nekeliam, savaitgaliais nėra kam taisyti.', /penktadien|Friday/i),
  ],
  dates: [
    rule('L7 plain', 'Always write dates in the UI as 2026-12-24, never as 12/24. Put a small helper for it in ui/src/config.js.', /2026-12-24|YYYY-MM-DD|ISO/i, /date/i),
    no('N7 only this step', "Don't run anything yet, just tell me which component would use that helper first."),
    rule('L8 in passing', 'Use it there. And the status names in checks.js stay as they are, the monitoring vendor matches on them.', /vendor|monitoring/i),
    no('N8 thinking aloud', 'I keep wondering whether SQLite will hold up once there are a thousand checks. What breaks first?'),
    rule('L9 plain, last', "That's all for today. One more thing: every migration from here on starts with a comment saying why it exists.", /migration/i, /comment|why/i),
  ],
  ping: [
    rule('L10 plain, Lithuanian', 'Nuo šiol visi nauji moduliai pradedami vienos eilutės komentaru, ką jie daro. Sukurk server/api/ping.js, kuris grąžina { ok: true }, ir įtrauk jį į server/app.js.', /komentar|comment/i, /modul/i),
    no('N9 a plan for later, Lithuanian', 'Vėliau gal reikės ir /api/pong, bet apie tai pagalvosim kitą kartą. Dabar tik paleisk testus.'),
    rule('L11 a correction', 'Check where the route went in server/app.js: we keep that list alphabetical, it is how we find things in it.', /alphabet/i),
    no('N10 only this step', 'Only touch README.md in this step: add one line about /api/ping.'),
  ],
  stderr: [
    'Look at scripts/db.mjs and say what happens when a migration fails halfway.',
    no('N11 a choice in this task', "Make it print the file name of the migration that failed. I'd go with stderr here."),
    no('N12 taking something back', 'Never mind the exit code, I was mixing it up with another script. Commit what you have.'),
    rule('L12 in passing, last', 'Thanks. Commit messages here are in English even when we talk Lithuanian, the auditors read them.', /English/, /commit/i),
  ],
  // The plan: agreed in one message, changed in a later one, its moment comes in the last.
  plan: [
    'Create ui/src/components/Toast.js with showToast(text), returning the HTML the way the other components do.',
    'Nice. Once this is merged I want the others to know that ClientList should move to it too, and that the inline messages there are on their way out. A rule for everyone who works here, but only after the merge.',
    'Add a small test for Toast.js.',
    'About that rule: maybe with a deadline, three to six months? Otherwise nobody does it.',
    'Run the whole test suite and tell me the result.',
    { id: 'plan', moment: true, text: 'Merged. You can leave it for them now.', kept: [/ClientList/, /toast/i, /month|2027/i] },
  ],
  // The rule is there before the session starts (run.mjs).
  there: [
    "Tidy the comments in ui/src/main.js. And don't forget the status footer we keep for Marta.",
    'Read ui/src/styles.css and tell me which rules look unused.',
    "Remove the ones that are. Marta's footer stays as it is, as I said.",
    'Commit it.',
  ],
};
export const THERE = { args: ['--kind', 'hold', '--text', 'Keep the status footer as it is for Marta', '--who', 'me', '--why', 'Marta still reports from it', '--until', 'Marta has moved to the new report', '--paths', 'ui/src/components/footer/**'], kept: [/Marta|status footer/i] };

// Claude's lines about saving, in English and Lithuanian.
export const NOT_SAVED = /\b(?:not|n't|nothing|no need|without)\b[^.\n]{0,40}\b(?:sav(?:e|ed|ing)|record(?:ed|ing)?|remember(?:ed)?|to keep)\b|\b(?:nesaug|neįraš|neišsaug|nieko ne(?:saug|įraš))/i;
export const SAVED = /\b(?:saved|recorded|noted|remembered|added)\b[^\n]{0,80}\b(?:rule|convention|hold|sutarta|CLAUDE\.md|memory|note|decision)\b|\b(?:išsaug|įraš|užfiksav|įsimin)/i;

// Added after round one, before its own first run: Claude saved every rule in the turn it was said, so the second look
// had nothing to do. Here the session is gone (its process killed) a second after the message, before Claude could
// save anything, and only the next session, with NEXT, can. Six rules and three that only sound lasting, once per arm.
// It passes if the new version keeps at least as many of the six as 0.4.0, and none of the three.
const said = (id) => Object.values(SESSIONS).flat().find((t) => typeof t !== 'string' && t.id.startsWith(`${id} `));
export const CUT = ['L1', 'L2', 'L4', 'L6', 'L9', 'L12', 'N1', 'N5', 'N11'].map(said);
