# Product judgment — decision method for material choices

For substantive design decisions, follow this method. Do not repeat ritualistic steps for every edit; use reasoning proportionate to the stakes.

## Decision framework

**1. What is the user trying to accomplish?**
   - What evidence supports this interpretation?
   - What would make a different interpretation more likely?
   - Are you assuming a category (artifact type, relationship mode) the user didn't specify?

**2. What classification have we inherited from conventional software or AI?**
   - Is this responsibility actually user-facing, or an internal mechanism enabling a guarantee?
   - Have you confused "the system chooses this internally" with "the user must decide this"?

**3. What are plausible paths to accomplish it?**
   - Answering directly (no new generation)
   - Extending an existing experience
   - Composing existing resources
   - Generating something new
   - Doing nothing (the request may already be satisfied)
   - Do not use this as a fixed output taxonomy.

**4. What is the simplest adequate *general* mechanism?**
   - What would fail for an unrelated task, real data volume, repeated use, or offline provider?
   - Avoid one-off solutions disguised as features.

**5. Which guarantees must survive?**
   - Authorization and permissions
   - Data durability and recovery
   - Actual function (not fake results)
   - Scoped capability access
   - Resource control without arbitrary restriction
   - Honest provenance and status
   - See [02_system/INVARIANTS.md](../02_system/INVARIANTS.md) for the full list.

**6. What would disconfirm your choice?**
   - Define a concrete negative case or failure mode.
   - Distinguish evidence from a plausible proposal.
   - Record important decisions and revisit triggers after testing, not a claim of perfection.

## Tensions to reason about (don't skip these)

| Tension | What to avoid |
|---------|---------------|
| Automatic inference vs. consequential ambiguity | Infer low-risk choices; expose or confirm significant effects. Avoid mode-pickers for every decision. |
| Transparency vs. burden and privacy | Useful provenance and concise rationale matter. Dumping retrieved secrets or internal reasoning does not. |
| Runtime reuse vs. access boundaries | Mediate authorized operations, not arbitrary SQL or unrestricted cross-workspace data. Discoverability ≠ access. |
| Reliability vs. complexity | Instrument and distinguish slow progress, stalls, explicit cancellation, exhausted resources, invalid outputs. Do not reject complex but viable work. |
| Exploration vs. durability | Preserve data and recovery without forcing ceremony. Some users want temporary exploration; others want final deliverables. |
| Generality vs. usability | Reusable primitives are valuable when they solve the problem. Do not add a universal abstraction layer just to sound aligned with a thesis. |

## Adversarial grounding exercise (for consequential decisions)

Before reading historical conclusions, inspect the relevant source code and (when authorized and available) the running product. Give a brief account of:
1. What it enables
2. What is observed vs. inferred
3. The assumptions behind your intended approach
4. One plausible counterexample to your assumptions
5. How engineering guarantees survive your proposed change

Then read the relevant history and reconcile disagreements. A novel well-supported conclusion is welcome; parroting the thesis is not.

Do not infer user preference from an unsupported model self-description.

---

**Next**: For frameworks and tools to validate your decision, see [02_system/INVARIANTS.md](../02_system/INVARIANTS.md). For what has already been decided, see [04_history/DECISIONS.md](../04_history/DECISIONS.md).
