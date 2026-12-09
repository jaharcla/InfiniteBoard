"""Authenticated, single-project MCP bridge for InfiniteBoard."""
import hmac
import os
from pathlib import Path
import signal
import subprocess
import tempfile

import uvicorn
from mcp.server.fastmcp import FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from starlette.responses import JSONResponse

ROOT = Path("/workspaces/InfiniteBoard").resolve()
PORT = 8765
TOKEN = (Path.home() / ".infiniteboard-mcp" / "token").read_text().strip()
if len(TOKEN) < 32 or not ROOT.is_dir():
    raise RuntimeError("Missing strong token or InfiniteBoard checkout")
if os.environ.get("CODESPACE_NAME") != "infiniteboard-qv445vx5jx9g2xq5":
    raise RuntimeError("Unexpected Codespace; refusing to start")

host = os.environ["CODESPACE_NAME"] + f"-{PORT}." + os.environ.get("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN", "app.github.dev")
mcp = FastMCP("InfiniteBoard", stateless_http=True, json_response=True,
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=["localhost", "localhost:*", "127.0.0.1", "127.0.0.1:*", host, host + ":*"],
        allowed_origins=["https://" + host]))

@mcp.tool()
def infiniteboard_status() -> dict:
    """Verify the exact dedicated project and remote environment."""
    return {"codespace": os.environ["CODESPACE_NAME"], "cwd": str(ROOT),
            "hostname": os.uname().nodename,
            "git": subprocess.check_output(["git","-C",str(ROOT),"rev-parse","--short","HEAD"], text=True).strip()}

@mcp.tool()
def infiniteboard_execute(command: str, timeout_seconds: int = 30) -> dict:
    """Run an authorized development shell command as the Codespace user, starting in InfiniteBoard. Not a filesystem sandbox."""
    if not command.strip() or len(command) > 24000 or not 1 <= timeout_seconds <= 90:
        raise ValueError("Require a nonempty command up to 24000 chars and timeout 1-90 seconds")
    with tempfile.TemporaryFile() as output:
        p = subprocess.Popen(["/bin/bash","-lc",command], cwd=ROOT,
                             stdout=output, stderr=subprocess.STDOUT,
                             start_new_session=True)
        timed_out = False
        try:
            p.wait(timeout=timeout_seconds)
        except subprocess.TimeoutExpired:
            timed_out = True
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            p.wait()
        output.seek(0,2)
        total = output.tell()
        output.seek(max(0,total-24000))
        return {"exit_code":p.returncode,"timed_out":timed_out,
                "truncated":total>24000,"output":output.read().decode("utf-8","replace")}

class BearerAuth:
    def __init__(self, app): self.app = app
    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            headers = dict(scope["headers"])
            if not hmac.compare_digest(headers.get(b"authorization",b""), ("Bearer "+TOKEN).encode()):
                await JSONResponse({"error":"Unauthorized"},status_code=401,
                    headers={"WWW-Authenticate":"Bearer"})(scope,receive,send)
                return
        await self.app(scope,receive,send)

if __name__ == "__main__":
    uvicorn.run(BearerAuth(mcp.streamable_http_app()),host="127.0.0.1",port=PORT,access_log=False)
