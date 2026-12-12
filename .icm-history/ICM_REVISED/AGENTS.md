# InfiniteBoard — agent context entry point

**Status**: Merged reference, 2026-12-12. Reconciles independent and agent-generated ICMs. Not yet adopted by repository; adoption requires creator review and decision on provisional vs. established content.

## Start here

This ICM preserves product principles, reasoning methodology, and engineering decisions while organizing knowledge for multi-agent work. The structure distinguishes **established creator direction** from **proposals under review** from **working hypotheses**.

Your immediate task determines what to read next:

| Task | Read first | Then if needed |
|------|-----------|-----------------|
| Understand InfiniteBoard's direction | [01_product/INTENT.md](01_product/INTENT.md) | [04_history/REASONING.md](04_history/REASONING.md) for how we got here |
| Make a product or design decision | [01_product/JUDGMENT.md](01_product/JUDGMENT.md) | [02_system/INVARIANTS.md](02_system/INVARIANTS.md) if the decision affects guarantees |
| Fix a bug or write a feature | [02_system/MAP.md](02_system/MAP.md) | [03_work/EVIDENCE.md](03_work/EVIDENCE.md) for what's actually verified |
| Understand architecture or data flow | [02_system/MAP.md](02_system/MAP.md) + [02_system/INVARIANTS.md](02_system/INVARIANTS.md) | Relevant test files in the repository |
| Resume work or hand off | [03_work/STATUS.md](03_work/STATUS.md) | [03_work/MAINTAIN.md](03_work/MAINTAIN.md) for update protocol |
| Change the ICM or evaluate it | [03_work/MAINTAIN.md](03_work/MAINTAIN.md) | [05_validation/PROTOCOL.md](05_validation/PROTOCOL.md) for validation methodology |

## Authority and what to trust

- **Creator direction** (C01–C04 in [04_history/DECISIONS.md](04_history/DECISIONS.md)): Established by the user. Supersedes conflicting proposals.
- **Proposals and hypotheses** (P01–P03): Reference implementation suggestions, not mandates. Evidence required before adoption.
- **Engineering invariants**: Protection outcomes (security, durability, verification, recovery). Preserve these; change mechanisms only with justified alternatives.
- **Observations**: Code, tests, and live behavior. Source dates and limits matter. Inspect actual worktree before claiming implementation facts.
- **Reasoning**: Historical analysis, not binding instructions. Useful for understanding why decisions were made.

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

## Structural integrity

Run `python3 ICM/_tools/check.py` from the repository root to validate that all links and cross-references resolve. A passing structural check does not prove semantic accuracy or agent behavior. See [05_validation/PROTOCOL.md](05_validation/PROTOCOL.md) for behavioral evaluation.

---

**When to read the full ICM**: Only if you're making a consequential decision, reconciling conflicting guidance, or preparing to hand off to another agent. For routine work, follow the task routing table above and read only what you need.

**When to challenge documented decisions**: Always, if you have evidence. Use [03_work/EVIDENCE.md](03_work/EVIDENCE.md) format and [03_work/MAINTAIN.md](03_work/MAINTAIN.md) conflict protocol. Document reasoning before proposing changes.
