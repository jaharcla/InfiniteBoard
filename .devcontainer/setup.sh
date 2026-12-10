#!/usr/bin/env bash
set -euo pipefail

workspace_root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$workspace_root"

mkdir -p "$workspace_root/.data/playwright"
chmod 700 "$workspace_root/.data" "$workspace_root/.data/playwright"

if ! command -v tailscaled >/dev/null 2>&1 || ! command -v tailscale >/dev/null 2>&1; then
  installer="$(mktemp)"
  trap 'rm -f "$installer"' EXIT
  curl -fsSL --connect-timeout 10 https://tailscale.com/install.sh -o "$installer"
  sudo -n bash "$installer"
  rm -f "$installer"
  trap - EXIT
fi

npm ci --include=dev --no-audit --no-fund
PLAYWRIGHT_BROWSERS_PATH="$workspace_root/.data/playwright" npx playwright install --with-deps chromium

