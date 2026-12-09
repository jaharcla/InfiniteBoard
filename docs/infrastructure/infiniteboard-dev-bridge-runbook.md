# InfiniteBoard Codespace bridge

## Automatic startup

The devcontainer runs `.devcontainer/start-bridge.sh` after every container start. The script:

- Starts the SSH service if it is not already running.
- Stores the Tailscale identity in the ignored, persistent workspace path `.data/tailscale/tailscaled.state`.
- Migrates the current identity from `/var/lib/tailscale/tailscaled.state` on first run, even if the old daemon is still running, then starts `tailscaled` from the persistent copy after a rebuild.
- Keeps the SOCKS5 and HTTP proxy listeners on loopback at `127.0.0.1:1055`.
- Leaves forwarded application ports private and does not create or print auth keys.
- Logs bridge failures without preventing the Codespace from opening.

The identity survives container stops and rebuilds because `.data/` is part of the persistent Codespaces workspace and is git-ignored. Deleting the Codespace/workspace also deletes this state; in that case, reauthenticate the device through the approved tailnet process.

## Apply this change once

Pull the branch containing the startup hook and persistent-state update. Before rebuilding, run the script once so it copies the currently active identity into persistent workspace storage:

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

Do not forward port 22 or 1055. The only forwarded application ports are 5173 and 8787, both private. Keep MCPProxy loopback-bound and authenticated. Do not put Tailscale auth keys in source files, command arguments, or logs.

## Current access note

On 2026-12-09, the Codespace needed manual SSH and Tailscale starts after a restart. SSH and the Tailscale device then reported ready, but this chat's Codespace shell tools still returned 401 or fetch errors. A connected Tailscale device alone does not verify the MCP shell route; verify that route separately before claiming the bridge is ready.
