# Agent instructions
Read docs/EXPERIENCE_RUNTIME.md and docs/ASSOCIATIVE_ENGINE.md FIRST. They supersede canvas-first assumptions in docs/IMPLEMENTATION.md, retained for infrastructure/historical context. Build a general-purpose programmable AI experience surface with a bounded associative context engine before the main builder. No fixed artifact catalog.

**Local development location**: `C:/Users/Owner/Documents/Codex/2026-12-10/infiniteboard-researching-the-next-paradigm-of/InfiniteBoard-pr1-public/`

Work directly in this local repository. Do not touch StudyAI. Keep private ports, never expose secrets, verify real behavior, report blockers. Verify node:sqlite or pin compatible Node 24. No new paid service without explicit approval.

## ICM entry point

For InfiniteBoard development context, start with **[ICM/AGENTS.md](ICM/AGENTS.md)** — it contains the product direction, decision framework, current work status, and evidence ledger.

---

## Reuse-first implementation (explicit user direction)
Do not assume a greenfield implementation. Before choosing architecture or implementing major features, search and evaluate existing open-source applications, agent runtimes, experience-generation systems, sandbox/runtime frameworks, persistence engines, and relevant libraries. A single existing project may serve as the foundation or supply up to 99% of the product if it meets the requirements. Fork, adapt, integrate, or compose compatible projects rather than reinventing working infrastructure. Prefer the smallest amount of custom code needed to achieve the actual experience-runtime vision, not the largest amount of original code. Evaluate upstream license compatibility, attribution obligations, provenance, maintenance, extensibility, security boundaries, integration costs, and real behavior. Pin upstream commits/dependencies and document why the chosen base is preferable to alternatives. Test a thin end-to-end proof with real model calls and persistent executable experiences before committing to the architecture. Do not force a fixed canvas or preset artifact catalog merely because an upstream project uses one; replace or remove those constraints as needed. Reuse is not a requirement to copy any particular upstream, and percentages are not a quality metric. No unauthorized proprietary code, unapproved paid services, or changes to StudyAI. Preserve the infrastructure-readiness gate.
