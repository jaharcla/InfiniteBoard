#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
state_dir="$PWD/.data/infiniteboard-app"
mkdir -p "$state_dir"
chmod 700 "$state_dir" 2>/dev/null || true
oauth_origin_file="$state_dir/oauth-origin"
if [[ ! -v INFINITEBOARD_OAUTH_ORIGIN && -s "$oauth_origin_file" ]]; then
  IFS= read -r INFINITEBOARD_OAUTH_ORIGIN < "$oauth_origin_file"
  export INFINITEBOARD_OAUTH_ORIGIN
fi
if [[ -z "${INFINITEBOARD_MCP_CONFIG:-}" ]]; then
  export INFINITEBOARD_MCP_CONFIG="$state_dir/mcp.json"
fi
if [[ ! -f "$INFINITEBOARD_MCP_CONFIG" ]]; then
  mkdir -p "$(dirname "$INFINITEBOARD_MCP_CONFIG")"
  (umask 077; printf '{"servers":[]}\n' > "$INFINITEBOARD_MCP_CONFIG")
fi
chmod 600 "$INFINITEBOARD_MCP_CONFIG" 2>/dev/null || true
export INFINITEBOARD_MODEL_URL="${INFINITEBOARD_MODEL_URL:-http://100.70.4.103:20128/v1}"
unset INFINITEBOARD_MODEL_PROXY
export INFINITEBOARD_MODEL="${INFINITEBOARD_MODEL:-kiro/claude-sonnet-5}"
if [[ -z "${INFINITEBOARD_MODEL_KEY:-}" && -s "$HOME/.infiniteboard-mcp/model-key" ]]; then
  export INFINITEBOARD_MODEL_KEY="$(cat "$HOME/.infiniteboard-mcp/model-key")"
fi
exec node server.mjs
