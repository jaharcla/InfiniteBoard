# Design Principles: Engineering Decisions From the Thesis

**These principles guide every architectural and implementation decision. They operationalize the product thesis.**

## Five Core Principles

### 1. Maximize Optionality; Minimize Predetermined Relationship

**The principle**: The system should not require the user to commit upfront to a specific relationship with generated content.

**What this means**:
- Do not require users to declare intent type ("Is this a tool? A game? A document?")
- Do not force explicit versioning decisions ("Is this a save point or just a draft?")
- Do not require pre-designed workflow stages ("Are you researching → filtering → writing?")
- Do not impose organizational structure ("Which workspace does this belong in?")

**Engineering implications**:
- Automatic state preservation; no "save" ceremony required
- Cheap, abundant versioning; every state is recoverable without ceremony
- Flexible querying and discovery; don't force categorization
- Generic composition; allow connection after creation, not just pre-planned

**When to break this principle**: When a specific relationship is genuinely what the user asked for ("I want to maintain this as a project") or when preserving optionality makes the system incoherent or unsafe.

---

### 2. Make Internals Transparent and Queryable

**The principle**: If the system did work (retrieved context, considered alternatives, chose a format, ran verification), that work should be visible and accessible to the user, not hidden.

**What this means**:
- Show sources and provenance for retrieved context
- Expose decision reasoning where useful
- Make generation logs, verification results, and alternatives available
- Never hide scaffolding that shaped the output

**Engineering implications**:
- Context engine output includes citations and evidence chains
- Generated experiences include source metadata and lineage
- Verification runs produce readable reports, not just pass/fail
- Users can inspect "why did the system choose this format?"

**What transparency is NOT**:
- Not required to show implementation details (how the ML model works)
- Not required to surface every intermediate step (users can opt into detail)
- Not required to make the system more complex (transparency should simplify)

**When to break this principle**: When transparency introduces genuine security risks (exposing personal context to untrusted code) or when it would require unreasonable implementation complexity for minimal user benefit.

---

### 3. Distinguish Necessary Constraints From Convenient Structures

**The principle**: Before adding a constraint, ask: "Without this, what genuinely breaks?" If only the system's bookkeeping breaks—not the user's ability to do what they want—reconsider.

**Necessary constraints** (keep these):
- **Sandboxing**: Generated code must not access host secrets, parent DOM, or other experiences' data without explicit mediation
- **Verification**: Code that crashes on load or throws silent errors should be caught before publish
- **State consistency**: Concurrent operations must not corrupt data
- **Resource budgets**: Token budgets, file sizes, execution time prevent runaway behavior
- **Permission boundaries**: Respect what users authorized, don't exceed scope

**Convenient structures** (question these):
- Hierarchical workspaces (is forcing categorization necessary?)
- Explicit versioning (is requiring users to decide "is this a save?" necessary?)
- Pre-designed multi-experience contracts (is requiring upfront design necessary?)
- Hidden context retrieval (is hiding what sources shaped generation necessary?)
- Fixed canvas layout (is spatial arrangement necessary?)

**Engineering implications**:
- Each new constraint needs justification in the design doc
- When implementing something that "feels like a good idea," ask why it's necessary
- Code reviews should challenge convenient constraints
- Constraints should be documented with their rationale in [`CONSTRAINTS_AND_WHY.md`](./CONSTRAINTS_AND_WHY.md)

**When to break this principle**: Never. If you're adding a constraint, it should either be necessary or be justified in terms of user benefit that outweighs the cost of reduced optionality.

---

### 4. Build for Emergence; Don't Predict and Hardcode

**The principle**: Many valuable uses of the system won't follow a "solve a problem" pattern. Support exploration, accident, side effects, and indirect discovery as first-class use cases.

**What this means**:
- Don't assume experiences are "created intentionally" (they might be discovered)
- Don't assume users want one "correct" answer (they might want to compare)
- Don't assume changes are intentional refinements (they might be experiments)
- Don't assume experiences are related only if explicitly connected (might be useful together by accident)

**Engineering implications**:
- Cross-experience search and discovery must work without pre-planning
- Low-friction branching and exploration
- State preservation across unplanned modifications
- "Incidental byproduct" is a valid first-class use case
- Recommendation and serendipity are features, not bugs

**When to break this principle**: When emergent behavior creates genuine confusion or when the user explicitly constrains themselves ("I want a linear workflow").

---

### 5. Complexity Should Be Absorbed by the System, Not Imposed on Users

**The principle**: Maximizing user agency does NOT mean maximizing the number of decisions the user must make.

