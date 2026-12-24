#!/bin/sh
# Runs one hook event in Node. Claude Code calls it as `sh run.sh <EventName>`, with the event's JSON
# on stdin.
#
# It needs Node 22 or newer. A version manager's shim may hand it the project's pinned (older) Node,
# so it falls back to other installs. Without a usable Node, the plugin stays out of the way: it says
# so once a day at session start and exits 0 everywhere else.
root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
event=$1
# The data folder: SUTARTA_DATA if set, else the one Claude Code gives the plugin (as in host.js). One that
# another CLI's session handed on, which this Claude Code was started inside, is that CLI's.
case "${SUTARTA_HOST:-claude-code}" in claude-code) ;; *) unset SUTARTA_DATA ;; esac
data=${SUTARTA_DATA:-${CLAUDE_PLUGIN_DATA:-}}
[ -n "$data" ] && export SUTARTA_DATA="$data"
input=$(cat)

# Fast path: a Read only matters where a hold or a note can come up. Each project with one has a file
# in hot/ listing the folders a read can bring something up under (a line "*": every read); a Read of
# a file anywhere else doesn't start Node. An empty file (written by an older version) is ignored
# until its project's next hook rewrites it. Shell built-ins only: no process is started for this.
# (Claude Code sends compact JSON and escapes quotes inside values, so a command's text can't fake
# this match.)
case "$event" in PreToolUse|PostToolUse)
  case "$input" in *'"tool_name":"Read"'*)
    [ "$event" = PostToolUse ] && exit 0
    [ -n "$data" ] || exit 0
    hot=
    # The path read, for the lines "~<pattern>" (a word a note's topic needs, in either case).
    fp=${input#*\"file_path\":\"}; fp=${fp%%\"*}
    for f in "$data"/hot/*; do
      [ -s "$f" ] || continue
      while IFS= read -r r || [ -n "$r" ]; do
        [ -n "$r" ] || continue
        [ "$r" = '*' ] && { hot=1; break 2; }
        case "$r" in '~'*) pat=${r#\~}; case "$fp" in $pat) hot=1; break 2 ;; esac; continue ;; esac
        case "$input" in *"\"file_path\":\"$r/"*|*"\"file_path\":\"$r\""*) hot=1; break 2 ;; esac
      done < "$f"
    done
    if [ -z "$hot" ]; then
      # SUTARTA_TRACE (measuring only): a read answered here, without Node, with its input (one line
      # of JSON from Claude Code; a read's input is a path and ids) so a replay can time it.
      if [ -n "${SUTARTA_TRACE:-}" ]; then
        case "$input" in
          *'
'*|'') printf '{"event":"PreToolUse","tool":"Read","fast":true}\n' >> "$SUTARTA_TRACE" ;;
          *) printf '{"event":"PreToolUse","tool":"Read","fast":true,"input":%s}\n' "$input" >> "$SUTARTA_TRACE" ;;
        esac
      fi
      exit 0
    fi ;;
  esac ;;
esac

# Fast path after a tool call: Node is needed only when the engine asked for it in this session (a
# watched block or a moment rule the call reached, a failure noted this turn: the file after/<session>),
# or the call names an instruction, memory or agent file or sutarta. A shell command skips Node only
# as a chain of plain readers (; && || | between them, 2>/dev/null and 2>&1 allowed): any other
# command could have written a secret into a knowledge file, which the after-hook sweeps, or failed
# in a way its output shows (a reader's output is never a lesson: it has no command to learn about).
# A tool not named here always runs Node. When Node runs, the reason goes with it
# (SUTARTA_AFTER_WHY) into the trace: flag, knowledge, sutarta, write, program or tool.
# A reader that writes a file all the same: sort -o FILE (also -uo, -oFILE), uniq IN OUT.
writes_arg() {
  set -f; set -- $1; set +f
  c=$1; shift; n=0
  for w in "$@"; do
    case "$c:$w" in
      sort:-o*|sort:-[!-]*o*) return 0 ;;
      uniq:-*) ;;
      uniq:*) n=$((n + 1)) ;;
    esac
  done
  [ "$c" = uniq ] && [ "$n" -ge 2 ]
}
why=
case "$event" in PostToolUse)
  sid=${input#*\"session_id\":\"}; sid=${sid%%\"*}
  case "$sid" in ''|*[!A-Za-z0-9_-]*) sid= ;; esac
  if [ -n "$data" ] && [ -n "$sid" ]; then
    if [ -f "$data/after/$sid" ]; then why=flag; else
    # The input without what describes the session, not the call: its paths and its model (a model
    # named claude-... would otherwise read as an instruction file and send every call to Node).
    body=$input
    for k in transcript_path cwd model; do
      case "$body" in *"\"$k\":\""*)
        pre=${body%%\"$k\":\"*}; rest=${body#*\"$k\":\"}; rest=${rest#*\"}; body=$pre$rest ;;
      esac
    done
    tool=${input#*\"tool_name\":\"}; tool=${tool%%\"*}
    reader=
    case "$tool" in
      Bash)
        # The command up to its closing quote; an escaped quote inside it (\") is a plain quote, harmless
        # once $ and backticks are refused. Any other escape stays a backslash: Node.
        raw=${body#*\"command\":\"}; cmd=; n=0
        while [ $n -lt 40 ]; do
          n=$((n + 1)); seg=${raw%%\"*}; raw=${raw#*\"}
          case "$seg" in *'\') cmd=$cmd${seg%?}Q ;; *) cmd=$cmd$seg; break ;; esac
        done
        for r in '2>/dev/null' '2>&1'; do
          while :; do case "$cmd" in *"$r"*) cmd=${cmd%%"$r"*}${cmd#*"$r"} ;; *) break ;; esac; done
        done
        case "$cmd" in
          *'>'*|*'$'*|*'`'*|*'\'*|*--output*|*--pre*|'') why=write ;;
          *'<('*) why=program ;; # cat <(prog) runs a program
          *)
            rest=$cmd
            while [ -n "$rest" ]; do
              part=${rest%%[;\|\&]*}; rest=${rest#"$part"}; rest=${rest#?}
              part=${part#"${part%%[! ]*}"}
              case "$part" in
                '') ;;
                'sort '*|'uniq '*) if writes_arg "$part"; then why=write; break; fi ;;
                ls|'ls '*|'cat '*|'head '*|'tail '*|'grep '*|'rg '*|'wc '*|pwd|echo|'echo '*|'git status'*|'git diff'*|'git log'*|'git show'*|'git branch'|'git branch '|'uniq') ;;
                *) why=program; break ;;
              esac
            done
            [ -z "$why" ] && reader=1 ;;
        esac ;;
      Read|Glob|Grep|Edit|Write|MultiEdit|NotebookEdit|TodoWrite|WebFetch|WebSearch|Task|Agent) ;;
      *) why=tool ;;
    esac
    # A reader can't write a knowledge file; any other call that names one, or sutarta, needs Node.
    if [ -z "$why" ] && [ -z "$reader" ]; then
      case "$body" in
        *[Cc][Ll][Aa][Uu][Dd][Ee]*|*[Aa][Gg][Ee][Nn][Tt][Ss].[Mm][Dd]*|*[Gg][Ee][Mm][Ii][Nn][Ii].[Mm][Dd]*|*.[Cc][Uu][Rr][Ss][Oo][Rr]*|*[Cc][Oo][Pp][Ii][Ll][Oo][Tt]-[Ii][Nn][Ss][Tt][Rr][Uu][Cc][Tt][Ii][Oo][Nn][Ss]*|*/[Mm][Ee][Mm][Oo][Rr][Yy]/*|*[Mm][Ee][Mm][Oo][Rr][Yy].[Mm][Dd]*|*/[Rr][Uu][Ll][Ee][Ss]/*.[Mm][Dd]*|*/[Ss][Kk][Ii][Ll][Ll][Ss]/*|*/[Aa][Gg][Ee][Nn][Tt][Ss]/*.[Mm][Dd]*|*/[Cc][Oo][Mm][Mm][Aa][Nn][Dd][Ss]/*.[Mm][Dd]*) why=knowledge ;;
      esac
    fi
    if [ -z "$why" ]; then case "$body" in *'sutarta '*) why=sutarta ;; esac; fi
    if [ -z "$why" ]; then
      if [ -n "${SUTARTA_TRACE:-}" ]; then
        case "$input" in
          *'
'*|'') printf '{"event":"PostToolUse","tool":"%s","fast":true}\n' "$tool" >> "$SUTARTA_TRACE" ;;
          *) printf '{"event":"PostToolUse","tool":"%s","fast":true,"input":%s}\n' "$tool" "$input" >> "$SUTARTA_TRACE" ;;
        esac
      fi
      exit 0
    fi
    fi
  fi ;;
esac
export SUTARTA_AFTER_WHY="$why"

# The Node that worked last time first, with shell built-ins only; the full search only when it fails.
if [ -z "${SUTARTA_NODE:-}" ] && [ -n "$data" ] && [ -f "$data/node-path" ]; then
  IFS= read -r np < "$data/node-path" || true
  if [ -n "$np" ] && [ -x "$np" ]; then
    printf '%s' "$input" | "$np" "$root/core/entry.cjs" hook claude-code "$event"
    [ $? -eq 0 ] && exit 0
  fi
fi

candidates() {
  printf '%s\n' "${SUTARTA_NODE:-}"
  [ -n "$data" ] && [ -f "$data/node-path" ] && head -n 1 "$data/node-path"
  command -v node 2>/dev/null
  printf '%s\n' /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node "$HOME/.volta/bin/node"
  ls -dr "$HOME"/.nvm/versions/node/v*/bin/node 2>/dev/null
  # fnm, asdf, mise: newest first; one too old is skipped by its exit code.
  ls -dr "$HOME"/.local/share/fnm/node-versions/v*/installation/bin/node "$HOME/Library/Application Support/fnm/node-versions"/v*/installation/bin/node \
    "$HOME"/.asdf/installs/nodejs/*/bin/node "$HOME"/.local/share/mise/installs/node/*/bin/node 2>/dev/null
}
list=$(candidates)
while IFS= read -r c; do
  [ -n "$c" ] && [ -x "$c" ] || continue
  printf '%s' "$input" | "$c" "$root/core/entry.cjs" hook claude-code "$event"
  # entry.cjs exits 0 for every hook it ran. Anything else (86: too old; 126/127: a version manager's
  # shim with no version set) means this Node didn't run it: try the next.
  [ $? -eq 0 ] && exit 0
done <<EOF_LIST
$list
EOF_LIST

if [ "$event" = SessionStart ]; then
  day=$(date +%Y%m%d)
  if [ -z "$data" ] || [ "$(cat "$data/no-node-notice" 2>/dev/null)" != "$day" ]; then
    [ -n "$data" ] && mkdir -p "$data" && printf '%s\n' "$day" > "$data/no-node-notice"
    printf '%s\n' '{"systemMessage":"Sutarta needs Node.js 22 or newer and found none, so it is off. Install Node 22+ or set SUTARTA_NODE to its path."}'
  fi
fi
exit 0
