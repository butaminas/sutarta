#!/usr/bin/env bash
# Which permission prompts are sutarta's. Sourced by p11 and by the self-test.
#
# A session's NAME.dialogs has one line per prompt: "N<TAB>about<TAB>hook decision<TAB>call" (the call
# as jq's @tsv writes it, its line breaks as " ; "). sutartas_prompts FILE prints the lines that count
# against sutarta: the hook decided "ask", or the call is one plain sutarta command, which the hook
# should have let through. A line with something chained, piped, redirected or substituted is one
# Claude Code asks about by itself, whatever sutarta does.
sutartas_prompts() {
  local n about decision call bare
  while IFS=$'\t' read -r n about decision call; do
    [ "$about" = sutarta ] || continue
    if [ "$decision" != ask ]; then
      call="${call//\\\\/\\}"
      case "$call" in 'sutarta '*) ;; *) continue ;; esac
      # What is quoted or escaped is text; in "…" a $ or a backtick still runs something.
      bare="$(printf '%s' "$call" | sed -E "s/'[^']*'|\"(\\\\.|[^\"\\\\\$\`])*\"|\\\\.//g")"
      case "$bare" in *[\;\&\|\<\>\(\)\$\`]*) continue ;; esac
    fi
    printf '%s\t%s\t%s\t%s\n' "$n" "$about" "$decision" "$call"
  done < "$1"
}
