# Product direction — AI-generated experience runtime

This direction supersedes the canvas-first product assumptions in the original research and implementation plan. InfiniteBoard is a working name, not a requirement for a board.

## Fundamental product contract
The user expresses intent, optionally with source material and context. The agent creates or edits a complete, bespoke software experience, including its interface, layout, navigation, workflows, content, interaction and business logic. The result occupies the main application surface and is runnable, stateful and persistent. The user may save, reopen, clone, change, resume or switch between experiences. An experience may itself choose a board, chat, document, simulation, game, slideshow or any combination; none of those are mandatory types or prebuilt generation functions.

The fixed host owns only launch/resume, global AI invocation, session identity, permissions, cancellation, history/rollback, storage, runtime boundaries and recovery. It must not force generated experiences into cards, chat turns, a canvas, or a predefined component catalog. Host controls remain trustworthy and outside generated code. Generated experiences can have their own navigation and request AI actions through a mediated capability API. User intent, not a prescribed artifact format, determines what is built.

## Technical model
- Experience: project ID, user ownership, title, active version, source tree, entrypoint, runtime contract, permission grants, state schema version, provenance.
- Version: immutable manifest, content hash, source snapshot, build output, test evidence, prior version, migration.
- State: namespaced persistent KV/blob data with checkpoint/restore, version-aware migrations; distinguish code versions from user data.
- Run: intent + source context + observed experience + state summary -> agent plan -> write files -> build -> isolated preview -> exercise interactions -> revise -> publish atomically. Bounded time, budget, repair and cancellation; preserve last known good revision. Agent may choose the entire information architecture. No template classification required.
- Arbitrary browser apps first: HTML/CSS/JS or bundled React/TypeScript, assets, multiple routes, custom event handling. Serve from isolated origin/sandbox with restrictive default CSP; no host secrets, authenticated host DOM access or unrestricted external requests. Keep generated UI and trusted host visually/technically distinct.
- Optional isolated backend runtime for arbitrary software later; project-only files, CPU/memory/time limits, capability broker and explicit grants for external effects; no Docker socket or host credentials. MicroVM isolation for untrusted multi-user workloads.
- Generic agent primitives: inspect context, list/read/write project files, build, launch preview, inspect screenshot/DOM/errors, run tests, checkpoint, publish, restore, request capability, persist state and finish. MCP supplies optional external tools and capabilities, not a finite list of experience formats.
- Keep OmniRoute/direct authorized model adapter, official Codex subscription-authenticated agent path, optional Hermes, and project-specific developer MCP connector. Direct APIs must use legitimate credentials. Never represent ChatGPT Plus as a generic API key.
- No required React Flow, tldraw, Open Artifacts or quiz/PDF/PPTX generator as product kernel. Libraries may be chosen by the agent for particular projects. Generic file export/preview and build tools are sufficient foundations.

## Implementation order (after infrastructure verification)
1. Minimal host: prompt/context input, resume/switch experience, full-viewport isolated runtime, trusted escape/back and global AI instruction, persistent source/state and version history.
2. Real agent: generate an arbitrary app from vague intent, independently choose interface and interactions; build/test/revise/publish with receipts. Mock provider only for deterministic tests, never as a live-demo substitute.
3. Iterative experience editing: user asks for new interactions or layout, agent inspects existing project and state, patches code, tests migration and preserves user data. User can explicitly reset or restore. Support interaction-triggered agent requests via a scoped message API.
4. Capability integration: user-approved storage, source imports, web/search, model/tool access and external services. Generated code calls only scoped broker interfaces, not raw credentials.
5. Extensibility: dependency resolution, isolated server runtimes, background jobs with explicit limits, portability/export, responsive and accessibility checks. Add spatial canvas/document components only if chosen by a generated experience.

## Acceptance tests
- Prompt 'Help me learn the electromagnetic spectrum' -> agent creates its own end-to-end learning application without being directed to use cards, quiz templates or a board.
- Prompt 'Make something fun' -> independently generated playable software with different interaction model and visual identity.
- Prompt 'Help me organize this CSV' -> novel data experience with correct calculations and navigation appropriate to the input.
- Change one experience's interaction and information architecture through natural language, preserving user state; reload, switch away, reopen, and restore previous version.
- Test unseen request outside any predefined types. Verify live model generated substantive source files, not canned branches; exercise real DOM events and inspect runtime errors.
- Verify runtime cannot access host secrets, parent DOM, ungranted network or other experience data. Validate paths, limits, scope, permissions, rollback and failure recovery.
- Record live test results and limitations; do not claim completion based on mockups or fixture output.

## Design reference
Editable Figma concept: https://www.figma.com/design/X4ad5BO7ba9oyS8ZiFjO3V
Three illustrative screens (host, light lab, tiny planet). The example apps demonstrate variation, not a fixed catalog or required UI. The Figma mockups are not executable software.

Infrastructure-only work can proceed independently. Do not start feature coding until the user authorizes it after the infrastructure handoff.
