# InfiniteBoard developer bridge runbook

Updated: 2026-12-09

## Verified state

- Codespace `infiniteboard-qv445vx5jx9g2xq5`: GitHub reports `Available`, repository `jaharcla/InfiniteBoard`, branch `main`, clean. At the last status check before the documentation commit, the Codespace was 7 commits behind main revision `2629473aad14ae10df01ec038947160d3cee1879`; the live checkout SHA is unverified because SSH startup fails.
- The devcontainer config was read from `main` at commit `2629473aad14ae10df01ec038947160d3cee1879`; it includes the official `ghcr.io/devcontainers/features/sshd:1` feature. GitHub's managed SSH startup still reports that the container SSH server could not be started.
- GitHub forwarded app ports 5173 and 8787 remain private.
- MCPProxy config, database, and backups persist under the Windows user's `.mcpproxy` directory. MCPProxy is running on `127.0.0.1:8081` with MCP authentication required; an unauthenticated request returned 401. An authenticated initialize plus `tools/list` returned 200 and 13 proxy built-ins.
- The existing tunnel client remains on `127.0.0.1:8080`. No new relay or public listener was started. The 26 configured MCPProxy upstream entries persist, but the current CLI health view reports `Daemon not running` for all 26. No MCPProxy auto-start task/service is registered.
- The existing Gemini API connector returned model metadata from the free model-list endpoint. No model generation or paid inference was performed; the credential value was not read out or logged.
- The existing AnythingMCP default server already has 15 connector assignments. No additional slot or connector was created. The Tailscale connector's key-list permission returned 403; no auth key or Codespaces secret was created. No InfiniteBoard bridge or ChatGPT route is registered.

## Restore SSH access

In the terminal of the named InfiniteBoard Codespace, run:

```sh
set -eu
git -C /workspaces/InfiniteBoard remote get-url origin
git -C /workspaces/InfiniteBoard rev-parse HEAD
command -v sshd
sudo service ssh start
pgrep -ax sshd
```

If `command -v sshd` fails, rebuild the existing Codespace from the current `main` devcontainer config, then retry the checks. Do not expose port 22 or 2222 publicly. Once sshd is running, verify from ordinary PowerShell:

```powershell
gh codespace ssh --codespace infiniteboard-qv445vx5jx9g2xq5 -- 'set -eu; test -x /usr/sbin/sshd; pgrep -x sshd >/dev/null; git -C /workspaces/InfiniteBoard remote get-url origin | grep -q "jaharcla/InfiniteBoard"; printf "sshd=ready repo=jaharcla/InfiniteBoard\\n"'
```

## Resume the scoped bridge

1. Create a dedicated, single-use Tailscale auth key in the tailnet admin console if the existing OAuth connector cannot be granted auth-key creation permission. Keep the key out of chat and logs.
2. Store it directly as a repository-scoped Codespaces secret without reading it back:

   ```powershell
   gh secret set TAILSCALE_AUTH_KEY --app codespaces --repo jaharcla/InfiniteBoard
   ```

   Paste the key only into the CLI's secret prompt. Do not put it in command arguments, source files, or logs.
3. Join the Codespace to the tailnet as the Codespace user. Verify that MCPProxy is reachable only through its existing private transport; keep `127.0.0.1:8081` loopback-bound and authenticated.
4. Register a single InfiniteBoard-scoped bridge only after read-only status and a disposable file/terminal/job fixture pass. Preserve all existing connector assignments. Use a loopback-only SSH reverse forward from the Codespace to the durable host only after verifying the remote port and policy. If reverse forwarding is denied, stop without weakening policy or opening a public endpoint.
5. Record only redacted Codespace identity/status, verified checkout commit, private tunnel state, and credential availability. Never log secrets.

This runbook records infrastructure status only; it does not define InfiniteBoard product features.
