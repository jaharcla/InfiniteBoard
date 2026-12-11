# Figma Make setup notes

InfiniteBoard is a live Express application with SQLite persistence and a model-backed generation service. It has no deployable static build. Figma Make must run the Node server; do not replace live API behavior with a static preview, fixtures, or in-memory substitutes.

The `.figma/make` scripts use Node 22.13+ or 24+, install locked npm dependencies and Playwright Chromium, start on Figma's `PORT`, and verify both `/api/status` and the app page. The Chromium download is required for generated-experience verification.

The ignored `.data` directory holds local boards, workspaces, experience state, documents, MCP configuration, OAuth data, and marketplace connections. A fresh clone starts empty. Do not copy personal `.data` or credentials into the Figma source clone.

Live generation requires `INFINITEBOARD_MODEL_URL`, `INFINITEBOARD_MODEL_KEY`, and `INFINITEBOARD_MODEL` to be configured securely in the runtime. The normal local launcher can read the existing model credential from the protected user-home file. The Figma Make preview must be able to reach the chosen provider; private Tailscale/localhost routes are not available to a remote environment by default. Without a provider the UI and saved apps can load, but generation should show the real unavailable-provider state.

The repository is public. A public URL clone works without connecting GitHub but cannot push branches or open pull requests. Use the authenticated Figma GitHub connection if the design pass should return code changes to GitHub. Figma's local-codebase workflow is currently a limited beta with platform/account requirements; check Figma's current documentation before choosing it.

Figma Make import and preview startup have not been executed as part of this handoff. Import instructions and the product brief are in `docs/FIGMA_MAKE_HANDOFF.md` and `docs/FIGMA_MAKE_PROMPT.md`.
