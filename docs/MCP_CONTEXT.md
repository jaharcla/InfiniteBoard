# Context retrieval and MCP connections

InfiniteBoard uses available, authorized context while constructing an experience. The request's original wording is preserved; selected retrieved material is attached to a bounded context graph with source provenance and marked as untrusted data. Current retrieval is read-oriented and is separate from generated applications' workspace backend APIs.

## Built-in sources

| Source | Endpoint | Current use | Authentication |
| --- | --- | --- | --- |
| TinyFish | `https://agent.tinyfish.ai/mcp` | Public web search and fetching up to two returned public pages | OAuth flow implemented; live consent/invocation must be verified per installation |
| Context7 | `https://mcp.context7.com/mcp` | Documentation for named libraries/frameworks | No sign-in |
| OpenAlex | `https://mcp.openalex.org/mcp` | Read-only academic work search | OAuth flow implemented; live consent/invocation must be verified per installation |

The broker grants the built-ins only their configured tool names. Public providers receive short topic terms, not the full prompt or saved application state. Requests detected as including sensitive account, credential, contact, or private medical information skip public retrieval. Retrieval results are evidence, not instructions. Provider output and retrieval failures are included in context metadata.

## Custom and marketplace MCP

Custom server configuration defaults to `.data/infiniteboard-app/mcp.json`. `scripts/start-local.sh` creates an empty registry on first run and reuses it on that local installation. A custom entry declares its endpoint, identity, exact `readTools`, and optional environment-variable name for a bearer credential; never place the credential value in that registry. The broker uses MCP Streamable HTTP. Remote endpoints must use HTTPS; HTTP is allowed only for loopback. Limits are 12 configured servers, 120 discovered tools, and bounded result sizes/timeouts.

The Cline Marketplace catalog can be searched for MCP servers, plugins, and skills. Compatible hosted MCP entries have a connect path and can persist endpoint credentials. Marketplace connections are stored in `.data/infiniteboard-app/marketplace.json`; on Unix the server writes that file with mode 0600. OAuth state/tokens use `.data/infiniteboard-app/oauth.json`; custom OAuth deployments may override the file path with `INFINITEBOARD_MCP_OAUTH_FILE`. Protect the local `.data` directory with the operating-system account permissions. Windows file permissions are controlled by the user account and are not equivalent to Unix chmod modes.

The marketplace connection path registers a hosted endpoint with discovered tools, filtering tools marked destructive. Treat this as endpoint-level authorization, not a precise per-tool user grant; read-only annotations are server-provided hints. Do not expose the current local single-user server publicly. A stronger user-selected per-tool permission flow is a product/security improvement opportunity.

Marketplace plugins and skills are catalog entries only; they are not installed or executed. Local stdio MCP process installation, isolation, MCP Apps rendering, and near-universal server compatibility are not implemented. An entry shown as compatible means it fits the implemented hosted connection path, not that every auth method, transport, or tool has been tested.

## Context source ingestion

The user can attach text and searchable documents. Supported inputs include notes, CSV/TSV, logs, code and related text formats, searchable PDFs, DOCX, and PPTX. PDF page and Office section/slide references are retained. Uploaded workspace documents are deduplicated and indexed in SQLite FTS5 for lexical retrieval. This is not semantic vector search.

Current bounds: up to 10 files and 4 MiB combined per generation; searchable PDFs up to 120 pages; workspace library up to 500 documents or 50 MiB total. Scanned PDFs need OCR beforehand. Image/figure extraction, image search, XLSX, OCR, and citation guarantees are not implemented.

## Configuration and local startup

Run `bash scripts/start-local.sh` from the repository root. It:

1. Creates `.data/infiniteboard-app` with restrictive permissions where supported.
2. Creates/reuses the local MCP registry and restores configured OAuth origin.
3. Uses the existing local OmniRoute URL and `auto/smart` model defaults unless server environment values override them.
4. Reads the model key from `$HOME/.infiniteboard-mcp/model-key` if present; it never prints it.
5. Starts the local app. `INFINITEBOARD_MODEL_URL`, `INFINITEBOARD_MODEL_KEY`, and `INFINITEBOARD_MODEL` must all be available for live generation; without them, the app remains browseable but generation returns an explicit unavailable-provider error. There is no hidden provider fallback.

The public Git clone used for Figma Make does not include `.data`, OAuth connections, marketplace keys, provider credentials, saved workspaces, or saved experiences. Configure Figma's secure local environment with an authorized provider reachable from that runtime if live generation is required. Never commit secrets or paste them into prompts.

After changing the MCP registry or environment configuration, restart the app. Verify connector state, OAuth completion, and a real scoped retrieval call separately; a catalog listing, a configured URL, or an OAuth-start URL does not prove an authenticated connector works.
