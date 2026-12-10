## Verified operational

- One live ordinary request produced a candidate via gpt-6-luna; the app reported browser verification passed, and live slider and disclosure interactions worked. The revision was not saved.

- No end-to-end shortcut experience was verified in this pass; compilation and builder routing have focused test coverage, while live-model generation and browser execution remain unverified.

# InfiniteBoard capability inventory

As of 2026-12-10. Live branch: codex/persistent-board-intelligence. The checkout had 25 pending changes before this task; preserved.

## Verified operational

- Codespace app on port 5173 serves the InfiniteBoard interface and /api/status.
- One ordinary prompt produced a generated candidate through the configured OmniRoute path on port 20128. This was a smoke call only; persistence and preview behavior were not checked, and provider-side cost was not returned.
- Context packet regression test passes after retrieved evidence was excluded from earlier graph-budget exhaustion.
- Laptop Hermes /health returned status ok, version 0.23.4. This verifies health only, not agent execution or bridge availability.

## Implemented but unverified

- Dirty checkout contains extension, OAuth, Context7, TinyFish, OpenAlex, file-ingestion, and runtime work; end-to-end behavior was not verified in this pass.
- Experience generation, state, and revision code exists; broad user-task reliability and recovery were not re-evaluated.

- The compact infiniteboard/experience-spec@1 route supports common text, chart, graph, table, image, and code elements; focused tests cover compilation, builder routing, and legacy code fallback.

## Experimental

- In that single ordinary-request trial, the model chose the HTML/CSS/JavaScript route rather than the compact spec. Token savings and model preference remain unmeasured.

- Source check: the study detail matches Lugtmeijer et al. (2025; N=577; 8-minute Hitchcock clip), but the paper measures age-related neural event timing, not subjective passage of years. The experience hedged this limit but exposed no citation. https://doi.org/10.1038/s42003-025-08792-4

- Context packet reserves bounded graph capacity for retrieved evidence and records evidence as graph nodes. Regression test covers a fixture source.
- Separate Codex task added a searchable Cline catalog (149 MCP servers, 16 plugins, 38 skills); live catalog/search and the Airtable credential form were verified. No source connection or generation through a connected extension was tested.

## Not implemented or blocked

- Current npm test: 10/13 pass; the 3 browser-dependent tests fail at launch because the Playwright Chromium executable is absent. No browser binary was installed.
- Cline directory UI/search is verified; no third-party source connection or invocation is verified. One-click OAuth, local MCP sandbox, MCP Apps rendering, plugin installation, and broad compatibility sampling remain unverified.
- No demonstrated cross-experience capability registration/composition, persistent procedural accumulation, small-model continuation, or bounded autonomous evolution.
- No controlled ordinary-request benchmark or model-independent accumulation benchmark yet.
