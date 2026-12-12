# Constraints and Why They Exist

**Every constraint should be justified. This document explains what constraints are necessary vs. convenient, and when they might change.**

## Constraint Categories

### Category A: Necessary Engineering Constraints
**These constraints exist because removing them would cause genuine system failures. They should not be removed without a fundamentally different architecture.**

---

#### A1. Experience Runtime Isolation

**Constraint**: Generated experiences run in an opaque-origin iframe with `sandbox allow-scripts` only. No access to parent DOM, host secrets, other experiences' data, or ungranted network resources.

**Why it's necessary**:
- Generated code is untrusted; arbitrary execution in the host context would compromise user data and system integrity
- One experience accessing another's state would violate user expectations and create security vulnerabilities
- Network access from generated code could leak user data to external parties

**What would break without it**:
- Generated code could read host credentials and transmit them externally
- Malicious experiences could modify the host or other experiences
- User data isolation would be violated

**When it might change**:
- For trusted single-user development scenarios, a constrained container with limited host access might be appropriate
- For collaborative multi-user scenarios, stronger isolation (separate origins per user, containerization) would be needed

---

#### A2. Verification Before Publish

**Constraint**: Generated experiences must pass verification (load without errors, no console exceptions, optional interaction tests) before being published as a revision.

**Why it's necessary**:
- Broken experiences that crash on load degrade user trust and waste user time
- Silent failures in generated code are hard to debug without visibility
- Verification provides evidence that the system actually generated something functional

**What would break without it**:
- Users would encounter experiences that don't work with no explanation
- Debugging would require manual inspection of generated code
- The system would have no quality floor

**When it might change**:
- For rapid prototyping scenarios, users might accept higher risk of broken code
- For power users, an option to bypass verification might be appropriate with explicit acknowledgment of risk
- Verification strictness might vary by experience type (text-heavy vs. complex interaction)

---

#### A3. State Consistency and Concurrency Control

**Constraint**: Concurrent operations on the same experience must be serialized. State updates are atomic. No two revisions can be published simultaneously for the same experience.

**Why it's necessary**:
- Concurrent writes could corrupt user data
- Race conditions in state management would create unpredictable behavior
- Version history would become incoherent if multiple revisions claimed the same parent

**What would break without it**:
- User state could be lost or corrupted
- Experience versions would conflict
- Branching and forking would produce undefined results

**When it might change**:
- For collaborative editing scenarios, operational transformation or CRDTs might enable concurrent edits
- For single-user local scenarios, simpler locking might suffice

---

#### A4. Resource Budgets

**Constraint**: Token budgets for generation, file size limits for experiences, execution time limits for verification and runtime, rate limits for capability API calls.

**Why it's necessary**:
- Unbounded generation could exhaust API budgets or cause runaway costs
- Large files could fill local storage or crash the runtime
- Long-running verification could block the system
- Unlimited API calls from generated code could overwhelm external services

**What would break without it**:
- Users could accidentally or intentionally trigger resource exhaustion
- A single runaway experience could destabilize the entire system
- External integrations could be abused

**When it might change**:
- Budgets should scale with available resources (local vs. cloud, paid vs. free tier)
- Power users might opt into higher limits with understanding of cost implications
- Different experience types might have different appropriate budgets

---

#### A5. Permission Boundaries

**Constraint**: Context retrieval and external capability access only within user-authorized scopes. No access to Screenpipe without explicit opt-in. No access to LEARN, NotebookLM, or other services without authentication and permission.

**Why it's necessary**:
- Unauthorized data access would violate user privacy
- Using services without permission would violate terms of service and user expectations
- Screen capture and activity monitoring require explicit consent

**What would break without it**:
- User private data could be accessed without consent
- External services could be used without authorization
- Users would lose trust in the system

**When it might change**:
- Different deployment scenarios might have different consent models
- Enterprise deployments might pre-authorize certain services
- Users might grant different permission scopes for different tasks

---

### Category B: Convenient Structures (Questionable Constraints)
**These constraints exist because they make the implementation simpler, but they may not be necessary for user goals. They should be reconsidered when evidence shows they impose unnecessary burden.**

---

#### B1. Workspace Hierarchy

**Current constraint**: Experiences must belong to a workspace. Workspaces are organizational containers that group related experiences.

**Why it exists**:
- Simplifies data organization and querying
- Matches existing mental models from IDEs and file systems
- Provides a natural scope for shared resources and backends

**Why it might be unnecessary**:
- Users might want to query across all experiences without regard for workspace
- Some experiences don't fit cleanly into a single workspace
- Organizing by workspace imposes structure upfront rather than allowing it to emerge

**Alternative approaches**:
- Flat experience list with tags and queryable metadata
- Multiple membership (an experience belongs to multiple contexts)
- No enforced structure; users create ad-hoc collections

**When to reconsider**:
- If users frequently struggle to decide which workspace an experience belongs in
- If cross-workspace querying becomes a common need
- If workspace organization feels like administrative overhead

**Current status**: Kept for implementation simplicity, but should be reviewed as usage patterns emerge.

---

#### B2. Explicit Revision Saves

