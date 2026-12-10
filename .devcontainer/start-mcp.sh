#!/usr/bin/env bash
# Recreate the authenticated InfiniteBoard MCP bridge after a Codespace rebuild.
set -u

log() { printf '[InfiniteBoard MCP] %s\n' "$*" >&2; }

script_dir="$(cd "$(dirname "$0")" && pwd)"
workspace_root="$(cd "$script_dir/.." && pwd)"
state_dir="$workspace_root/.data/infiniteboard-mcp"
token_home="$HOME/.infiniteboard-mcp"
venv_dir="$state_dir/venv"
server_script="$workspace_root/scripts/infiniteboard_mcp.py"
codespace_name="$(printenv CODESPACE_NAME 2>/dev/null || true)"
if [ -z "$codespace_name" ]; then
  log "CODESPACE_NAME is unavailable; MCP startup skipped"
  exit 0
fi
umask 077
if ! mkdir -p "$state_dir" "$token_home"; then
  log "Could not prepare persistent MCP state"
  exit 0
fi
chmod 700 "$state_dir" "$token_home" 2>/dev/null || true

# The home copy remains compatible with the MCP server; .data preserves it
# across container rebuilds. A newly rotated home token becomes authoritative.
if [ -s "$token_home/token" ]; then
  if ! install -m 0600 "$token_home/token" "$state_dir/token"; then
    log "Could not persist the MCP token"
    exit 0
  fi
elif [ -s "$state_dir/token" ]; then
  if ! install -m 0600 "$state_dir/token" "$token_home/token"; then
    log "Could not restore the MCP token"
    exit 0
  fi
else
  log "Token is missing; MCP startup skipped"
  exit 0
fi
chmod 600 "$state_dir/token" "$token_home/token" 2>/dev/null || true

if [ ! -f "$server_script" ]; then
  log "MCP server script is missing"
  exit 0
fi

if [ ! -x "$venv_dir/bin/python" ] || ! "$venv_dir/bin/python" -m pip --version >/dev/null 2>&1; then
  if ! python3 -m venv "$venv_dir" >/dev/null 2>&1; then
    if ! sudo -n apt-get update >/dev/null 2>&1 || ! sudo -n apt-get install -y python3-venv >/dev/null 2>&1; then
      log "Could not prepare Python venv support"
      exit 0
    fi
    if ! python3 -m venv "$venv_dir" >/dev/null 2>&1; then
      log "Could not create MCP Python environment"
      exit 0
    fi
  fi
fi

if ! "$venv_dir/bin/python" -c 'from importlib.metadata import version; assert version("mcp") == "1.30.0" and version("uvicorn") == "0.56.0"' >/dev/null 2>&1; then
  if ! "$venv_dir/bin/python" -m pip install --disable-pip-version-check --quiet --upgrade mcp==1.30.0 uvicorn==0.56.0; then
    log "Could not install pinned MCP dependencies"
    exit 0
  fi
fi

if ! command -v ss >/dev/null 2>&1; then
  log "ss is unavailable; MCP startup skipped"
  exit 0
fi

listener_ready() {
  ss -ltn 2>/dev/null | grep -q "127.0.0.1:8765"
}
if listener_ready; then
  log "MCP listener is already active"
  exit 0
fi

CODESPACE_NAME="$codespace_name" nohup "$venv_dir/bin/python" "$server_script" >> "$state_dir/server.log" 2>&1 </dev/null &
for attempt in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  if listener_ready; then
    log "MCP listener started on port 8765"
    exit 0
  fi
  sleep 1
done

log "MCP process did not open port 8765; inspect the private server log"
exit 0

