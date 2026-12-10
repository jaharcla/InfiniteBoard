# InfiniteBoard Codespace bridge

## Automatic startup

The devcontainer runs `.devcontainer/start-bridge.sh` after every container start. The script:

- Starts the SSH service if it is not already running.
- Stores the Tailscale identity in the ignored, persistent workspace path `.data/tailscale/tailscaled.state`.
- Migrates the current identity from `/var/lib/tailscale/tailscaled.state` on first run, even if the old daemon is still running, then starts `tailscaled` from the persistent copy after a rebuild.
- Keeps SOCKS5 on `127.0.0.1:1055` and the HTTP proxy on `127.0.0.1:1056`.
- Authenticates non-interactively from the `TAILSCALE_AUTH_KEY` Codespaces secret when persistent state is absent; the key is read from a temporary file and removed after use.
- Logs bridge failures without preventing the Codespace from opening.

The identity survives container stops and rebuilds because `.data/` is part of the persistent Codespaces workspace and is git-ignored. Deleting the Codespace/workspace also deletes this state; in that case, reauthenticate the device through the approved tailnet process.

## Apply this change once

Set a GitHub Codespaces secret named `TAILSCALE_AUTH_KEY` for this repository before rebuilding. The startup script uses it only when the persistent identity file is absent, saves the resulting state under `.data/`, and does not log the key. Pull the branch, then run the script once to migrate any existing identity:

```sh
git pull --ff-only
bash .devcontainer/start-bridge.sh
```

Then rebuild the Codespace container once so it loads the updated devcontainer configuration. The hook runs on later container starts automatically.

Verify from the Codespace terminal:

```sh
pgrep -ax sshd
pgrep -af tailscaled
tailscale status
```

## Network boundaries

Do not forward ports 22, 1055, or 1056. Forward only 5173, 8787, and 8765, all private; port 8765 serves the loopback-bound, authenticated MCP service. Keep MCPProxy loopback-bound and authenticated. Do not put Tailscale auth keys in source files, command arguments, or logs.

## Current access note

On 2026-12-09, the Codespace needed manual SSH and Tailscale starts after a restart. SSH and the Tailscale device then reported ready, but this chat's Codespace shell tools still returned 401 or fetch errors. A connected Tailscale device alone does not verify the MCP shell route; verify that route separately before claiming the bridge is ready.
