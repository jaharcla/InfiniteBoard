#!/usr/bin/env bash
# Restore the private development bridge whenever the Codespace container starts.
set -u

log() { printf '[InfiniteBoard bridge] %s\n' "$*" >&2; }

workspace_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
state_dir="$workspace_root/.data/tailscale"
state_file="$state_dir/tailscaled.state"
legacy_state_file="/var/lib/tailscale/tailscaled.state"

if ! command -v sudo >/dev/null 2>&1; then
  log "sudo is unavailable; SSH startup skipped"
elif pgrep -x sshd >/dev/null 2>&1; then
  log "SSH is already running"
elif sudo -n service ssh start >/dev/null 2>&1; then
  log "SSH started"
else
  log "SSH did not start; run sudo service ssh start from the Codespace terminal"
fi

if ! command -v tailscaled >/dev/null 2>&1 || ! command -v tailscale >/dev/null 2>&1; then
  log "Tailscale is not installed; private bridge startup skipped"
  exit 0
fi

# Migrate before checking for a running daemon. This also preserves state when
# the script is first run manually while tailscaled still uses the legacy path.
if ! sudo -n install -d -o root -g root -m 0700 "$state_dir"; then
  log "Could not prepare the persistent Tailscale state directory"
  exit 0
fi
if ! sudo -n test -s "$state_file" && sudo -n test -s "$legacy_state_file"; then
  if sudo -n install -o root -g root -m 0600 "$legacy_state_file" "$state_file"; then
    log "Migrated the existing Tailscale identity into persistent workspace storage"
  else
    log "Could not migrate the existing Tailscale identity"
    exit 0
  fi
fi

# Replace package-started daemons that do not use the persistent bridge settings.
if pgrep -x tailscaled >/dev/null 2>&1; then
  configured=1
  while IFS= read -r pid; do
    [ -n "$pid" ] || continue
    proc_cmdline="/proc/$pid/cmdline"
    [ -r "$proc_cmdline" ] || continue
    for required_arg in "--state=$state_file" "--socks5-server=127.0.0.1:1055" "--outbound-http-proxy-listen=127.0.0.1:1056"; do
      if ! tr '\0' '
' < "$proc_cmdline" | grep -Fqx -- "$required_arg"; then
        configured=0
        break
      fi
    done
    [ "$configured" -eq 1 ] || break
  done < <(pgrep -x tailscaled)
  if [ "$configured" -eq 0 ]; then
    log "Replacing a misconfigured Tailscale daemon"
    if ! sudo -n pkill -TERM -x tailscaled; then
      log "Could not stop the misconfigured Tailscale daemon"
      exit 1
    fi
    attempt=0
    while pgrep -x tailscaled >/dev/null 2>&1 && [ "$attempt" -lt 10 ]; do
      sleep 1
      attempt=$((attempt + 1))
    done
    if pgrep -x tailscaled >/dev/null 2>&1; then
      log "Misconfigured Tailscale daemon remained after 10 seconds"
      exit 1
    fi
  fi
fi

if pgrep -x tailscaled >/dev/null 2>&1; then
  log "Tailscale daemon is already running"
else
  if ! sudo -n test -s "$state_file" && [ -z "${TAILSCALE_AUTH_KEY:-}" ]; then
    log "Persistent Tailscale state is missing and TAILSCALE_AUTH_KEY is not set; daemon was not started"
    exit 0
  fi

  sudo -n nohup tailscaled \
    --tun=tailscale0 \
    --state="$state_file" \
    --socks5-server=127.0.0.1:1055 \
    --outbound-http-proxy-listen=127.0.0.1:1056 \
    >/tmp/tailscaled.log 2>&1 </dev/null &
  sleep 1
  if pgrep -x tailscaled >/dev/null 2>&1; then
    log "Tailscale daemon started"
  else
    log "Tailscale daemon failed to start; inspect /tmp/tailscaled.log"
    exit 0
  fi
fi

if [ ! -s "$state_file" ]; then
  if [ -n "${TAILSCALE_AUTH_KEY:-}" ]; then
    if ! (
      umask 077
      auth_key_file="$(mktemp)"
      trap 'rm -f "$auth_key_file"' EXIT
      printf '%s' "$TAILSCALE_AUTH_KEY" > "$auth_key_file"
      tailscale up --auth-key="file:$auth_key_file" --accept-dns=false
    ) >/dev/null 2>&1; then
      log "Tailscale auth-key bootstrap failed; verify TAILSCALE_AUTH_KEY and inspect /tmp/tailscaled.log"
    fi
  else
    log "Persistent Tailscale state is missing; set TAILSCALE_AUTH_KEY as a Codespaces secret for fresh starts"
  fi
fi

attempt=0
while [ "$attempt" -lt 10 ]; do
  if tailscale status >/dev/null 2>&1; then
    log "Tailscale control connection is ready"
    exit 0
  fi
  attempt=$((attempt + 1))
  sleep 1
done

log "Tailscale did not become ready; inspect /tmp/tailscaled.log"
exit 0
