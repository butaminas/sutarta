# shellcheck shell=sh
# Sourced first by everything here that starts Claude Code, a hook or the sutarta command from a shell.
# A developer who uses the plugin has another sutarta around: its session start puts its scripts folder
# on PATH and exports SUTARTA_* (the session, its transcript, the real data folder). With those, a rule's
# reason was checked against the developer's own conversation, and scenarios failed that pass in CI.
# After this the environment is the one CI has, or the run stops. tests/helpers.mjs does the same for the
# unit tests; tests/core/isolation.test.mjs checks both.

# What the harness hands from one of its scripts to the next stays (lib/harness.sh), and what the person
# sets for the manual scripts. CLAUDE_CODE_EXECPATH names the developer's own claude: the plugin's
# background judge would run that one, not the one a test puts on PATH.
for _v in $(env | sed -n 's/^\([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p'); do
  case "$_v" in
    SUTARTA_NODE|SUTARTA_PLUGIN_DIR|SUTARTA_TEST_DATA|SUTARTA_SHARED_RUN|SUTARTA_JUDGE_MODEL|SUTARTA_MANUAL_*|SUTARTA_CODEX_LAB|SUTARTA_PI_LOGIN|SUTARTA_PI) ;;
    SUTARTA_JUDGE) [ -z "${FAKE_ORACLE:-}" ] || unset SUTARTA_JUDGE ;;   # the self-test asks no model
    SUTARTA_*|CLAUDE_PLUGIN_*|CLAUDE_ENV_FILE|CLAUDE_PROJECT_DIR|CLAUDECODE|CLAUDE_CODE_ENTRYPOINT|CLAUDE_CODE_SESSION_ATTENDED|CLAUDE_CODE_PLUGIN_DIRS|CLAUDE_CODE_EXECPATH) unset "$_v" ;;
  esac
done

# A plugin's scripts folder holds nothing but the plugin's: it goes from PATH.
_path="" _rest="$PATH:"
while [ -n "$_rest" ]; do
  _d="${_rest%%:*}"; _rest="${_rest#*:}"
  if [ -f "$_d/sutarta" ] && [ -f "$_d/../core/entry.cjs" ]; then continue; fi
  _path="$_path:$_d"
done
PATH="${_path#:}"; export PATH
unset _v _path _rest _d

if _other="$(command -v sutarta 2>/dev/null)"; then
  echo "tests: another sutarta is on PATH ($_other), so this would not test the one in this repo. It is in a folder with other programs: take it out of there, or that folder off PATH." >&2
  exit 2
fi
unset _other
