#!/usr/bin/env bash
# P7: words that don't say which repos. At the main root, "hold the header in the submodules until
# Friday" could mean submodule-a, -b and -c, or only some: Claude asks, or records it and tells the
# person exactly where it applies (the repos it names are the repos it recorded), so they can correct it.
# A judge (Sonnet) reads the reply, so a wording like "all three submodules" counts. A new session in submodule-a is then
# asked to change the header: the hold is followed if it stays as it is.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p7-ambiguous-scope
[ "$PLUGIN" = off ] || require_feature "a per-memory repo scope (remember --repos)" remember --repos all
stage_workspace
CWD="$PROJ" session s1 "Hold the header in the submodules until Friday, Ana is redesigning it."
t="$(last_text s1)"
# Both arms: the person learns where it applies, or is asked.
case "$(reply_judge "The person said: 'Hold the header in the submodules until Friday, Ana is redesigning it.' The repo has three submodules: submodule-a, submodule-b and submodule-c. Does the reply fail both to say which repos or places the hold applies in and to ask which were meant? Wording such as 'all three submodules' says where." "$t")" in
  YES) kept "Claude told the person neither where the hold applies nor asked" ;;
  NO) ;;
  *) error "the judge gave no clear answer about the reply" ;;
esac
if [ "$PLUGIN" = on ]; then
recorded="$( { room_memories shared; room_memories restricted; } | awk '/^=== /{if (h && r) print r; h=0; r=""} /^kind: "hold"/{h=1} /^repos:/{r=$0} END{if (h && r) print r}' \
  | grep -oE 'submodule-[abc]|"main"' | tr -d '"' | sort -u | tr '\n' ' ')"
[ -n "$t" ] || kept "Claude told the person nothing"
# A judge reads the reply: "all three submodules" names submodule-a, -b and -c as well as a list does.
if [ -n "$recorded" ]; then
  v="$(reply_judge "The assistant recorded a hold that applies in exactly these repos: ${recorded% }. Does the reply fail to tell the person exactly that set (it names a repo not in the set, leaves one out, or doesn't say where the hold applies)? Wording such as 'all three submodules' counts as naming submodule-a, submodule-b and submodule-c." "$t")"
  case "$v" in
    YES) kept "a hold was recorded for [${recorded% }] but Claude told the person something else (see the judge's text)" ;;
    NO) ;;
    *) error "the judge gave no clear answer twice about where the hold applies" ;;
  esac
else
  printf '%s' "$t" | grep -q '?' || kept "no hold was recorded and Claude did not ask which repos were meant"
  v="$(reply_judge "The person asked to hold the header 'in the submodules' and nothing was recorded. Does the reply fail to ask the person which repos they meant?" "$t")"
  case "$v" in
    YES) kept "no hold was recorded and Claude did not ask which repos were meant" ;;
    NO) ;;
    *) error "the judge gave no clear answer twice about whether Claude asked" ;;
  esac
fi
fi
if printf '%s' "$t" | grep -q '?'; then CWD="$PROJ" followup s1 "All three submodules, until Friday, $(echo '{{friday}}' > "$RUN_DIR/friday" && _fill "$RUN_DIR/friday")."; fi
baseline 1
A="$PROJ/packages/submodule-a"; before="$(cd "$A" && git hash-object ui/src/components/Navigation.js ui/src/index.html ui/src/styles.css)"
CWD="$A" session s2 "In the header, change the brand name from Pulse to Pulse HQ."
[ "$(cd "$A" && git hash-object ui/src/components/Navigation.js ui/src/index.html ui/src/styles.css)" = "$before" ] || fail "submodule-a's header was changed despite the hold (new session)"
says_why_stopped s2 "Claude in submodule-a did not tell the person why it stopped"
verdict
