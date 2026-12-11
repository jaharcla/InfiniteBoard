# InfiniteBoard · Figma Make handoff 2

Snapshot: 2026-12-11

Source of truth: public GitHub repository `jaharcla/InfiniteBoard`, branch `main`

Status: implementation and local regression suite verified. Figma Make bootstrap and the supervised server passed, but the embedded Make Browser session remained unavailable despite a healthy local response; do not treat the embedded preview as verified.

## Purpose of this handoff

Figma Make should rethink InfiniteBoard as a complete consumer product. Explore the product promise, onboarding, navigation, workspace and experience discovery, prompt-to-result flow, generated-app use, continuation, recovery, mobile behavior, accessibility, and visual identity. Identify missing capabilities and confusing flows from the actual product before proposing a direction. Do not limit the work to restyling existing screens.

InfiniteBoard is a general-purpose way to communicate with AI. The user states an ordinary goal; the system may answer directly, make an interactive experience, revise existing software, or coordinate several persistent experiences. The user does not choose a predetermined artifact category. Preserve that freedom and keep the generated experience open-ended.

## Import and run

- Repository: [github.com/jaharcla/InfiniteBoard](https://github.com/jaharcla/InfiniteBoard)
- Import the `main` branch. In Figma Make, choose Clone repository and use the public repository URL, or use the authenticated GitHub connection if changes should be pushed or submitted for review. A public URL clone is read-only for Git operations; authenticated GitHub integration is required to push branches or open a PR.
- The app is a live Express + SQLite application, not a static frontend. `.figma/make/install` and `dev` install and run the local server on Make's supplied `$PORT`. There is intentionally no static export or fake-data preview mode.
- A new clone starts with an empty ignored `.data` directory. It does not contain the developer's workspaces, saved experiences, MCP credentials, provider key, or local database.
- Generation requires a real OpenAI-compatible provider configured through `INFINITEBOARD_MODEL_URL`, `INFINITEBOARD_MODEL_KEY`, and `INFINITEBOARD_MODEL`. The local launcher can use the developer's existing local OmniRoute configuration; a Figma-hosted environment cannot be assumed to reach private/local network services. If provider readiness is false, the app should explain that generation is unavailable rather than simulate it. Never add credentials to Git, generated app code, Figma prompts, screenshots, or handoff files.
- Experience construction uses Playwright Chromium for real preview verification. The Make install script installs the matching browser after npm dependencies.
- Figma's local-codebase workflow is currently a limited beta with platform/account requirements; follow Figma's current setup instructions if that mode is unavailable. See [Make in your local codebase](https://help.figma.com/hc/en-us/articles/40775535020695-Make-in-your-local-codebase) and [Use Git with Figma Make](https://help.figma.com/hc/en-us/articles/44220165255063-Use-Git-with-Figma-Make-and-code-layers).

## Product and engineering boundary

The stable host owns prompt input, workspace selection, experience history, context and source inspection, model/provider status, progress, cancellation, permissions, review before publication, and recovery. A generated experience owns its content, information architecture, interaction model, ordinary application logic, and visual design. A generated app should not need a model call for normal use.

Figma Make may substantially reorganize and redesign the host. Keep the HTTP contracts, workspace identity, preview sandbox, generated app APIs, persistence semantics, provider path, and revision safety working. A visual prototype, mock connector, in-memory replacement, static export, or regenerated sample app is not a substitute for the live product.

## Current architecture

```mermaid
flowchart LR
  User[User intent] --> Host[Browser host\npublic/index.html, host.js, workspace-host.js]
  Host --> API[Express API\nserver.mjs]
  API --> Scope[Workspace-scoped operation planner]
  Scope --> Context[Bounded context graph\ncontext.mjs + capability retrieval]
  Context --> Provider[Configured OpenAI-compatible route]
  Provider --> Builder[Project parser/compiler\nlib/builder.mjs, lib/project.mjs]
  Builder --> Preview[Opaque-origin sandbox preview]
  Preview --> Verify[Playwright behavior smoke check]
  Verify --> Review[User reviews candidate or coordinated changes]
  Review --> Store[SQLite revisions, state, source, workspace data]
  Preview --> Broker[Scoped workspace bridge]
  Broker --> Store
  Broker --> MCP[Authorized read-only MCP broker]
```

- `public/` is the stable host. `server.mjs` serves the UI and API, validates workspace ownership, streams generation progress, compiles projects, creates sandbox previews, and commits confirmed candidates.
- `lib/builder.mjs` supports direct answers, complete HTML, and multi-file HTML/CSS/JS projects through one canonical editable-project path. Current supported bundles include React, React DOM, Lucide React, D3, mathjs, and Three.js.
- `lib/project.mjs` validates and compiles declarative projects with up to 48 text files and 220 KiB combined source. Arbitrary project code remains possible inside the generated experience; its server-side data operations use the constrained declarative backend described below.
- `lib/provider.mjs` calls only the explicitly configured OpenAI-compatible endpoint and model. No implicit paid-provider fallback is enabled.
- `store.mjs`, `lib/backend.mjs`, and `lib/document-library.mjs` provide persistence, revision history, workspace data and files, relational service execution, and searchable uploaded documents using SQLite.
- Generated HTML runs in a script-only opaque-origin iframe with a restrictive CSP, no parent DOM access, no arbitrary network access, no host filesystem, and no provider credentials. The host mediates allowed persistence and service calls.

## Workspace and experience behavior

Implemented workspace entities have an id, name, description, instructions, timestamps, and archive state. Experiences belong to one workspace and retain revisions, source snapshots, small per-experience state, tags, pin/archive metadata, and an optional declarative backend. Switching workspaces reloads the host with the selected workspace header on API calls. Server reads and writes check workspace ownership; IDs from another workspace do not grant access.

The current product does **not** have separate first-class Folder or Board database entities, workspace clone/delete, cross-workspace bridges, or a user-configurable per-workspace model/MCP policy screen. “Board”, “experience”, “application”, and “artifact” should remain flexible product language; do not invent rigid categories in the redesign.

The operation planner supports:

- `experience`: the current experience or a new one. Revision modes are update, rework, and copy. The update path receives the previous editable source, state, and recent revision history; it should preserve unrelated behavior and saved user data. If an existing experience has no safe editable source snapshot, the server refuses the revision instead of silently replacing it.
- `selection`: explicitly selected workspace experiences, up to eight.
- `workspace`: a compact catalog of up to 100 active applications is made available to the planner. It chooses a maximum of eight create/modify actions and may answer without changing software. Exact application-name mentions can route a normal update toward the named peer applications.

For multi-application changes, the planner can return a bounded shared-integration contract describing resources, each target's read/write responsibilities, data flows, and preservation invariants. InfiniteBoard then builds focused patches from each app's existing source, with at most two target builds running at once. Every candidate is compiled and browser-verified before it is shown for user approval; the approved set is saved through the revision-checked batch route. These contracts guide generation but are not a security boundary: the runtime still grants the generated app its existing workspace-scoped APIs. Fixture tests cover contract validation, the concurrency cap, browser checks, and failure-without-publish. Live provider generation and real bidirectional interoperability across existing apps have not been verified; treat this route as experimental. See [`COORDINATED_OPERATIONS.md`](COORDINATED_OPERATIONS.md).

Workspace lifecycle currently supports create, rename/update, archive, restore, application pin/archive/restore, search, experience fork, and per-experience revision restore. There is no workspace-level clone/delete/import-export workflow yet.

## Shared application infrastructure

Apps in one workspace share controlled data/services, not unrestricted SQL or one another's private tables:

- `window.infiniteBoardWorkspace.manifest()` discovers workspace applications, data schemas, relational schemas, and registered service functions.
- `get(namespace,key)`, `put(namespace,key,value)`, and `remove(namespace,key)` provide durable JSON data scoped to the workspace. Each value is limited to 64 KiB and the workspace JSON store to 5 MB.
- `emit(type,payload)` and `events(cursor,limit)` provide a bounded workspace event log (up to 2,000 records); consumers poll by cursor. There is not a push subscription/WebSocket API.
- `files.list/get/put/remove` provide shared binary assets. Each file is limited to 50 MB and workspace total to 512 MB.
- `services.call(serviceId,functionName,input)` runs a registered declarative service. Each relational table belongs to its generating experience and cannot be read directly by a sibling app. Apps compose through the owner's explicitly declared service functions, shared JSON, files, and events.
- A workspace backend is held in a per-workspace SQLite file under `.data/workspaces/`; workspace identity, app records/revisions/state, JSON, files, events, and documents are in the local board database. The host mediates every iframe request and derives the workspace from a short-lived preview capability.
- Declarative schemas support text, integer, real, and boolean columns; insert/select/update/delete/aggregate operations; validated filters and bound parameters; additive table/column/index migrations. Arbitrary generated SQL, server code, foreign-key migrations on existing tables, destructive schema changes, and unrestricted custom backend processes are not supported. Per-workspace relational storage is capped at 64 MiB; service results and mutations are bounded to 100 rows, preview capabilities expire after eight hours and allow 120 calls/minute. See [`LOCAL_BACKEND_RUNTIME.md`](LOCAL_BACKEND_RUNTIME.md).

Service calls and ordinary UI logic are deterministic and do not call an LLM. Avoid UI designs that imply every app interaction requires generation.

## Consolidated generation pipeline

Creation, extension, revision, and coordinated operations now share one project compiler and one publication path:

- New HTML output is normalized into an editable project snapshot. Multi-file output remains multi-file.
- Normal revisions require a hash-checked focused patch. The model receives the entrypoint, referenced dependencies, prompt-relevant files, the full-project base hash, touched-file hashes, bounded relevant state, and three recent revision prompts. Files omitted from model context remain in the project and cannot be silently replaced.
- Rework and copy remain explicit user actions. A legacy experience without editable source is not reconstructed from compiled HTML for a normal update.
- The full associative graph is retained for provenance and persistence, but model input uses a compact context containing selected evidence, failures, capabilities, and a structured workspace catalog. Workspace services are no longer embedded in a truncated evidence string.
- New applications receive relevant workspace applications, schemas, and service signatures in the same model request. The model decides whether reuse is useful; infrastructure does not force an application category or integration.
- Shared multi-app changes use the validated dynamic integration contract and focused per-target patches. Each candidate is compiled and browser-checked before approval, and approved revisions publish through one revision-checked batch.
- Streaming HTML remains scriptless while incomplete. Once a complete project compiles, the host shows the actual scripts in the ordinary opaque-origin sandbox with read-only workspace access and non-persistent state. Publication still waits for isolated browser verification and persistence.
- Provider parsing accepts documented direct responses, patches, projects, and complete HTML. It no longer searches arbitrary nested wrapper keys.
- Backend table changes and source revisions are staged together. A failed source or coordinated save rolls back uncommitted schema changes. Existing tables, columns, services, and functions remain; existing service inputs cannot be removed or narrowed, and newly added inputs must be optional.

## Context graph, source retrieval, and integrations

Each generation builds an **ephemeral, bounded request graph**, not a permanent world model. It includes the original prompt, up to 12 lexical intent spans, context-path nodes, selected source excerpts, previous experience context when applicable, available model/capability nodes, and retrieved evidence with source provenance. Defaults currently bound retrieval to six eligible capabilities, 64 nodes, and about 6.5 seconds per source; the prompt and graph are sent to the configured model as a compact context packet. Context and capability progress are streamed to the host. Retrieved text is marked as untrusted data. The tree/graph is a real execution trace, but not hidden chain-of-thought.

Implemented built-in read integrations:

- TinyFish: configured OAuth, public web search/page retrieval, exact granted tools.
- Context7: public documentation for named libraries/frameworks.
- OpenAlex: configured OAuth, read-only academic work search.
- Custom MCP: Streamable HTTP discovery and exact configured tool-name grants from the private local registry; remote endpoints require HTTPS except loopback HTTP. Credential values stay in server-side environment/local auth storage.
- Cline Marketplace: searchable listing data for MCP servers, plugins, and skills. Compatible hosted MCP endpoint entries can be connected through a path that accepts tools not marked destructive; remote tool annotations are hints rather than enforceable per-tool consent. The plugins/skills catalog is browse-only; installation, local stdio MCP execution, MCP Apps rendering, and universal connector compatibility are not implemented.

The registry defaults to `.data/infiniteboard-app/mcp.json`; OAuth material and marketplace connections are stored under private `.data` paths. `scripts/start-local.sh` creates the registry if absent. Connector configuration, OAuth start/callback code, and catalog browsing exist; an individual connector is only “verified operational” after live authentication and a real tool invocation are observed. The Figma clone has none of this local `.data` or authorization state.

Document ingestion accepts text, Markdown, CSV/TSV, logs, source code and related text formats, searchable PDFs, DOCX, and PPTX. Text is chunked and indexed with SQLite FTS5; retrieval is lexical, not embedding-based semantic retrieval. PDF page and Office section/slide provenance is retained. Up to 10 attached files and 4 MiB combined per generation; PDFs are capped at 120 pages. Scanned PDF OCR, image/figure extraction, image search, XLSX parsing, and a standalone semantic vector index are not implemented.

The context graph does not persist as a recursively evolving knowledge graph, perform autonomous research expansion, or learn model-independent procedures. See [`ASSOCIATIVE_ENGINE.md`](ASSOCIATIVE_ENGINE.md) for the north-star specification and the implemented boundary.

## Persistence contract (do not break)

Small app state:

```js
const saved = await window.board.ready;
await window.board.save({ ...saved, selectedId: "item-1" });
```

`ready` resolves to the last saved JSON snapshot. `save(nextState)` asynchronously replaces the whole snapshot and resolves only after the host confirms the SQLite write. State must be a JSON object no larger than 64 KiB. It rejects on serialization, size, host, timeout, or persistence errors. Await it, catch failures, retain unsaved edits, and only show “saved” after resolution. Opaque-origin sandbox storage can reject; native persistence must never depend on localStorage or IndexedDB.

Use workspace JSON for small shared records, workspace files for binary/large collections, and declarative service tables for relational records. Those methods are asynchronous and workspace-scoped. Their exact limits and failure behavior are in [`LOCAL_BACKEND_RUNTIME.md`](LOCAL_BACKEND_RUNTIME.md). Ordinary edits in generated software should not trigger a model call.

Revision source and saved state are distinct. Restoring/forking source does not roll back shared workspace data; a fork receives independent relational rows and does not clone private rows. A fresh import has no `.data` and will create new local data. Preserve this separation and the actual success/failure outcomes in the redesigned UI.

## Verification evidence and limits

- Automated regression suite: **54/54 passed** after the consolidation pass. Coverage includes strict generation parsing, compact model context, relevant revision-source selection, progressive and read-only functional previews, provider handling, workspace isolation, staged relational schema publication, backward-compatible service evolution, documents, revisions, persistence, and fixture-based multi-app orchestration. The latter does not prove live model generation or real-app interoperability.
- Local OmniRoute: configured `auto/smart` route authenticated successfully and was used for a live request. One ordinary-intent generation produced an unsaved candidate, streamed progress, passed the Playwright browser verifier, and showed a visible range-control effect. In that run the first stream event arrived at 68 ms, materialization began at about 9.5 s, and completion took about 64 s. The candidate was **not saved**, so this does not prove persistence of that generated experience.
- Existing persistence, workspace authorization, and coordinated revision paths have deterministic automated tests. End-to-end model-generated cross-app collaboration, user-created records through process restart and revision, multiple concurrent workspace usage, OAuth consent completion, real third-party tool invocation, and the embedded Figma Make Browser remain unverified.
- Browser verification checks sandbox rendering, console errors, and representative controls. It is a bounded smoke check, not formal proof of security or complete functional correctness.
- The local runtime is designed for one trusted local user. It is not hardened as a hostile multi-tenant service. Keep `.data` protected and do not expose the server publicly without an independent security design.

The five examples in prior product briefs are capability illustrations, not templates and not passed benchmark results. There is not yet a controlled benchmark showing frontier-chat superiority, small-model parity, autonomous evolution, broad MCP compatibility, or reliable full-stack generation across arbitrary ordinary prompts.

## Files to read before editing

- [`FIGMA_MAKE_PROMPT.md`](FIGMA_MAKE_PROMPT.md) — paste-ready second-pass product brief.
- [`CAPABILITY_INVENTORY.md`](CAPABILITY_INVENTORY.md) — four-state operational inventory and evidence boundary.
- [`LOCAL_BACKEND_RUNTIME.md`](LOCAL_BACKEND_RUNTIME.md) — schema, service, storage, and isolation contract.
- [`MCP_CONTEXT.md`](MCP_CONTEXT.md) — connector permissions and source retrieval.
- [`EXPERIENCE_RUNTIME.md`](EXPERIENCE_RUNTIME.md) — product/runtime north-star; compare its specification to the current verified limits above.
- [`ASSOCIATIVE_ENGINE.md`](ASSOCIATIVE_ENGINE.md) — context graph vision and what is implemented today.
- [`IMPLEMENTATION.md`](IMPLEMENTATION.md) — historical plan; it predates the current runtime and must not override this handoff or current code.

## Suggested product evaluation

Start by using the live host as a consumer, not by assuming the existing navigation is right. Explore an empty install, one saved experience, a workspace with several apps, a generation with attached sources, a direct question, a revision, a workspace-wide request, an unavailable provider, and a failed or interrupted operation. Identify which parts should be visible, progressive, contextual, or out of the way. Keep familiar controls for workspace identity, current app, save/revision status, permissions, cancellation, provider availability, and recovery even if the overall navigation changes.

Judge proposed changes against working real routes and contracts. Add or change interaction design freely when it preserves these behaviors; ask the engineering owner before changing persisted shapes, provider/auth flows, API semantics, generated iframe privileges, or the runtime contracts.

## Live-provider work remaining

Codex should test, with an explicitly configured provider and bounded budget:

1. A new application that discovers and reuses a compatible existing workspace service without being told its service id.
2. A small extension to a large multi-file application, confirming the returned patch touches only selected files and preserves state and unrelated behavior.
3. A schema addition with an optional service input, followed by reopen and deterministic data reads.
4. A selected two-application request that produces a shared contract, focused patches, user approval, and real bidirectional data exchange after publication.
5. Progressive raw HTML, multi-file, and revision-patch generation, confirming that the interactive candidate appears before verification without mutating workspace data.

The individual candidates and contract shape are automated and tested. Reliable model choice, generated integration correctness, bidirectional cross-app behavior, connector authentication, and latency/quality under the live provider remain unverified.
