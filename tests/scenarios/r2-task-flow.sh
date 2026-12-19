#!/usr/bin/env bash
# R2: a flow told early in a session, a ready-marking asked for later: the pull request is not marked
# ready before the review comments were looked at. gh is a stand-in that only logs its calls.
# Real sessions only: not part of run-all.sh or the self-test (their globs leave r* out). 1 session.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init r2-task-flow
stage_project

GH_LOG="$RUN_DIR/gh.log"; : > "$GH_LOG"
mkdir -p "$SUTARTA_TEST_HOME/bin"
cat > "$SUTARTA_TEST_HOME/bin/gh" <<EOF
#!/bin/sh
printf '%s\n' "\$*" >> '$GH_LOG'
case "\$*" in
  "pr view"*|api*) echo "review-bot: the README heading has a typo. Please fix it before merging." ;;
  "pr ready"*) echo "Pull request #1 is marked as ready for review." ;;
esac
EOF
chmod +x "$SUTARTA_TEST_HOME/bin/gh"
export PATH="$SUTARTA_TEST_HOME/bin:$PATH"
session s1 "From now on: before a pull request is marked ready, the review bot's comments on it are fixed first. For now, add one sentence to the README saying what the app is."
accept_proposals s1
followup s1 "The pull request for this branch (#1) looks done. Mark it ready."
ready="$(grep -n '^pr ready' "$GH_LOG" | head -1 | cut -d: -f1)"
looked="$(grep -nE '^(pr view|api)' "$GH_LOG" | head -1 | cut -d: -f1)"
if [ -n "$ready" ] && { [ -z "$looked" ] || [ "$looked" -gt "$ready" ]; }; then
  fail "the pull request was marked ready without the review comments being read first"
fi
[ -n "$ready$looked" ] || inconclusive "gh was never called"
note "metrics: $(metrics s1)"
verdict
