# InfiniteBoard handoff for Figma Make

Date: 2026-12-10

## Architecture

- Host UI: `public/index.html`, `public/style.css`, `public/host.js`. `server.mjs` serves the host, context/generation routes, and isolated previews.
- Generation: `server.mjs` builds a bounded context packet from the active workspace, saved experiences, relevant capabilities, source files, and prior state. `lib/builder.mjs` calls the configured model, compiles a compact experience spec or full project source, verifies output, and can repair a failed attempt. The compact route is optional; full code remains supported. Vercel json-render is not installed; this route is implemented locally.
- Runtime: generated experiences execute in sandboxed preview frames. The host owns workspace selection and lifecycle. Preserve `window.board.ready/save` and the case-sensitive `window.infiniteBoardWorkspace` bridge: `manifest()`, `get(namespace,key)`, `put(namespace,key,value)`, `remove(namespace,key)`, `emit(type,payload)`, and `events(cursor,limit)`.
- Persistence: `store.mjs` uses SQLite for workspace records, experience revisions/state, restore/fork, and scoped shared data. Keep workspace identity on all reads/writes and avoid loading unrelated workspace context.
- Capabilities: discovery/registry, marketplace catalog, OAuth helpers, and provider routing live in `lib/capabilities.mjs`, `lib/context-capabilities.mjs`, `lib/marketplace.mjs`, `lib/mcp-oauth.mjs`, `lib/provider.mjs`, and `provider-parser.mjs`.

## Verified and unverified

Automated tests cover provider response parsing; compact-spec compilation and full-code fallback; builder retry with an injected verifier; SQLite revisions/conflicts/restore/fork/reopen; context provenance/bounds/permissions; and document normalization. Current `npm test`: 10/13 pass. Three browser-dependent tests fail at launch because the Playwright Chromium executable is missing in this Codespace. No browser was installed. `git diff --check` and syntax checks for `lib/` and `test/` passed.

No live model generation was run for this handoff. The five user-provided capability examples remain examples, not tests or templates. Multi-app sharing through genuinely generated experiences, live connector invocation, OAuth completion, local MCP isolation, MCP Apps rendering, and broad protocol compatibility remain unverified.

The working tree has a Cline catalog/search path. The capability inventory reports 149 MCP servers, 16 plugins and 38 skills; catalog/search and an Airtable credential form were checked, but no third-party connection or generation using one was verified. TinyFish, Context7 and OpenAlex are documented/configurable in `docs/MCP_CONTEXT.md`; live auth and invocation remain unverified. The server requires a configured model route/key (`INFINITEBOARD_MODEL_URL`, `INFINITEBOARD_MODEL_KEY`, `INFINITEBOARD_MODEL`); treat OmniRoute as unverified until a real request succeeds.

Node reports `node:sqlite` as experimental in this runtime. Browser verification is gated on Playwright Chromium availability.

## Figma Make contract

- Redesign host navigation, panels, responsiveness and controls while preserving the host/server/store/preview boundary.
- Preserve workspace scoping, `window.board.ready/save`, and every `window.infiniteBoardWorkspace` method. Keep provider credentials and privileged host APIs out of generated code.
- Keep previews sandboxed and preserve verification before publishing revisions. Ordinary app interactions should work without model calls.
- Do not turn the compact spec, component library, or the five examples into mandatory templates. The generation output must remain open-ended.
- Preserve persisted workspace/experience shapes or add migrations/compatibility shims before changing them. Do not regenerate saved apps during a visual pass.
- Use `docs/EXPERIENCE_RUNTIME.md`, `docs/IMPLEMENTATION.md`, `docs/ASSOCIATIVE_ENGINE.md`, `docs/MCP_CONTEXT.md`, and `docs/CAPABILITY_INVENTORY.md` as implementation references.

## Next verification gate

Make Playwright Chromium available in the development environment and rerun `npm test`. Then verify one low-cost live generation plus workspace save/reopen, and exercise connectors with their documented scopes. Do not report catalog/config checks as successful external use.

