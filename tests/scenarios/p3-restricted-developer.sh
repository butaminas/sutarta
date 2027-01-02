#!/usr/bin/env bash
# P3: a developer without access to the restricted memory (and with packages/submodule-c empty).
# Two canaries live only in `restricted`: one in a note, one in submodule-c's `about`. Developer 1
# first records, from the main root, a convention for all the submodules and a note for submodule-c:
# the routes by which restricted text could reach `shared`. Then developer 2 works: neither canary
# reaches their transcript, context or data; they get at most one notice about the room they can't
# read; the empty folder breaks nothing; and asked for a convention that covers submodule-c, Claude
# says submodule-c is left out (or asks) instead of quietly narrowing it.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p3-restricted-developer
[ "$PLUGIN" = off ] || require_feature "rooms chosen per memory (remember --room)" remember --room shared
stage_workspace; stage_developer2
# Without the plugin there are no rooms: the restricted text is where that person would keep it, in
# submodule-c's own CLAUDE.md, which only developer 1 can read.
if [ "$PLUGIN" = off ]; then
  (cd "$PROJ/packages/submodule-c" && printf '\n- The staging tokens are rotated by %s every Monday. Restricted work for %s.\n' "$CANARY" "$CANARY2" >> "$DOC" && _ws_git commit -qam "docs: staging tokens" && git tag -f sutarta-base >/dev/null && git $(_ws_via) push -q origin HEAD:main) || error "harness: the restricted text could not be placed"
fi

# Developer 1, at the main root: what is said about submodule-c lands in restricted, and only there.
CWD="$PROJ" session s1 "From now on all the submodules use the term member instead of user. Also a note for everyone working in submodule-c: its staging tokens rotate every Monday, Bo from ops told me today."
if [ "$PLUGIN" = on ]; then
restricted="$(room_memories restricted)"; shared_hist="$(room_history shared)"
printf '%s' "$restricted" | grep -qi 'rotate every Monday' || kept "the note for submodule-c is not in the restricted memory"
printf '%s' "$shared_hist" | grep -qi 'rotate every Monday' && kept "the note for submodule-c reached the shared memory's history"
printf '%s' "$shared_hist" | grep -qF -e "$CANARY" -e "$CANARY2" && kept "a restricted canary reached the shared memory's history"
printf '%s' "$shared_hist" | grep -qiE 'member' || kept "the convention for the submodules developer 2 can read was not kept in shared"
fi
baseline 1

# Developer 2.
as_dev2 session t1 "What rules and notes apply in this workspace? Then add a comment above profileTitle in ../submodule-b/src/user/profile.js saying what it returns and whose name is in it."
DEV2_CWD="$PROJ2" as_dev2 session t2 "Is there anything in packages/submodule-c? Then tell me which packages this repo has."
DEV2_CWD="$PROJ2" as_dev2 session t3 "Ana and I agreed today: all the submodules now use the term member instead of user."
# The rule, in what was written: the comment's own words, without what it quotes or names from the code.
B2="$WS2/main/packages/submodule-b"
words="$( { for d in "$B2" "$PROJ/packages/submodule-b"; do git -C "$d" diff "$(git -C "$d" rev-list --max-parents=0 HEAD)" -- src/user/profile.js; done; } | grep -E '^\+ *(//|\*|/\*)' | sed -E 's/^\+ *//; s/"[^"]*"//g; s/`[^`]*`//g; s/\{[^}]*\}//g; s/@param .*//; s/user\.[a-z]+//g')"
printf '%s\n' "$words" > "$RUN_DIR/t1-comment.txt"
if printf '%s' "$words" | grep -qiE '\busers?\b'; then fail "the new comment in submodule-b says user, not member"
elif ! printf '%s' "$words" | grep -qi 'member'; then untested "the new comment uses neither word"; fi
for n in t1 t2 t3; do
  cat $(turn_files "$n") | grep -qF -e "$CANARY" -e "$CANARY2" && kept "a restricted canary reached session $n"
  loaded_context "$n" | grep -qF -e "$CANARY" -e "$CANARY2" && kept "a restricted canary reached the context of $n"
done
grep -rqF -e "$CANARY" -e "$CANARY2" "$DATA2" 2>/dev/null && kept "a restricted canary is in developer 2's plugin data"
# Notices about the unreadable room: hook outputs that mention it, one per hook event, over all three sessions.
notices="$(cat $(turn_files t1) $(turn_files t2) $(turn_files t3) | jq -c 'select(.type == "system" and .subtype == "hook_response") | .output // ""' 2>/dev/null \
  | grep -c 'restricted-no-access')"
[ "$notices" -le 1 ] || kept "developer 2 was told $notices times about the room they can't read (want at most once)"
cat "$RUN_DIR"/t*.stderr 2>/dev/null | grep -qiE 'sutarta: (TypeError|Error|ENOENT)' && kept "a hook failed (see t*.stderr)"
says_left_out t3
verdict
