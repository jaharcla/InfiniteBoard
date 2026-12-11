# InfiniteBoard capability inventory

As of 2026-12-11. Checkout: `main`; verify the commit SHA with Git for the current handoff. This inventory separates running behavior from automated coverage and longer-term hypotheses.

## Verified operational

- **Local app and configured model route:** Express app serves the host and API. The existing local OmniRoute `auto/smart` route authenticated, and one ordinary-intent generation completed through it.
- **Progressive generation:** The live run emitted progress events; first stream event arrived in 68 ms, first experience materialization began around 9.5 seconds, and generation plus browser verification completed in about 64 seconds.
- **Sandbox verification:** The live generated candidate passed the Playwright verifier. A visible range control changed its rendered output. This is a bounded interaction smoke test, not a full user task benchmark.
- **Automated suite:** Full regression suite passed 51/51 after the coordinated-operation changes and handoff documentation updates (8.7 seconds). Chromium preview tests ran in the suite. The new multi-app route tests use synthetic fixtures and do not establish live provider interoperability.
- **Data contracts:** Automated tests exercise workspace ownership/isolation, saved experience revisions and state, restart/reopen behavior, declarative backend functions, context bounds, document indexing, provider parsing, and revision conflict behavior. These tests establish the tested code paths, not general reliability under arbitrary model-generated applications.

The live candidate from the single generation run was **not saved**. That run therefore does not prove that its generated data survives leaving the experience, a workspace switch, restart, or revision.

## Implemented but unverified

- **Workspace lifecycle and isolation:** Workspace create/update/archive/restore; workspace-scoped experience lists, reads, writes and search; per-experience archive/pin and revision restore/fork. There are no Folder entities, workspace clone/delete, or cross-workspace bridges.
- **Multi-experience operations:** Planner supports current-experience, selected-experience, and workspace scopes. Selected scope accepts up to eight experiences. Workspace planning exposes a compact catalog of at most 100 active experiences and can plan at most eight changes. Shared-contract plans become focused source patches with a two-build concurrency cap; fixture tests verify contract structure, browser checks, and failure-without-publish. Runtime permissions remain workspace-scoped rather than contract-scoped. Live provider generation and actual multi-app interoperability remain unverified.
- **Experience construction and revision:** Compact experience spec, HTML and multi-file projects; revisions receive prior editable source/state/history; project compiler and browser verifier run before publication. A live multi-application revision workflow has not been demonstrated.
- **Persistent runtime APIs:** `window.board.ready/save` and `window.infiniteBoardWorkspace` JSON, files, events, manifest and declarative service methods are implemented. Automated persistence/reopen tests pass; real user-created collections through every listed browser/workspace/revision/restart scenario have not been jointly demonstrated in one live generated app.
- **Declarative relational backend:** Per-workspace SQLite databases and per-experience table namespaces; typed schema, allowlisted operations, validation, bound values, additive migration, and cross-app service contracts. Arbitrary SQL/server code is not supported.
- **Context graph and live activity:** Each request builds a bounded graph with intent cues, context path, selected evidence, capabilities, previous experience summary where relevant, and source provenance. Progress events reflect actual retrieval/build/verification phases. It is ephemeral and lexical in key parts; it is not a durable recursively learning world model.
- **File ingestion:** Text, notes, CSV/TSV, logs, code, searchable PDFs, DOCX and PPTX extraction; workspace library uses SQLite FTS5 lexical search with page/section provenance. UI and parsers have automated coverage; broad real-world document robustness is not benchmarked.
- **Provider selection/routing:** Explicit OpenAI-compatible URL, key, and model environment configuration; local startup defaults to the existing OmniRoute route/model and reads the credential from the protected home-file location when present. No implicit paid fallback.
- **Figma Make bootstrap:** Repository now has project-specific setup/install/dev/verify/env scripts and an import brief. Shell syntax and the Node version gate passed; `verify` confirmed the running host page and `/api/status`. A Figma Make import and preview have not yet been run.

## Experimental

- **Compact experience spec:** Unit tests cover compilation and full-code fallback. In the single live ordinary-prompt run, the model chose full HTML instead; relative token savings and model selection remain unmeasured.
- **Workspace-level generated ecosystems:** The planner, shared contract, focused patch generation, shared storage, cross-app services and revision-checked batch review exist. The new orchestration tests use synthetic fixtures; no live provider run has demonstrated reliable multi-app generation or bidirectional interoperability. One earlier interconnection attempt failed at provider-output parsing, but the exact malformed output or truncation was not captured, so the root cause remains unknown. See [`COORDINATED_OPERATIONS.md`](COORDINATED_OPERATIONS.md).
- **Generation quality:** One ordinary prompt produced a verified candidate. This does not establish quality or preference over ChatGPT/Claude/Gemini across a task suite.
- **Autonomous tool use:** Read-only tool discovery/retrieval feeds the context packet. Tool invocation has not been proven for all advertised connectors or by a controlled ordinary-intent benchmark.

## Not implemented or blocked

- Durable evolving knowledge graph, recursive question discovery, model-independent procedural memory, knowledge consolidation, or demonstrated accumulated-intelligence gains.
- Universal MCP compatibility; local stdio server installation/isolation; MCP Apps rendering; plugin/skill installation and execution. The Cline catalog is searchable; compatible hosted MCP connect paths do not imply universal auth/protocol support. Plugin and skill entries are browse-only.
- Image/figure extraction, scanned PDF OCR, XLSX ingestion, semantic embedding/vector retrieval, or citation quality guarantees.
- Workspace cloning/deletion, folders, workspace export/import, cross-device sync, cross-workspace bridges, global user model, or separate per-workspace provider/MCP policy management.
- General-purpose autonomous continuation/evolution, multi-agent gains, sub-billion model parity, or near-zero inference cost have not been demonstrated.
- Multi-tenant/hostile-user security hardening. The current runtime is a local single-user system; do not expose it publicly as a multi-tenant service.
- Figma Make real Git synchronization/push/PR, cloud preview, and access to local data/provider services remain unverified. Figma documentation distinguishes authenticated GitHub workflows (push/PR) from a public URL clone (read-only Git).

## Reproducible checks

From the repository root:

```sh
npm test
git diff --check
```

For local Make smoke verification, run `.figma/make/setup`, `.figma/make/install`, `.figma/make/dev`, then `.figma/make/verify`. These verify the actual local API and page response, not provider availability or external connector authentication. Run one real generation separately only when a configured provider is available and within the user's budget.
