# InfiniteBoard implementation plan

## Product contract
A general-purpose agent-first infinite spatial board. Vague intent plus optional sources/selected artifacts -> AI chooses useful representations, creates real files and executable artifacts, lays them out, tests them, revises them, and persists them. Chat is a command input, not the main output. Independent of StudyAI.

## Stack and boundaries
- React/Vite/TypeScript, React Flow custom DOM nodes as initial board engine; free positioning, zoom, pan, resize, grouping, links, drag/interact modes. Evaluate gen-canvas upstream; do not make a production tldraw license a dependency.
- Node 24 backend, Zod, SQLite (node:sqlite if supported), file-backed immutable revisions. npm workspaces; committed lockfile. Board placements separate from artifact records.
- Runtime registry: arbitrary self-contained HTML/CSS/JS, Markdown, image, PDF/file, and eventually native docs/slides/sheets through Open Artifacts. One generic web-app runtime can host a game, website, simulation, dashboard, or something never anticipated. No fixed catalog of outputs.
- Audit/pin Open Artifacts and gen-canvas; prove actual Linux/headless editor/export/embedding contracts. Use bridge and preview if direct embedding unsupported. No fake integration.
- OmniRoute/OpenAI-compatible adapter with configured endpoint/key, direct authorized APIs optionally, deterministic mock explicitly labeled. Official Codex CLI/app-server separately with supported ChatGPT login; Hermes optional. Plus is not a general API key. No browser-token extraction, no automatic paid fallback.
- Browser sandbox: opaque origin iframe allow-scripts only, restrictive CSP denying network/forms/navigation/objects/external resources by default. No generated code in trusted DOM. No untrusted host shell; optional constrained Docker runtime later after tests, microVM for hostile multi-user workload. No secrets/home/host Docker socket mounted into generated artifacts.
- MCP capability registry, scoped board operations, separate developer connector for Codespace, private access/authentication, no unrestricted access to accounts.

## Repo layout
apps/web: board surface, inspector, prompt bar, run timeline.
apps/server: session-authenticated API, SSE, coordinator, artifact delivery.
packages/core: schemas, validated ops, layout algorithm, state machine.
packages/providers: mock, OpenAI-compatible, Codex, optional Hermes.
packages/artifacts: manifests, immutable source store, runtime registry, Open Artifacts bridge.
packages/mcp: board tool server, allowlisted external capability client.
tests/e2e: interaction, integration, negative security tests.
docs: ADRs, upstream pins, preflight, runbook, evidence. data/ gitignored.

## Records and API
Board(id,title,viewport,revision); Placement(id,boardId,artifactId,x,y,w,h,z,groupId?,locked); Artifact(id,kind,title,activeRevision,provenance,capabilities); Revision(id,artifactId,parentRevision,manifest,files,hash,status); Link; Run(id,boardId,prompt,selection,provider,state,budget); Event(runId,seq,type,payload); Manifest(kind,entrypoint,mime,files,renderer,permissions,exportFormats).
Run: queued -> inspect -> plan -> build -> verify -> commit -> complete; explicit failed/cancelled, bounded repair, persistent events. Validate paths, reject traversal/symlinks, enforce size/time limits, revision preconditions, atomic publish/rollback, idempotency. Layout avoids overlap and respects locked placements.
Tools: get_board, inspect_artifact, list_capabilities, create_artifact, write_artifact_files, publish_revision, move_placement, resize_placement, group_placements, connect_placements, capture_preview, test_artifact, export_artifact, request_attention, finish_run. Structured inputs/results; no arbitrary shell tool in product.
HTTP: GET /api/boards/:id, POST /api/runs, GET /api/runs/:id/events (SSE), POST /api/runs/:id/cancel, POST /api/board-ops, GET /api/artifacts/:id/revisions/:rev/download. Identity/ownership, CSRF and revision checks as applicable. Private ports, authenticated access.

## Milestones and gates
0. Provision dedicated Codespace, smallest machine, no billing changes. Check disk/CPU, pinned dependency licenses/API contracts, endpoint/model/tool capability, local agent bridge and MCPProxy access. Record honest blockers. Mock works without credentials; live acceptance needs real model.
1. Persistent board: drag/resize/zoom, select/group/link, arbitrary iframe + markdown, source export, version undo, reload/restart persistence. Unit + browser tests for layout/concurrency/paths/iframe isolation. Demo fixtures explicitly labeled.
2. Actual autonomy: provider-agnostic bounded tool loop, live generation and revision, operation receipts, cancel/error handling, preserve user changes. No canned topic-dependent output. A vague prompt yields useful heterogeneous artifacts when warranted; working interaction and persistence proven. Mock tests insufficient.
3. Visual/functional review: Playwright restricted test browser, runtime errors, screenshots, interaction checks, bounded repair, last good revision retained. Critique and revise selected artifact without modifying unrelated nodes.
4. Open Artifacts adapter: pin and prove native document/slides creation, rendering, revision and export. Verify exported files parse. If headless integration blocked, honest fallback exporters (e.g. print PDF, PPTX generator). Add file and CSV import.
5. Codex/Hermes workers and MCP: official authentication, explicit provider selection, capability probes, quota-aware fallback only approved routes; expose board tools to external agents, import selected capabilities; test permissions and failure recovery. Add MCP Apps/A2UI as renderers where beneficial.
6. Optional isolated server runtime: resource caps, no default egress, project-only filesystem, no credential inheritance, explicit approval for network/privileged actions; no unsafe fallback. Add multi-file apps, Python, media integrations only after runtime gate.
7. Product polish: board search, templates as optional starters, interaction events to agent, source provenance, export/backup, recoverable runs, accessible UI, cost telemetry. Multi-agent orchestration only if single worker reliable.

## Acceptance suite
- "Help me understand acid-base titration": useful explanation and functional interactive simulation chosen by model, not a prewritten fixture.
- "Make me something fun": playable original game; check actual state changes.
- "Explore this CSV": source-grounded chart/dashboard; verify numbers against fixture.
- "Design a website for a coffee shop": working responsive web artifact, then revise selected portion.
- "Turn this into a slideshow": actual exportable document/presentation, not a screenshot.
- Reload/stop/restart, revise and restore, cancellation, malformed tool calls, malicious iframe/path traversal, permission denial, no key leaks.
- Record command output, screenshots, test counts, model calls and known limits. Never claim implementation based on plans, static mockups or mocks alone.

## Reference upstreams from research
https://github.com/openartifactsai/open-artifacts
https://github.com/ReByteAI/gen-canvas
https://github.com/Anilturaga/Generative-UI
https://reactflow.dev/
https://github.com/openai/codex
https://github.com/cheaper-inference/OmniRoute
https://github.com/OpenHands/OpenHands
https://ts.sdk.modelcontextprotocol.io/v2/
