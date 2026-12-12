# Engineering invariants and their rationale

**Purpose**: Protection outcomes that must be preserved through any design change. These are what must survive, not specific implementation choices.

| Outcome | Why it matters | Evidence to seek when changing it |
|---------|---|---|
| **Scoped authority** | Generated code must not access parent DOM, host credentials, unrelated files, ungranted network, or other workspaces | Negative boundary tests, mediated request checks, scope validation, permission expiry |
| **Durable consistent user data** | A revision or failed operation must not corrupt or silently reset user progress | State-preserving revision tests, rollback tests, concurrency tests, migration/recovery on disposable copies |
| **Verified functionality** | Working-looking output can still be false or nonfunctional | Real interaction tests, data-dependent results, failure recovery, no fake provider/tool data |
| **Recoverable publication** | Unverified or failed candidates must not replace last good version | Atomic publication checks, conflict tests, coordinated rollback, corruption recovery |
| **Appropriate authorization** | Natural language convenience is not blanket permission for external writes or destructive actions | Correct scope and confirmation at consequential boundaries, audit trail |
| **Resource control without arbitrary restriction** | Protect memory, CPU, storage, provider budget without unnecessarily aborting productive work | Explicit lifecycle and cancellation reasons, progress/stall evidence, realistic workload testing, resource cleanup |
| **Provenance and honest status** | Users and future agents must know what data and services actually contributed | Source references, real provider outcomes, clear fixture/live distinction, secret redaction |

**Key principle**: Workspace isolation and organizational scoping are legitimate tools for these outcomes. Contracts can be inferred; they still need validation. Internal history can be automatic without forcing users to manage versions. Verification may be redesigned but not removed. Simpler UI is not grounds for deleting guarantees.

## Test discipline

- Run targeted regressions, then relevant broad suites
- A timeout, skipped test, or partial run is not a pass
- Report counts and exit status explicitly
- Test failure causes must be supported (not presumed); distinguish environment limits from defects
- Real workloads exercise the property under test (not just trivial examples)
- Keep fixture tests separate from live model runs
- Avoid leaking model keys, source contents, or private paths in public logs
- Preserve user changes and unrelated dirty files; stage only intended changes
