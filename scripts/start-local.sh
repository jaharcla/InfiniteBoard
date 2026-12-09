#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export INFINITEBOARD_MODEL_URL="${INFINITEBOARD_MODEL_URL:-http://100.70.4.103:20128/v1}"
export INFINITEBOARD_MODEL_PROXY="${INFINITEBOARD_MODEL_PROXY:-http://127.0.0.1:1055}"
export INFINITEBOARD_MODEL="${INFINITEBOARD_MODEL:-auto/coding:free}"
if [[ -z "${INFINITEBOARD_MODEL_KEY:-}" && -s "$HOME/.infiniteboard-mcp/model-key" ]]; then
  export INFINITEBOARD_MODEL_KEY="$(cat "$HOME/.infiniteboard-mcp/model-key")"
fi
exec node server.mjs
