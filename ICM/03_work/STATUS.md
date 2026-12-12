# Current work status — checkpoint 2026-12-12

**Authority**: Provisional. Refresh against live worktree before implementation. No new priorities are established by this file.

## Current requested outcome

- Two independent ICM implementations compared and reconciled
- Merged ICM reconstruction complete; targeted corrections applied
- Repository adoption pending user decision after validator pass and fresh-agent behavioral evaluation
- D1 sources are stored once per workspace as bounded content-addressed files; experiences retain scoped references and read through the workspace capability bridge
- G1 source lifecycle now distinguishes provider transport activity, provider stalls, user cancellation, long generation, and explicit rework; controlled long-task tests pass, while real model output still fails verification/schema validation

## Known unresolved work

|| ID | Status | Success condition | Evidence / Next Steps |
||---|---|---|---|---|
|| G1 — long generation | Partial; live output not yet reliably verified | Productive complex generation beyond 160s completes; true stalls and user cancel remain bounded; previous revision preserved on failure | Provider transport activity refreshes the lifecycle watchdog even without visible text; 10-minute provider-idle and 30-minute request deadlines bound stalls, explicit cancellation propagates. Controlled 180s request and idle-abort preservation pass. Rework mode supports full replacement. Serial suite most recently passed 101/101 at prior checkpoint. Same-route live generations take >100s but still fail response/backend/browser validation; no experience has been published. The current output contract explicitly prefers raw HTML for single-file apps; repair includes bounded failed source/error. See E15. |
|| D1 — complete sources | Implemented; runtime integration tested | Generated experience can securely read/query/filter/aggregate complete authorized dataset | Uploaded source bodies now live once in workspace-scoped content-addressed files. Revision context contains only metadata and storage keys; preview HTML contains no source text; opaque iframe reads on demand through the existing workspace capability and expiring session. Current uploads override prior same-name sources; other sources remain available across revisions. Model context receives bounded excerpts, not full files. Tests verify 52,000-row late-record access, aggregates/search beyond former limits, source persistence across revisions, workspace denial, candidate verification, and no source body in preview or saved context. See E15. |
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

**Next review**: Fix or safely recover live provider output containing literal `\\n` in inline script (without weakening verification), then demonstrate a real complex generation that verifies, saves, reopens and remains interactive. Diagnose malformed backend-schema retries separately. Reduce browser-suite contention only with evidence-based isolation, not weaker assertions. Keep the current app on port 5173 and inspect whether it loaded the latest checkout before claiming live status.
