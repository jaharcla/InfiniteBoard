#!/usr/bin/env bash
# Start the InfiniteBoard host once after each Codespace start.
set -u

log() { printf '[InfiniteBoard app] %s\n' "$*" >&2; }

script_dir="$(cd "$(dirname "$0")" && pwd)"
workspace_root="$(cd "$script_dir/.." && pwd)"
state_dir="$workspace_root/.data/infiniteboard-app"
browser_dir="$workspace_root/.data/playwright"

if ! mkdir -p "$state_dir"; then
  log "Could not prepare app state directory"
  exit 0
fi
chmod 700 "$state_dir" 2>/dev/null || true
home_key_dir="$HOME/.infiniteboard-mcp"
home_key_file="$home_key_dir/model-key"
persistent_key_file="$state_dir/model-key"
mkdir -p "$home_key_dir" 2>/dev/null || true
chmod 700 "$home_key_dir" 2>/dev/null || true
if [ -f "$home_key_file" ]; then
  if cp "$home_key_file" "$persistent_key_file" && chmod 600 "$persistent_key_file" && chmod 600 "$home_key_file"; then
    :
  else
    log "Could not persist the OmniRoute key safely"
  fi
elif [ -f "$persistent_key_file" ]; then
  if cp "$persistent_key_file" "$home_key_file" && chmod 600 "$home_key_file" && chmod 600 "$persistent_key_file"; then
    :
  else
    log "Could not restore the OmniRoute key safely"
  fi
else
  log "OmniRoute key is missing; model requests may not authenticate"
fi

if [ ! -x "$workspace_root/node_modules/.bin/playwright" ]; then
  log "Node dependencies are missing; run .devcontainer/setup.sh"
  exit 0
fi
if [ ! -d "$browser_dir" ]; then
  log "Playwright browser cache is missing; run .devcontainer/setup.sh"
  exit 0
fi
if ! command -v ss >/dev/null 2>&1; then
  log "ss is unavailable; app startup skipped"
  exit 0
fi
if ss -ltn 2>/dev/null | grep -q "127.0.0.1:5173"; then
  log "App listener is already active"
  exit 0
fi

cd "$workspace_root"
PORT=5173 PLAYWRIGHT_BROWSERS_PATH="$browser_dir" nohup bash scripts/start-local.sh >> "$state_dir/server.log" 2>&1 </dev/null &
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  if ss -ltn 2>/dev/null | grep -q "127.0.0.1:5173"; then
    log "App started on port 5173"
    exit 0
  fi
  sleep 1
done

log "App did not open port 5173; inspect the private app log"
exit 0

