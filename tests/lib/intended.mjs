// What this checkout does differently from v0.3.7 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.
export const INTENDED = [
  {
    scenario: "one repo, its kept rules", step: "shop: write CLAUDE.md",
    reason: "Refused as before; the refusal names the kind of match and where it is.",
    gone: [
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
    ],
    new: [
      "permissionDecisionReason: sutarta: nothing was written to CLAUDE.md: it would put a secret in it (line 3, the value of DEPLOY_PASSWORD from .env). Write it again without that value; name the variable instead.",
    ],
  },
  {
    scenario: "one repo, its kept rules", step: "shop: sutarta place --kind convention --text The admin screens open with pin 4821 --who me --why none --where all",
    reason: "Refused as before; the refusal names the kind of match and where it is.",
    gone: [
      "err: sutarta place: the text holds what looks like a secret (the value of ADMIN_PIN from .env). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.",
    ],
    new: [
      "err: sutarta place: the text holds a secret (--text: the value of ADMIN_PIN from .env). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.",
    ],
  },
  {
    scenario: "conventions 0.3.0 left pending", step: "web: prompt \"not the owner rule here, this repo keeps admin\"",
    reason: "Said only of what is certain, so it says so plainly.",
    gone: [
      "additionalContext: sutarta: this message holds what looks like a password, key or token. Whatever you record from it must leave the value out: tell the person the value isn't kept, and record the rest only if it still says something useful without it.",
    ],
    new: [
      "additionalContext: sutarta: this message holds a password, key or token. Whatever you record from it must leave the value out: tell the person the value isn't kept, and record the rest only if it still says something useful without it.",
    ],
  },
  {
    scenario: "conventions 0.3.0 left pending", step: "web: sutarta place --from <id> --decline this repo keeps admin",
    reason: "Refused as before; the refusal names the kind of match and where it is.",
    gone: [
      "err: sutarta place: the text holds what looks like a secret (a password, key, token or .env value). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.",
    ],
    new: [
      "err: sutarta place: refused: a field holds a secret. Nothing was saved. Memories never hold a secret: run it again without the value, and tell the person it isn't kept.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: write CLAUDE.md with a webhook link",
    reason: "Refused as before; the refusal names the kind of match and where it is.",
    gone: [
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
    ],
    new: [
      "permissionDecisionReason: sutarta: nothing was written to CLAUDE.md: it would put a secret in it (line 3, a known key format). Write it again without that value; name the variable instead.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, the plan page",
    reason: "The note about a value that may be a secret is worded anew, and comes once a turn: a page link counts, a UUID does not.",
    new: [
      "additionalContext: sutarta: a value that may be a secret was written in CLAUDE.md (line 6), and left there. If you know it is harmless (an id, a hash, a link to a page, also with a share key in it, a public key, an example), say nothing about it or this note. If one is or could be a real password, key or token, take it out, or ask the person in one sentence when you finish, naming the file and line, never the value, also when they gave it to you themselves. The same goes for anything else like it you write in this turn.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, the shared page",
    reason: "The note about a value that may be a secret is worded anew, and comes once a turn: a page link counts, a UUID does not.",
    gone: [
      "additionalContext: sutarta: random-looking strings were added in CLAUDE.md (line 7), and left there. Decide for each from where it came from. If you know it is an id, a hash, a public value or a link, carry on and say nothing about it or about this note. If it is a key, password or token, or could be one because nothing says what it is, ask the person in one plain sentence when you finish, naming the file and line, never the string; if you already know it is one, take it out. The same goes for any other such string you write in this turn.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a webhook link",
    reason: "Removed as before; the kind of match is named more exactly, and the rest of the link stays.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 10): it was added during this turn. What matched: a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a webhook link: https://hooks.slack.[removed]",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 10): it was added during this turn. What matched: a known key format. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a webhook link: https://[removed]",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a signed file",
    reason: "Only its surroundings call it a secret: it stays, and Claude judges it.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 11): it was added during this turn. What matched: a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a signed file: https://bucket.s3.amazonaws.com/a.pdf?[removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- a signed file: https://bucket.s3.amazonaws.com/a.pdf?X-Amz-Signature=8c1f4e7a2b9d4063a5e8c7f19b2d6e408c1f4e7a2b9d4063a5e8c7f19b2d6e40",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a password in a link",
    reason: "Removed as before; the kind of match is named more exactly, and the rest of the link stays.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 12): it was added during this turn. What matched: a known key or password format. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a password in a link: [removed]",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 12): it was added during this turn. What matched: the password in a URL. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a password in a link: https://dev:[removed]@git.example.com/acme/shop.git",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a page with more",
    reason: "Only its surroundings call it a secret: it stays, and Claude judges it.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 13): it was added during this turn. What matched: a value given as a password or key and a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a page with more: https://claude.[removed]?[removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- a page with more: https://claude.ai/artifact/3f2a9c14-7b6e-4d21-9a53-c08e71d4b6f2?token=aB3dE5fG7hJ9kL2mN4pQ6rS8",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: sutarta remember --kind hold --text Follow https://docs.google.com/document/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f/edit --who me --why none --until the launch --paths src/app.js",
    reason: "A link that may hold a key is asked about once before a rule with it is kept.",
    gone: [
      "status: 0",
      "out: Recorded hold <new1> (you, today (<today>)). I can't tell when \"the launch\" is over, so it stays until: sutarta end <new1> --why '…'. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
      "created data/projects/<store>/memories/<new1>.md: ---",
      "created data/projects/<store>/memories/<new1>.md: format: 1",
      "created data/projects/<store>/memories/<new1>.md: id: \"<new1>\"",
      "created data/projects/<store>/memories/<new1>.md: status: \"active\"",
      "created data/projects/<store>/memories/<new1>.md: audience: \"me\"",
      "created data/projects/<store>/memories/<new1>.md: recorded_at: \"<time>\"",
      "created data/projects/<store>/memories/<new1>.md: kind: \"hold\"",
      "created data/projects/<store>/memories/<new1>.md: decided_by: [\"Dev One\"]",
      "created data/projects/<store>/memories/<new1>.md: said_at: \"<today>\"",
      "created data/projects/<store>/memories/<new1>.md: recorded_by: \"Dev One\"",
      "created data/projects/<store>/memories/<new1>.md: why: null",
      "created data/projects/<store>/memories/<new1>.md: paths: [\"src/app.js\"]",
      "created data/projects/<store>/memories/<new1>.md: until: \"the launch\"",
      "created data/projects/<store>/memories/<new1>.md: host: \"claude-code\"",
      "created data/projects/<store>/memories/<new1>.md: ---",
      "created data/projects/<store>/memories/<new1>.md: Follow https://docs.google.com/document/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f/edit",
    ],
    new: [
      "status: 3",
      "err: sutarta remember: nothing was saved yet: part of the text may be a secret (in --text, the 64 characters after \"Follow https://docs.google.\"). If you know it is harmless (an id, a hash, a link, a public key, an example), run the same command again and it goes through; say nothing to the person about it or this question. If it is or could be a real password, key or token, run it with the value left out (name it instead, e.g. \"the staging DB password\") and tell the person it isn't kept.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: sutarta remember a webhook link",
    reason: "Refused as before; the refusal names the kind of match and where it is.",
    gone: [
      "err: sutarta remember: the text holds what looks like a secret (a password, key or token). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.",
    ],
    new: [
      "err: sutarta remember: the text holds a secret (--text: a known key format). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: sutarta list",
    reason: "The link was asked about first, so nothing was kept yet.",
    gone: [
      "out: <new1>  hold  you, today (<today>) covers src/app.js; until: the launch (ends only with sutarta end)",
      "out:   Follow https://docs.google.com/document/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f/edit",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: write CLAUDE.md with a random string",
    reason: "The note about a value that may be a secret is worded anew.",
    gone: [
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 3), and left there. Decide from where it came from. If you know it is an id, a hash, a public value or a link, carry on and say nothing about it or about this note. If it is a key, password or token, or could be one because nothing says what it is, ask the person in one plain sentence when you finish, naming the file and line, never the string; if you already know it is one, take it out. The same goes for any other such string you write in this turn.",
    ],
    new: [
      "additionalContext: sutarta: a value that may be a secret was written in CLAUDE.md (line 3), and left there. If you know it is harmless (an id, a hash, a link to a page, also with a share key in it, a public key, an example), say nothing about it or this note. If one is or could be a real password, key or token, take it out, or ask the person in one sentence when you finish, naming the file and line, never the value, also when they gave it to you themselves. The same goes for anything else like it you write in this turn.",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: write CLAUDE.md with one under a secret name",
    reason: "A value only its name calls a secret is Claude's to judge (the string was told of in this turn already).",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: -- The board is aB3dE5fG7hJ9kL2mN4pQ6rS8",
      "changed repos/shop/CLAUDE.md: -- two more: 8c1f4e7a2b9d4063a5e8c7f19b2d6e40 and ab3de5fg7hj9kl2mn4pq6rs8",
      "changed repos/shop/CLAUDE.md: +- api_key: aB3dE5fG7hJ9kL2mN4pQ6rS8",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: write CLAUDE.md with a .env value",
    reason: "Refused as before; the refusal names the kind of match and where it is.",
    gone: [
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
    ],
    new: [
      "permissionDecisionReason: sutarta: nothing was written to CLAUDE.md: it would put a secret in it (line 3, the value of API_TOKEN from .env). Write it again without that value; name the variable instead.",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, one in words",
    reason: "Only its surroundings call it a secret: it stays, and Claude judges it.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 5): it was added during this turn. What matched: a value given as a password or key. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- one in words: the token is [removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- one in words: the token is aB3dE5fG7hJ9kL2mN4pQ6rS8",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, a header",
    reason: "Only its surroundings call it a secret: it stays, and Claude judges it.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 6): it was added during this turn. What matched: a known key or password format. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a header: Authorization: Bearer [removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- a header: Authorization: Bearer aB3dE5fG7hJ9kL2mN4pQ6rS8",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, a guess beside a .env value",
    reason: "Removed as before, on another line: the write before it went through.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 7): it was added during this turn. What matched: a value from .env. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 6): it was added during this turn. What matched: a value from .env. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, one of them again",
    reason: "The write in between went through and took it out of the file, so it is new here.",
    new: [
      "additionalContext: sutarta: a value that may be a secret was written in CLAUDE.md (line 7), and left there. If you know it is harmless (an id, a hash, a link to a page, also with a share key in it, a public key, an example), say nothing about it or this note. If one is or could be a real password, key or token, take it out, or ask the person in one sentence when you finish, naming the file and line, never the value, also when they gave it to you themselves. The same goes for anything else like it you write in this turn.",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: sutarta remember --kind hold --text Leave board aB3dE5fG7hJ9kL2mN4pQ6rS8 alone --who me --why none --until the launch --paths src/app.js",
    reason: "Asked once, with the part it is about, instead of refused for good.",
    gone: [
      "err: sutarta remember: the text holds only a random-looking string: a guess, it may not be a secret. Memories never hold one, because a shared rule reaches other people. Run this again with the string left out (name what it stands for instead, e.g. \"the staging board\"). If the rule needs it, ask the person what it is and where it should be kept. Say in one line what was saved and what wasn't.",
    ],
    new: [
      "err: sutarta remember: nothing was saved yet: part of the text may be a secret (in --text, the 24 characters after \"Leave board\"). If you know it is harmless (an id, a hash, a link, a public key, an example), run the same command again and it goes through; say nothing to the person about it or this question. If it is or could be a real password, key or token, run it with the value left out (name it instead, e.g. \"the staging DB password\") and tell the person it isn't kept.",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: sutarta remember --kind hold --text Leave board aB3dE5fG7hJ9kL2mN4pQ6rS8 alone --who me --why none --until the launch --paths src/app.js (the same again)",
    reason: "Asked once: the same command again goes through.",
    gone: [
      "status: 3",
      "err: sutarta remember: the text holds only a random-looking string: a guess, it may not be a secret. Memories never hold one, because a shared rule reaches other people. Run this again with the string left out (name what it stands for instead, e.g. \"the staging board\"). If the rule needs it, ask the person what it is and where it should be kept. Say in one line what was saved and what wasn't.",
    ],
    new: [
      "status: 0",
      "out: Recorded hold <new1> (you, today (<today>)). I can't tell when \"the launch\" is over, so it stays until: sutarta end <new1> --why '…'. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
      "created data/projects/<store>/memories/<new1>.md: ---",
      "created data/projects/<store>/memories/<new1>.md: format: 1",
      "created data/projects/<store>/memories/<new1>.md: id: \"<new1>\"",
      "created data/projects/<store>/memories/<new1>.md: status: \"active\"",
      "created data/projects/<store>/memories/<new1>.md: audience: \"me\"",
      "created data/projects/<store>/memories/<new1>.md: recorded_at: \"<time>\"",
      "created data/projects/<store>/memories/<new1>.md: kind: \"hold\"",
      "created data/projects/<store>/memories/<new1>.md: decided_by: [\"Dev One\"]",
      "created data/projects/<store>/memories/<new1>.md: said_at: \"<today>\"",
      "created data/projects/<store>/memories/<new1>.md: recorded_by: \"Dev One\"",
      "created data/projects/<store>/memories/<new1>.md: why: null",
      "created data/projects/<store>/memories/<new1>.md: paths: [\"src/app.js\"]",
      "created data/projects/<store>/memories/<new1>.md: until: \"the launch\"",
      "created data/projects/<store>/memories/<new1>.md: host: \"claude-code\"",
      "created data/projects/<store>/memories/<new1>.md: ---",
      "created data/projects/<store>/memories/<new1>.md: Leave board aB3dE5fG7hJ9kL2mN4pQ6rS8 alone",
    ],
  },
  {
    scenario: "a link in a plan, and values that only look like a secret", step: "shop: a shell command adds the link",
    reason: "A link is no secret code can know: the plan keeps it whole, and Claude is told where to look.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: this command would write what looks like a secret (a key, token or .env value) into an instruction file or memory. Run it again without the value; name the variable instead.",
    ],
    new: [
      "additionalContext: sutarta: values that may be secrets were written in .claude/plans/x.md (line 2), and left there. If you know they are harmless (an id, a hash, a link to a page, also with a share key in it, a public key, an example), say nothing about them or this note. If one is or could be a real password, key or token, take it out, or ask the person in one sentence when you finish, naming the file and line, never the value, also when they gave it to you themselves. The same goes for anything else like it you write in this turn.",
      "created repos/shop/.claude/plans/x.md: # A",
      "created repos/shop/.claude/plans/x.md: - Plan: https://claude.ai/artifact/Kq7Zr2TnXw9PbLm4Vd6Hs3?sk=x-Rt5bNwQeYhJcUkTs7gLz#a1b2c3d4-5e6f",
    ],
  },
  {
    scenario: "a link in a plan, and values that only look like a secret", step: "shop: write CLAUDE.md with placeholders",
    reason: "Placeholders under a secret name are no longer refused.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +Send `X-Api-Key: your-api-key-here`, log in as `username:password`.",
      "changed repos/shop/CLAUDE.md: +",
    ],
  },
  {
    scenario: "a link in a plan, and values that only look like a secret", step: "shop: write docs/notes.md",
    reason: "What may be a secret in a page of docs is pointed out too.",
    new: [
      "additionalContext: sutarta: a value that may be a secret was written in docs/notes.md (line 3), and left there. If you know it is harmless (an id, a hash, a link to a page, also with a share key in it, a public key, an example), say nothing about it or this note. If one is or could be a real password, key or token, take it out, or ask the person in one sentence when you finish, naming the file and line, never the value, also when they gave it to you themselves. The same goes for anything else like it you write in this turn.",
    ],
  },
  {
    scenario: "a string that only looks random, with nobody there", step: "shop: the sweep, a random string",
    reason: "The note about a value that may be a secret is worded anew, and comes once a turn: a page link counts, a UUID does not.",
    gone: [
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 2), and left there. Decide from where it came from. If you know it is an id, a hash, a public value or a link, carry on and say nothing about it or about this note. If it is a key, password or token, or could be one because nothing says what it is, name the file and line in your final message, never the string: nobody can be asked from here; if you already know it is one, take it out. The same goes for any other such string you write in this turn.",
    ],
    new: [
      "additionalContext: sutarta: a value that may be a secret was written in CLAUDE.md (line 2), and left there. If you know it is harmless (an id, a hash, a link to a page, also with a share key in it, a public key, an example), say nothing about it or this note. If one is or could be a real password, key or token, name the file and line in your final message, never the value: nobody can be asked from here, also when they gave it to you themselves. The same goes for anything else like it you write in this turn.",
    ],
  },
  {
    scenario: "a string that only looks random, with nobody there", step: "shop: the sweep, a known key",
    reason: "Removed as before; the kind of match is named more exactly, and the rest of the link stays.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 3): it was added during this turn. What matched: a known key or password format. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 3): it was added during this turn. What matched: a known key format. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
];
