// What this checkout does differently from v0.9.2 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [
  {
    scenario: 'strings that only look random, beside certain ones',
    step: 'shop: sutarta remember --kind hold --text Leave board aB3dE5fG7hJ9kL2mN4pQ6rS8 alone --who me --why none --until the launch --paths src/app.js (the same again)',
    reason: 'A tag can end a rule too, and the reply says so.',
    gone: ["out: Recorded hold <new1> (you, today (<today>)). No day or branch ends it by itself, so it stays until: sutarta end <new1> --why '…'. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory."],
    new: ["out: Recorded hold <new1> (you, today (<today>)). No day, branch or tag ends it by itself, so it stays until: sutarta end <new1> --why '…'. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory."],
  },
];
