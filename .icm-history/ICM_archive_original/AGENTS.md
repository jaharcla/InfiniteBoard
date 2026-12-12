# InfiniteBoard Interpretable Context Model

**Entry point for all agents working on InfiniteBoard.**

This ICM preserves independent judgment, historical reasoning, and product principles while organizing knowledge for multi-agent engineering work. The structure reflects InfiniteBoard's core insight: **the system should not impose a predetermined relationship between human intention and computational capability**.

## Where am I?

You are navigating InfiniteBoard's knowledge base—a durable record of product principles, architectural decisions, implementation facts, and reasoning that informs engineering choices.

## Navigate by role

- **Product & Architecture**: Read `01_principles/PRODUCT_THESIS.md` first. Product direction, design contracts, non-negotiable constraints, and the reasoning behind them.
- **Engineering Decision**: `02_architecture/ARCHITECTURAL_FRAMEWORK.md` explains the system model and key abstractions.
- **Implementation Planning**: `03_implementation/IMPLEMENTATION_PLAN.md` documents verified capabilities, known limits, next steps and dependencies.
- **Reasoning & Evidence**: `04_decision_history/` contains the complete conversation and independent analysis that shaped these principles. Read when understanding *why* a decision was made matters.
- **Current Project Status**: `05_current_work/STATUS.md` records what is running, what is being built, what is blocked.
- **Capability Inventory**: `06_reference/CAPABILITY_INVENTORY.md` is the authoritative record of verified tools, connectors, limitations, and working behavior.

## How to use this ICM

1. **Start with your task**: What are you trying to decide or build?
2. **Find the relevant layer**: Use the navigation above to locate the right document.
3. **Check constraints and history**: Read the reasoning section. Product principles may appear restrictive; they are decisions, not arbitrary rules.
4. **Identify what is verified vs. speculative**: Implementation docs distinguish real behavior from future work.
5. **Challenge when evidence warrants it**: This ICM is *designed to be questioned*. When you find compelling evidence that a principle should change, document your reasoning in `04_decision_history/NEXT_CHALLENGES.md` before acting.

## Key principle: Independent reasoning

This ICM does not freeze InfiniteBoard's understanding into permanent doctrine. It preserves the reasoning that led to current decisions so future agents can:
- Understand *why* a constraint exists
- Identify when circumstances have changed
- Distinguish necessary constraints from convenient structures
- Challenge decisions with evidence, not authority

**Agents should always prefer evidence-based reasoning over deference to documented decisions.**

## Important structural notes

- **Layer 3 vs Layer 4**: Factory (stable across runs) lives in `_shared/`; product (per-session work) goes in `output/`.
- **Markdown links are your interface**: Follow links to detailed documentation rather than copying content.
- **Status files are updated during work**: Check `05_current_work/STATUS.md` before planning.
- **Walk test**: Any agent should be able to open this directory, read `AGENTS.md`, and find what they need within two more reads.

---

## Directory structure

```
ICM/
├── AGENTS.md                           (this file — entry point)
├── 01_principles/
│   ├── PRODUCT_THESIS.md              (product direction, design contracts, core reasoning)
│   ├── DESIGN_PRINCIPLES.md           (principles guiding every engineering decision)
│   └── CONSTRAINTS_AND_WHY.md         (necessary vs convenient constraints explained)
├── 02_architecture/
│   ├── ARCHITECTURAL_FRAMEWORK.md     (system model, key abstractions, interaction flow)
│   ├── EXPERIENCE_MODEL.md            (what an experience is, versioning, state, composition)
│   ├── RUNTIME_BOUNDARIES.md          (host/agent/experience separation, isolation, capabilities)
│   └── CONTEXT_ENGINE.md              (associative context retrieval, graph model, retrieval pipeline)
├── 03_implementation/
│   ├── IMPLEMENTATION_PLAN.md         (current phase, verified capabilities, next steps)
│   ├── DEPENDENCY_RESOLUTION.md       (reuse strategy, library choices, upstream decisions)
│   └── KNOWN_LIMITATIONS.md           (what does not work yet, blockers, mitigations)
├── 04_decision_history/
│   ├── CONVERSATION_AND_ANALYSIS.md   (complete prior reasoning, independent assessment)
│   ├── ARCHITECTURAL_DECISIONS.md     (why certain patterns were chosen, alternatives considered)
│   ├── CONSTRAINTS_JUSTIFIED.md       (product constraints explained in context of reasoning)
│   └── NEXT_CHALLENGES.md             (edge cases agents should test, evidence needed to reconsider decisions)
├── 05_current_work/
│   ├── STATUS.md                      (what is running, in progress, blocked, unstarted)
│   ├── ACTIVE_PROJECTS.md             (current engineering work, owners, deadlines if any)
│   └── BLOCKERS.md                    (documented issues, dependencies, waiting on)
├── 06_reference/
│   ├── CAPABILITY_INVENTORY.md        (verified tools, connectors, working behavior, known limits)
│   ├── MCP_REGISTRY.md                (available MCP servers, authentication, usage)
│   ├── PROVIDER_STATUS.md             (OmniRoute, Codex, Hermes, model availability)
│   └── GLOSSARY.md                    (terminology used throughout the ICM)
├── _shared/
│   ├── templates/
│   │   ├── decision-template.md       (template for documenting new decisions)
│   │   └── implementation-template.md (template for implementation planning)
│   └── schemas/
│       ├── experience-schema.json     (versioned experience data structure)
│       └── context-packet-schema.json (context engine output structure)
└── _tools/
    ├── links.py                       (validate that all links in ICM resolve)
    ├── walk-test.py                   (verify any agent can navigate from AGENTS.md)
    └── status-report.py               (extract current state for dashboards/summaries)
```

## Update protocol

- **Principles change rarely**: When product thesis or core constraints change, update `01_principles/` and add reasoning to `04_decision_history/`.
- **Implementation evolves continuously**: `03_implementation/` and `05_current_work/` are living documents updated during work.
- **Evidence supersedes documentation**: When you discover that documented behavior doesn't match reality, update the relevant file and note the change in `05_current_work/STATUS.md`.
- **Never delete reasoning**: Archive outdated decisions in `04_decision_history/ARCHIVED_DECISIONS.md` rather than removing them.

---

**Last updated**: 2026-12-12  
**Maintained by**: InfiniteBoard development team and assigned agents  
**Next review**: After next major implementation phase or when blocked decisions need revisiting
