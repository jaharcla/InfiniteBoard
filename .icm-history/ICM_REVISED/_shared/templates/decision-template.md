# ICM Decision Template

Use this template for new significant decisions. Include all sections; brevity is acceptable, but do not skip reasoning.

## Decision: [Brief title]

**ID**: [DXX-YYYYMMDD] (Decision, date)  
**Status**: [Creator direction / Reference proposal / Hypothesis / In progress]  
**Authority**: [Who established this — creator name, prior decision, evidence link]

### Problem

[What gap or conflict does this decision address? What evidence led to this decision?]

### Chosen Approach

[What was decided and why.]

### Alternatives Considered

[What else could have been chosen and why it was not.]

[Counterexample: A scenario where the alternative would be better, and why the chosen approach still stands]

### Guarantees Retained

[Which invariants from INVARIANTS.md must this decision preserve? What evidence would show this was violated?]

### Verification Outcome

[After implementation or decision, what real behavior/test results show this works as intended?]

### Revisit Trigger

[What circumstances would warrant reconsidering this decision? What new evidence would prompt change?]

---

## Example

**Decision**: Route agents to system MAP before detailed architecture docs

**ID**: D01-20261212  
**Status**: Reference proposal  
**Authority**: Reconciliation decision; prevents duplicate architecture maintenance

**Problem**: Agent ICM maintained detailed ARCHITECTURAL_FRAMEWORK.md that could drift from actual code. Maintenance burden and accuracy risk both high.

**Chosen Approach**: ICM routes agents to source (MAP.md + SYSTEM_MAP table) and repository docs, not to detailed architecture specs in ICM. Architecture lives in /docs/ where it must stay current with code.

**Alternatives**: 
- Keep detailed architecture in ICM (requires constant updates; duplicates repo docs)
- Remove all architecture guidance (agents would need to read source blind)

**Guarantees Retained**:
- Agents can still navigate to relevant code
- Architecture decisions remain visible in DECISIONS.md and REASONING.md
- Verification and isolation guarantees are explicit in INVARIANTS.md

**Verification Outcome**: Pending fresh-agent walk test. MAP.md routes correctly to actual source files as confirmed against supplied snapshots.

**Revisit Trigger**: If fresh-agent evaluation shows agents cannot navigate without detailed architecture docs, reconsider; if agents successfully navigate using MAP.md + source inspection, retain this decision.
