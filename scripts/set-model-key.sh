#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
home_key_dir="$HOME/.infiniteboard-mcp"
home_key_file="$home_key_dir/model-key"
state_dir="$(pwd)/.data/infiniteboard-app"
persistent_key_file="$state_dir/model-key"

fail() { printf 'Failure: %s
' "$1" >&2; exit 1; }
printf 'OmniRoute API key: ' >&2
IFS= read -r -s api_key || { printf '
' >&2; fail 'could not read key'; }
printf '
' >&2
[ -n "$api_key" ] || fail 'key must not be empty'
mkdir -p "$home_key_dir" "$state_dir" || fail 'could not create key directories'
chmod 700 "$home_key_dir" "$state_dir" || fail 'could not secure key directories'
umask 077
printf '%s' "$api_key" > "$home_key_file" || fail 'could not write home key file'
printf '%s' "$api_key" > "$persistent_key_file" || fail 'could not write persistent key file'
chmod 600 "$home_key_file" "$persistent_key_file" || fail 'could not secure key files'
unset api_key
if pgrep -f '^node server[.]mjs$' >/dev/null 2>&1; then
  pkill -TERM -f '^node server[.]mjs$' || fail 'could not stop the app process'
  attempt=0
  while pgrep -f '^node server[.]mjs$' >/dev/null 2>&1 && [ "$attempt" -lt 10 ]; do
    sleep 1
    attempt=$((attempt + 1))
  done
  pgrep -f '^node server[.]mjs$' >/dev/null 2>&1 && fail 'app process did not stop'
fi
if bash .devcontainer/start-app.sh >/dev/null 2>&1 && ss -ltn 2>/dev/null | grep -q '127.0.0.1:5173'; then
  printf 'Success: OmniRoute key saved and app restarted.
'
else
  fail 'key saved, but app restart failed'
fi