**Current constraint**: Revisions are saved explicitly when a generation completes successfully. The revision becomes the "current version" that users see when they reopen an experience.

**Why it exists**:
- Simple implementation model (one revision per generation)
- Matches Git-style thinking about versioning
- Prevents accumulation of unbounded intermediate states

**Why it might be unnecessary**:
- Users might want to explore without committing to saved states
- Intermediate exploration might be valuable to preserve
- The distinction between "saved" and "current" might not match user mental models

**Alternative approaches**:
- Automatic continuous state preservation (every change is versioned)
- Explicit checkpoint creation vs. automatic state capture
- Session-scoped exploration that doesn't persist until user requests it

**When to reconsider**:
- If users are reluctant to experiment for fear of "messing up" their saved version
- If users want to see what they tried before settling on a result
- If "undo" becomes a common request

**Current status**: Kept for simplicity, but should be reviewed. State is preserved across sessions, but branching and exploration could be cheaper.

---

#### B3. Pre-Designed Multi-Experience Contracts

**Current constraint**: Experiences that coordinate must have pre-designed contracts that define data flow, shared schema, and resource access.

**Why it exists**:
- Simplifies coordination logic
- Provides verifiable correctness
- Prevents accidental or malicious interference

**Why it might be unnecessary**:
- Users might want to connect experiences after creation without pre-planning
- Contracts might be discoverable from context rather than designed upfront
- Simple queries ("use data from Experience A") shouldn't require formal contracts

**Alternative approaches**:
- Ad-hoc composition through natural language queries
- Automatic contract inference from existing data schemas
- Post-hoc connection with user confirmation

**When to reconsider**:
- If users frequently want to connect experiences that weren't designed to work together
- If the contract design process becomes a blocker for simple compositions
- If composition feels like "programming" rather than "asking"

**Current status**: Contract system exists and is tested, but post-hoc composition is not yet implemented. This is a high-priority reconsideration.

---

#### B4. Hidden Context Retrieval

**Current constraint**: Context retrieval (MCP sources, document library, prior experiences) happens automatically. Users see the generated experience, not the retrieval process or sources.

**Why it exists**:
- Reduces cognitive load on users
- Matches "ask a question, get an answer" mental model
- Prevents information overload

**Why it might be unnecessary**:
- Users might want to know what sources shaped their experience
- Transparency enables trust and verification
- Users might want to exclude certain sources or adjust retrieval scope

**Alternative approaches**:
- Visible source list with every generated experience
- Interactive retrieval confirmation ("Include these sources? Y/N")
- Post-generation inspection of what was retrieved

**When to reconsider**:
- If users express surprise at content that came from a specific source
- If users want to adjust retrieval parameters
- If transparency would increase trust without adding burden

**Current status**: Context packet includes sources, but they are not prominently surfaced to users. This should be reviewed for transparency improvements.

---

#### B5. Fixed Canvas / Layout Assumptions

**Current constraint**: Generated experiences render as full-screen or contained regions. The host provides an iframe container. Layout decisions are embedded in generated code.

**Why it exists**:
- Simplifies rendering model
- Matches web application patterns
- Provides a stable execution environment

**Why it might be unnecessary**:
- Experiences might want multiple regions or dynamic layout
- Composition might require reconfiguring the rendering surface
- The host shouldn't impose layout constraints on generated content

**Alternative approaches**:
- Generated code controls its own composition and regions
- Dynamic creation of multiple iframes or regions
- No fixed container; experiences render however they need to

**When to reconsider**:
- If experiences frequently need multi-region layouts that the current model doesn't support well
- If composition requires reconfiguring the rendering surface
- If the iframe container becomes a limiting factor for certain experience types

**Current status**: The current model supports single-region experiences well. Multi-region composition is partially implemented but not extensively tested.

---

## Constraint Review Protocol

When proposing a new constraint:
1. **Justify necessity**: What breaks without it?
2. **Check against principles**: Does it align with optionality, transparency, emergence, and complexity absorption?
3. **Consider alternatives**: Is there a way to achieve the same goal without imposing the constraint?
4. **Document rationale**: Add it to this file with explanation and reconsideration triggers.

When challenging an existing constraint:
1. **Identify evidence**: What user behavior or system observation suggests the constraint is problematic?
2. **Propose alternative**: How could the system work without it?
3. **Assess risk**: What might break if the constraint is removed or relaxed?
4. **Update this file**: Document the decision and any changes.

---

## Relationship to Principles

These constraints flow from the design principles:

| Principle | Constraint Application |
|-----------|----------------------|
| Maximize Optionality | B-constraints should be minimized; A-constraints should not impose relationships |
| Make Internals Transparent | Hidden retrieval (B4) should be reconsidered for transparency |
| Distinguish Necessary vs. Convenient | A-constraints are necessary; B-constraints are convenient and questionable |
| Build for Emergence | Pre-designed contracts (B3) might prevent emergence |
| Absorb Complexity | Workspace hierarchy (B1) might shift complexity to users |

---

**Last updated**: 2026-12-12  
**Review frequency**: When new constraints are proposed or when usage evidence suggests reconsideration
