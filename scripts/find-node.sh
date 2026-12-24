# Sourced, not run: every Node that may do, the likeliest first, one a line. $data: the data folder, when known.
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
