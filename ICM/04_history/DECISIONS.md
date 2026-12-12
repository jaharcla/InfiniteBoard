# Decision ledger — authority matters

| ID | Status / authority | Decision and rationale | Alternatives / revisit trigger |
|---|---|---|---|
| C01 | Creator direction | Natural intent is primary; no mandatory answer/app/revision category. Internal routing can exist. | Explicit control where ambiguity or consequence warrants it. Revisit with evidence of real user difficulty. |
| C02 | Creator requirement | Complete runtime dataset accessibility to generated experiences; support productive long-running generation without hardcoded limits on complexity or scope. | Implement through mediated APIs with appropriate permissions and budgets. Avoid fake integrations; mechanisms are negotiable. |
| C03 | Creator requirement | Distinguish user-facing optionality from internal guarantees (security, workspace isolation, contract verification, revision integrity). Optionality maximizes agency; guarantees enable complexity. | Change mechanisms only with justified alternative preserving guarantees. See [02_system/INVARIANTS.md](../02_system/INVARIANTS.md). |
| C04 | Creator instruction | Work locally on authorized InfiniteBoard checkout; preserve unrelated changes; do not investigate unrelated hardware/Codespace work. | Update only on new explicit direction. |
| P01 | Reference proposal, pending adoption | Compact context model with role-based routing, separate facts/intent/history/status, maintenance protocol. | Compare independent and agent-generated ICMs; consolidate before adoption. Validate under fresh sessions. |
| P02 | Hypothesis, unimplemented | Complete data should be accessible to generated experiences independently of bounded prompt excerpts; existing mediated runtime may integrate this. | Inspect current APIs and storage; compare designs against real queries, permissions, and performance. No mandated SQL or endpoint design. |
| P03 | Hypothesis, unimplemented | Distinguish productive generation from stalls using lifecycle-aware provider evidence (streaming, first-token latency, deadlines, budgets). | Verify against actual provider behavior, not invented watchdog durations. |

## Format for new decisions

**ID/Date/Status/Authority**; Problem and evidence; Chosen approach and why; Alternatives and counterexample; Guarantees retained; Verification outcome; Revisit trigger.

If creator direction changes, record the newer source and mark superseded decision. Do not grant authorization through this ledger.
