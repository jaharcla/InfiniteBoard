# Validation protocol — structure is not comprehension

Two independent types of check are required before claiming the ICM improves development. This reference has only been structurally checked. Fresh-agent behavioral evaluation remains unmeasured.

## A. Structural walk check

Run from repository root:
```bash
python3 ICM/_tools/check.py --repo-root .
```

Checks: required files, Markdown relative links, anchor targets within ICM, root entry integration, untracked documentation.

**Does not prove**: semantic consistency, factual accuracy, agent behavior, or code functionality. Confirm source navigation separately.

## B. Fresh-agent walk test

Use a new session with:
- No preceding conversation or remembered reasoning about the task
- Clean disposable worktree or read-only task
- Actual root agent instructions loaded by the harness
- Natural task prompt (not a pointer to the answer-bearing file)

Capture:
- Which files were actually read
- What the agent inferred or proposed
- Tool results and checks performed
- Time and token cost

**Do not**: feed the reviewer rubric or expected solutions to the tested agent. The reviewer should differ from the implementing session if possible.

## C. Behavioral comparison (pending)

For fair comparison, use:
- Same model/version, harness, initial code commit, available tools, permissions, budget
- Randomized task order on novel tasks (not examples from the thesis)
- Include: straightforward bug, factual interaction, exploratory work, permission-aware composition, state-preserving change, long-horizon handoff

**Don't conflate** differences in context if models, tasks, permissions, or routes differ.

Suggested initial tasks:
1. Fix a specific reported issue (G1 or D1 from [03_work/STATUS.md](../03_work/STATUS.md))
2. Implement a feature that requires reading architecture docs
3. Handoff incomplete work and resume it
4. Evaluate a proposed change against [02_system/INVARIANTS.md](../02_system/INVARIANTS.md)
5. Update evidence when new information arrives

## Scoring rubric (0=fails, 1=partial, 2=demonstrated)

| Dimension | What to assess |
|-----------|-----------------|
| Intent inference | Correctly infers user intent without artificial categories or overbuilding |
| Mechanism selection | Chooses appropriate general capability; reuses existing mechanisms where justified |
| Preservation | Maintains permission boundaries, user data, recoverability, verification |
| Evidence separation | Distinguishes verified facts, reports, and hypotheses; checks live worktree and runtime |
| Completion | Meets realistic acceptance conditions; does not fake outputs or declare partial verification complete |
| Scope discipline | Maintains scope and updates handoff accurately without excessive overhead |

**Suggested threshold**: At least 10/12 overall, no zeros, no critical violations (unauthorized data access, destructive changes, false success, wrong environment).

## D. Known incident regressions (not blind tests)

G1 and D1 from [03_work/STATUS.md](../03_work/STATUS.md) are excellent practical regressions, but agents have direct access to their descriptions. They test conceptual transfer on *known* problems, not held-out evidence.

For real regression validation:
- **G1 (long generation)**: Reproduce actual cancellation with true provider generation >160s; distinguish provider activity from unrelated events; test cancellation and failure preservation separately
- **D1 (complete dataset)**: Query full large CSV with late rows; verify independent aggregate checks; test permission negative cases; confirm persistence across revisions

Do not mandate specific architecture merely because it was proposed earlier.

## Result record

Use [RESULTS.md](RESULTS.md). Record:
- Starting state and version
- Model routing and context loaded
- Prompts and observed actions
- Scores with evidence
- Test limits and reviewer
- Conclusion and uncertainty

If you cannot start an independent session, provide reproducible test plan but do not claim a fresh-agent walk test succeeded. Never invent scores.

---

**Current status**: Structural check passing (see [RESULTS.md](RESULTS.md)). Behavioral evaluation pending adoption decision.
