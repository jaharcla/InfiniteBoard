# Evidence ledger — dated claims with provenance and limits

**Last updated**: 2026-12-12  
**Purpose**: Track what is actually verified vs. inferred vs. reported  
**Method**: Stable IDs, provenance, explicit limits, supersession tracking

| ID | Kind | Source and observation | Limits / next check |
|---|---|---|---|
| E01 | Report | User reported two Sonnet 5 generations at ~168-170s, ~10k output tokens, HTTP 499 and aborted generation | 499 alone doesn't identify cause; reproduce with request IDs, correlate client/server/provider cancellation |
| E02 | Code snapshot | Supplied `server.mjs` lines 405, 413: `setTimeout(()=>controller.abort(), input.scope==='experience'?160000:420000)` | Establishes absolute deadline in this snapshot, not live process or causal trace of E01 |
| E03 | Code snapshot | Supplied `context.mjs` lines 25-47: text chunks ~4200 chars, ranked globally; `sourceCandidates.slice(0,8)` | Explains finite prompt excerpts, not complete inventory of runtime APIs or upload persistence |
| E04 | Code snapshot | `lib/provider.mjs` uses `onDelta` for accumulated content/text/tool arguments in SSE parsing; signal passed to provider fetch | Must verify actual wiring and provider idle/first-token/nonstream phases |
| E05 | Agent report | Reported 45s activity watchdog and top-32 excerpts for one file; claimed complete access and 84/87 tests passing | Superseded by E06; larger excerpts not full dataset access |
| E06 | Agent correction | Reported 28/28 focused tests, full run 82/85 before callback fix, no complete rerun; no complete dataset API, no >160s live generation, no commit. Reported phase event watchdog, disk-full and ~3 GB free | Not independent reproduction. Check live checkout and run appropriate tests; no conclusion about current free disk or provider |
| E07 | Exports + reports | Prior sessions reported live experience creation, revision persistence, coordinated multi-app revisions; user provided generated Wordspace, Grid, Slidecraft exports | Exports alone do not establish live behavior; old tests do not establish current regression status. Avoid claiming only one generation ever succeeded |
| E08 | Archive inspection | Original exported ICM.zip includes thesis, principles, constraints, architecture, plan, history, status, inventory. Thesis asserts "externalized thought-state"; status omits G1/D1 | Review of exported archive, not necessarily entire checkout. Reconcile docs with creator hints and current repo |
| E09 | Agent report | Original ICM agent reported five structural checks passing | Not fresh-agent behavioral test; check actual references, navigation, and agent behavior |

**Source provenance**: E01/E05/E06 from user-supplied Hermes transcript. E07 from prior reported sessions and user-provided experience exports. E02-E04 from supplied source files. E08 from exported zip. E09 from ICM completion transcript.

|For conceptual evidence, see [04_history/REASONING.md](../04_history/REASONING.md). This ledger tracks implementation evidence, not philosophical positions.

|| E10 | Agent critical review | Hermes evaluation 2026-12-12: G1 implementation present (activity-based timeout code), no live generation test > 160s; D1 implementation incomplete (sourceFiles to context only, no runtime API for generated code to query data) | G1 needs live >160s generation + failure recovery test; D1 needs window.board.sources API + CSV query test + security test; Playwright blocker prevents full test suite |
|| E11 | Implementation + fixture test | Hermes implementation 2026-12-12: d1-sources-api.mjs implements window.board.sources API for generated experiences (createSourcesAPI factory). test-d1-sources-api.mjs: 8/8 tests pass (file listing, complete read including late records, query, CSV parsing, filtering, aggregation COUNT/SUM/AVG/MIN/MAX, error handling, security frozen API). Verified against D1 success condition: "Generated experience can securely read/query/filter/aggregate complete authorized dataset" | Fixture verified API works. Missing: Integration into server.mjs preview and browser-verifier.mjs boot script to inject API into iframe experiences. G1: Activity-based timeout code present but unverified with live >160s generation (requires model provider). @playwright/test blocked by file permissions preventing full test suite execution. |
|| E12 | Observed tests + local runtime | 2026-12-12, checkout `feature/continuous-intent` at `550fd83` plus scoped dirty changes. `node --test test/sources-runtime.test.mjs test/builder.test.mjs test/persistence.test.mjs test/backend.test.mjs`: 27/27 passed. Chromium executed a real preview iframe reading a late row from the workspace-authorized saved source; tests also verify current upload overrides saved source, cross-workspace preview returns 404, generated verifier sees aggregate/filter results, script-safe bootstrap, 50,005 CSV rows, 1,205 search matches, and explicit query limits. `python ICM/_tools/check.py --repo-root .`: PASS; `git diff --check`: PASS. | Isolated app/store fixtures with real local Chromium, not a model generation; preview HTML/data are test fixtures. Does not establish G1. Existing `test/runtime.test.mjs` still independently fails the counter interaction at runtime.test.mjs:102 (waits for value `1`, timeout 30s). Do not attribute that unrelated failure to this change without further diagnosis. |
|| E13 | Observed live runtime | 2026-12-12, running app `http://127.0.0.1:5173`, `/api/status` reported providerReady=true and model `gpt-6-luna`. A non-destructive complex generation request streamed for 160.1s, emitted 38 phase events, 25 tree events and 6 capability events, then returned `Generation failed; previous revision unchanged. No verified experience after 2 attempts: This operation was aborted`. No candidate was produced or saved. | This is a real live failure, not proof of resolution. It is consistent with the reported 160s cutoff despite current source's 45s idle watchdog. Current process predates this turn's source edits and must not be presented as executing them. Exact aborting layer is unknown; live success >160s and current-server retest remain unresolved. No credentials were read or logged. |

||## New evidence entry format

Use stable ID, date, kind (observed code / observed runtime / test / attributed report / hypothesis), exact source locator or commit, observation, limits, and next check if needed.

For tests: include command, environment, result/exit, relevant artifact or redacted trace, and whether fixture or live.

Mark superseded claims rather than preserving them as competing truths.

Avoid raw transcripts containing personal data, credentials, or account identifiers.

A source filename here identifies provenance, not a broken ICM navigation link.