**What this means**:
- Do not introduce explicit modes ("Would you like project mode or exploration mode?")
- Do not expose technical choices ("Pick a backend runtime")
- Do not require organizational decisions ("Set up your workspace structure")
- Do not ask for clarification when the system can reasonably infer what's appropriate

**Engineering implications**:
- Sensible defaults for everything
- Capability discovery is automatic, not manual
- State management is invisible (the system maintains versioning, state, and context automatically)
- When choices arise, the system makes them or suggests options without requiring user action

**What this is NOT**:
- Not "the system is always right" (users override defaults)
- Not "hide everything from power users" (transparency and queryability remain)
- Not "automation for its own sake" (complexity should be absorbed only when it serves user goals)

**When to break this principle**: When the complexity cannot be absorbed without unreasonable engineering effort, or when user autonomy genuinely requires explicit choice.

---

## Derived Operational Rules

These flow from the five principles above:

### On Information Organization
- **Multiple entry points, not forced hierarchy**: Users should be able to query by content, context, date, source, or similarity. Hierarchical workspaces are optional convenience, not required structure.
- **Post-hoc connection over pre-planned coordination**: Experiences should be connectable after creation without requiring pre-designed contracts.
- **Storage is automatic; retrieval is flexible**: Version everything; let users query what they want without declaring relationships upfront.

### On Capability Access
- **Discover capabilities automatically**: The system should probe available MCP servers, document libraries, and authorized contexts without requiring users to specify.
- **Scope retrieval appropriately**: Only retrieve what's needed; respect user privacy and authorization scopes.
- **Show provenance; acknowledge uncertainty**: When sources are retrieved, show them. When something is a hypothesis or guess, label it.

### On Verification and Quality
- **Verify before publish; don't hide failures**: Let verification failures be visible; don't silently downgrade to safe alternatives.
- **Provide evidence of working behavior**: When claiming something works, show test evidence. Use real model calls and actual interaction tests, not mocks.
- **Keep logs and intermediate states**: Users and developers should be able to inspect why something failed or succeeded.

### On Composition
- **Separation of concerns in runtime**: Generated code should be isolated; experiences should not accidentally interfere with each other.
- **Shared state through mediated interfaces**: When experiences need to coordinate, use explicit, queryable state contracts—not implicit side effects.
- **Allow experimentation**: Users should be able to branch, try alternatives, and restore without penalty.

### On User Control
- **Explicit override always available**: If the system makes a choice (format, layout, content), the user can request a different one.
- **Reversibility**: Changes should be undoable. Provide restoration points, branching, and version history.
- **Transparency on request**: Users can drill into any decision the system made, see alternatives, and understand reasoning.

---

## How to Apply These Principles

### During Design
1. **Start with user intent, not system capability**: What does the user actually want? Not what does the system template allow.
2. **Identify what must be constrained**: Distinguish necessary constraints (safety, reliability) from convenient ones (organizational structure).
3. **Assume optionality unless you have evidence for a predetermined relationship**: When in doubt, keep options open.
4. **Document exceptional choices**: If you're breaking a principle, explain why in the design doc.

### During Implementation
1. **Ask "is this complexity necessary?"**: For every new feature or structure, justify why it's not shifting burden to users.
2. **Build for transparency**: Make logs, decisions, and alternatives inspectable.
3. **Enable experimentation**: Low-cost branching, versioning, and rollback.
4. **Automate discovery and defaults**: Capability discovery, context retrieval, format selection—the system should handle these.

### During Code Review
1. **Challenge convenient constraints**: "Why do we require the user to decide X upfront?"
2. **Check for unnecessary complexity**: "Could the system infer this instead of asking?"
3. **Verify transparency**: "Could a user understand why this decision was made?"
4. **Test emergent use cases**: "Does this work for someone who didn't plan to use it this way?"

### During Testing
1. **Test with actual intent, not templates**: Don't just test "user follows the happy path." Test vague requests, changing direction, and unplanned uses.
2. **Walk the walk test**: Can a fresh agent orient and act from the files alone?
3. **Measure user burden**: How many decisions did the user have to make? Could the system absorb any of them?
4. **Check for hidden assumptions**: Does the system assume a predetermined relationship?

---

## Relationship to Other Documents

- [`PRODUCT_THESIS.md`](./PRODUCT_THESIS.md): The underlying vision these principles support.
- [`CONSTRAINTS_AND_WHY.md`](./CONSTRAINTS_AND_WHY.md): Detailed justification for specific constraints.
- [`../02_architecture/ARCHITECTURAL_FRAMEWORK.md`](../02_architecture/ARCHITECTURAL_FRAMEWORK.md): How these principles shape the system model.

---

**Last updated**: 2026-12-12  
**Review frequency**: When major architectural decisions are made or when new constraints are proposed
