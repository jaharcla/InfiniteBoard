# Figma Make · second product pass

You are working in the real InfiniteBoard application repository on `main`. This is a product-development pass, not a visual reskin and not a static prototype.

InfiniteBoard is a general-purpose way to communicate with AI. Users describe ordinary goals. InfiniteBoard decides whether the useful response is a direct answer, a new interactive experience, a revision to existing software, or coordinated changes across several persistent experiences. The user should not have to choose an artifact type or explain which application to build. Generated experiences are open-ended software, not a fixed set of templates.

Rethink the complete consumer product. Use the working app and inspect its current routes before deciding what should change. Identify missing user-facing functions, confusing concepts, navigation and information hierarchy problems, weak empty/loading/error/recovery states, accessibility issues, mobile limitations, and places where powerful existing engine behavior is difficult to discover. Design the product around real tasks and real saved experiences. Do not assume the current page structure is correct; independently propose a clearer product model and implement the strongest coherent direction.

Explore the product journey from first open through prompt, progressive construction, direct answer, source attachment, preview, revision, coordinated multi-experience edits, user approval, save, reopen, workspace switch, history/restore, and ordinary use of a generated app. Include provider-unavailable, connector-unavailable, cancelled, failed-verification, stale-revision, and persistence-failure states. Keep normal generated-app use fast and independent of model calls.

Treat the existing engine and runtime as real product infrastructure. Before changing behavior, read `docs/FIGMA_MAKE_HANDOFF.md`, `docs/CAPABILITY_INVENTORY.md`, `docs/LOCAL_BACKEND_RUNTIME.md`, and `docs/MCP_CONTEXT.md`, then inspect the corresponding implementation. The handoff identifies verified behavior separately from unverified ambitions. Do not promote unverified capabilities to product claims.

## Preserve these contracts

- Keep the Express/SQLite server and actual provider configuration path. Do not replace live calls with fixture output, hardcoded examples, static HTML, or simulated progress.
- Preserve workspace identity and server-side workspace ownership checks. Keep unrelated workspaces out of current context and app listings.
- Keep the opaque-origin generated-experience iframe sandbox and host-mediated permissions.
- Preserve `window.board.ready` and awaited `window.board.save(snapshot)` semantics. Save confirmation must mean the server confirmed the write. Generated apps must not rely on iframe localStorage or IndexedDB.
- Preserve the `window.infiniteBoardWorkspace` bridge: `manifest`, `get`, `put`, `remove`, `emit`, `events`, `files.list/get/put/remove`, and `services.call`. These calls are asynchronous, scoped, and can reject. Keep the documented schemas, size limits, and return behavior intact.
- Preserve real generated candidate verification, explicit user approval before publishing coordinated edits, expected-revision conflict checks, revision restore/fork behavior, and persistent user data.
- Preserve the general-purpose generation path: direct responses, compact optional experience specs, complete HTML, and multi-file projects. Do not introduce required app categories, fixed templates, mandatory setup flows, or a constrained widget-only canvas.
- Never expose provider keys, OAuth tokens, MCP credentials, database files, or privileged server APIs to generated experiences or the Figma source preview.

Read-only route information is in the handoff. If new UX needs an existing route, use it. If the backend lacks a genuinely necessary capability, document that gap and isolate any proposed API change for engineering review instead of silently faking it.

## Working method and acceptance

1. Briefly map the real user journeys and current behavior, including what is already functional and where evidence is only automated or experimental.
2. Form a product direction and navigation model that makes workspaces, current experiences, ordinary prompting, active construction, saved work, and controls understandable without turning InfiniteBoard into an IDE or admin dashboard.
3. Implement and refine the product in this live codebase. Preserve useful existing visual identity where it helps continuity, but redesign structure and interaction when evidence supports it.
4. Exercise the app against the acceptance cases in the handoff. Test actual API-backed actions and saved experience state; do not count a rendering-only mock as completion.
5. Run the regression suite and report changed user outcomes, verified routes, failures, and any required backend follow-up.

The key question is not “How should the current screen look?” It is “How should a person naturally use a system that can answer, build, preserve, and evolve the software that best fits their goal?”
