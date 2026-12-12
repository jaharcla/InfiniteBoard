# InfiniteBoard — agent context entry point

**Status**: Merged reference, 2026-12-12. Reconciles independent and agent-generated ICMs. Not yet adopted by repository; adoption requires creator review and decision on provisional vs. established content.

## Start here — mandatory reading

Before task routing, read these two documents to understand current direction and work status:

1. **[Product intent](01_product/INTENT.md)** — creator commitments and what is not implied
2. **[Current work](03_work/STATUS.md)** — actual checkpoint, unresolved work, known blockers

Confirm the actual checkout, branch, dirty changes and requested scope. Work on the authorized local checkout, not an assumed Codespace. Do not investigate unrelated hardware, power, accounts or projects. Protect existing user data and other agents' changes. Never expose credentials. Current explicit user requests govern the task; historical agent suggestions do not authorize work.

## Read only what the task needs

After reading INTENT and STATUS, choose your route:

| Task | Read first | Then if needed |
|------|-----------|-----------------|
| Understand InfiniteBoard's direction | [01_product/INTENT.md](01_product/INTENT.md) | [04_history/REASONING.md](04_history/REASONING.md) for how we got here |
| Make a product or design decision | [01_product/JUDGMENT.md](01_product/JUDGMENT.md) | [02_system/INVARIANTS.md](02_system/INVARIANTS.md) if the decision affects guarantees |
| Fix a bug or write a feature | [02_system/MAP.md](02_system/MAP.md) | [03_work/EVIDENCE.md](03_work/EVIDENCE.md) for what's actually verified |
| Understand architecture or data flow | [02_system/MAP.md](02_system/MAP.md) + [02_system/INVARIANTS.md](02_system/INVARIANTS.md) | Relevant test files in the repository |
| Resume work or hand off | [03_work/STATUS.md](03_work/STATUS.md) | [03_work/MAINTAIN.md](03_work/MAINTAIN.md) for update protocol |
| Change the ICM or evaluate it | [03_work/MAINTAIN.md](03_work/MAINTAIN.md) | [05_validation/PROTOCOL.md](05_validation/PROTOCOL.md) for validation methodology |

## Authority and truth

- **Creator intent**: current product direction, not proof of implementation. Direct newer user direction supersedes it.
- **Engineering invariants**: preserve safety, permissions, data integrity and recoverability; changing a mechanism requires showing equivalent or improved guarantees and appropriate authorization.
- **Observations**: require provenance, scope and date/revision. Code establishes what that snapshot contains, not what a live server executes. Tests establish only what they cover.
- **Reports**: attribute prior agents' claims until reproduced or checked against artifacts.
- **Proposals**: hypotheses and alternatives, not tasks or mandates. No speculative roadmap outranks the user's work.
- **Historical reasoning**: learning material, never an instruction source by itself.

Do not use philosophy to bypass security, permissions, or authorization.

## What you won't find here (and why)

- Speculative feature roadmaps. Hypotheses are labeled; proposals await evidence.
- Pretended completeness. Gaps and unknowns are explicit.
- Credentials, secrets, or private paths. Configurations use relative paths or environment variables.
- Passive voice about implementation. If something "is done," there is evidence. If it's "in progress," see [03_work/STATUS.md](03_work/STATUS.md).

## Navigate by layer

```
01_product/          Product direction and decision methodology
02_system/           System model, navigation, invariants, evidence
03_work/             Current state, evidence ledger, maintenance protocol
04_history/          Reasoning, decisions, prior analysis
05_validation/       Validation protocol and results
_shared/             Schemas and templates
```

**Reference documents** (supporting materials):
- [RECONCILIATION_ACCOUNT.md](RECONCILIATION_ACCOUNT.md) — how both ICM implementations were merged
- [_shared/templates/decision-template.md](_shared/templates/decision-template.md) — format for recording new decisions

## Structural check

From the repository root: `python ICM/_tools/check.py --repo-root .`

A green check is only a structural result. Behavioral evaluation is separately described in [validation protocol](05_validation/PROTOCOL.md). NOT TESTED: semantic consistency, live runtime, fresh-agent behavior.

## Execute and resume

For consequential work, articulate the goal, a mistaken assumption to avoid, the constraints that must hold, and how a real result will be checked. For trivial maintenance, skip the philosophical exercise. Use tools and tests appropriate to scope. Stop only when done or genuinely blocked; do not manufacture evidence or substitute easier examples for the requested result.

At context compression, handoff, or task completion, reconcile current status and new evidence using [maintenance protocol](03_work/MAINTAIN.md). Keep updates small. Do not claim that reading the ICM proves understanding.
