# Current work status — checkpoint 2026-12-12

**Authority**: Provisional. Refresh against live worktree before implementation. No new priorities are established by this file.

## Current requested outcome

- Two independent ICM implementations compared and reconciled
- Merged ICM reconstruction complete; targeted corrections applied
- Repository adoption pending user decision after validator pass and fresh-agent behavioral evaluation
- D1 complete-source runtime implemented and exercised through actual preview iframe
- G1 remains unresolved: live configured-provider request aborted at ~160s despite source watchdog (E13)

## Known unresolved work

|| ID | Status | Success condition | Evidence / Next Steps |
||---|---|---|---|---|
|| G1 — long generation | Unresolved | Productive complex generation beyond 160s limit completes; true stall vs. user cancel remain bounded; previous revision preserved on failure | Current source has a 45s inactivity watchdog wired to streamed progress and provider deltas. Live request to the already-running app used configured gpt-6-luna and aborted at 160.1s during repair; it did not produce a verified candidate (E13). This disproves the prior assertion that the activity watchdog alone resolved the reported failure. The exact 160s cutoff is outside the tested source-level watchdog path or the running process is stale; cannot distinguish without inspecting/restarting the app's provider process, which could interrupt active use. A real >160s successful generation and live failure-recovery test remain outstanding. |
|| D1 — complete sources | COMPLETE (code + browser integration) | Generated experience can securely read/query/filter/aggregate complete authorized dataset | `window.board.sources` now enters both the actual `/api/preview` boot and Chromium verification. Preview binds sources to workspace-authorized saved experience or current upload; current revision uploads override prior source snapshot. API reads full source text, handles multiline quoted CSV, and has no silent row/match caps; explicit query/CSV/filter limits remain available. Browser end-to-end tests cover saved late-row reads, candidate/current-upload override, cross-workspace denial, source query/filter/aggregation, script-safe boot serialization, and 50,005-row CSV/1,205 search matches. See E12. |
|| I1 — ICM adoption | In progress | Root entry points, links and evidence reconciled; fresh agent navigation and behavioral evaluation performed | Evidence updated with E11; structural checks in progress |

## Local environment

**Location**: User's InfiniteBoard checkout, path ending in `InfiniteBoard-pr1-public`  
**Service**: `http://127.0.0.1:5173` (verify status before claiming it's running)  
**Provider**: Use existing authorized configuration; no unauthorized paid fallback  
**Disk status**: Prior report ~3 GB free with SQLite disk-full errors; confirm only if relevant to task

## Handoff cautions

Previous agent reported incomplete edits to `server.mjs` provider tests, changes in `AGENTS.md` and `scripts/start-local.sh`, plus untracked `test-fixes.mjs`. Latest worktree not independently verified.

**Before working**:
1. Run `git status` and `git diff` to see current state
2. Do not reset others' work
3. Preserve unrelated changes

## Update rule

Replace stale status with verified state; explicitly retain unknowns. Add task owner only if established. No invented milestones, percentages, or assignments. Record commits only with actual SHAs; record live validation only with reproducible observations.

---

**Next review**: Diagnose the 160s abort layer from the correct live-process launch/environment, then demonstrate a productive >160s generation and failure recovery before marking G1 complete. Do not restart the active server without confirming that it is safe. Update through [03_work/MAINTAIN.md](MAINTAIN.md) protocol.
