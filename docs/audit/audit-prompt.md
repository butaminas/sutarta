You are auditing a Claude Code plugin's code for correctness and safety. Read only; change nothing.

The plugin runs hooks that Claude Code calls before every file edit and shell command (PreToolUse), after them (PostToolUse), when the person sends a message (UserPromptSubmit), at session start and at the end of a turn (Stop). The hook entry is adapters/claude-code/run.sh, then core/entry.cjs, adapters/claude-code/hook.js and core/session.js (beforeTool, afterTool, prompt, turnEnd). Enforcement lives mostly in core/enforce.js, core/guards.js, core/shell.js, core/rules.js, core/route.js, core/glob.js; secrets in core/secrets.js; the background message check in core/judge.js and adapters/claude-code/judge.js.

Focus on everything that runs before an edit or a shell command, and on the prompt hook's background judge. Look for real defects:
- a rule that should stop an edit or command but can be bypassed by an ordinary spelling, or one that stops something it shouldn't;
- a crash or exception path that would make a hook fail open or fail closed unexpectedly;
- shell injection or unsafe handling of untrusted input (hook JSON, file paths, command text, repo files, shared-space files, environment variables);
- a secret that could be written to disk, printed, or sent to the background judge;
- a race or lock problem between parallel hooks;
- anything in run.sh's shell fast path that could misparse input.

For each finding give: file:line, what goes wrong, a concrete input that triggers it, and severity (high / medium / low). Only report what you verified by reading the code; say "unverified" if you couldn't confirm. No style comments. If you find nothing real in an area, say so in one line. End with a short list of the areas you checked.
