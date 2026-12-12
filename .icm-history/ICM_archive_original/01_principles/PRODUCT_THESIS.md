# Product Thesis: What InfiniteBoard Becomes

**This is the north-star specification. It supersedes implementation details and existing constraints that contradict it.**

## The Core Insight

InfiniteBoard is not a software-generation tool. It is a **persistent, general-purpose externalization medium** where the relationship between human intention and computational capability remains open—determined by context, not predetermined by the system.

The fundamental abstraction is not:
- A "project" (software-engineering metaphor imposing iterative refinement)
- A "conversation" (dialogue metaphor imposing responsiveness and engagement)
- An "artifact" (taxonomy metaphor imposing classification)

The fundamental abstraction is: **externalized thought-state**—any manifestation of an idea that becomes interactive, queryable, shareable, and revisitable without requiring a predetermined relationship between the user and that manifestation.

## Product Contract

### What the system does

1. **Receives vague intent** in natural language, potentially with context (uploaded documents, URLs, prior experiences, authorized external data).

2. **Autonomously decides what manifestation serves that intent**, including:
   - What format (text, interaction, visualization, game, course, tool, composition of multiple things)
   - What information architecture
   - What interactions matter
   - Whether to surface all alternatives or commit to one direction

3. **Generates complete, functioning software** (HTML/CSS/JS, React, multi-file projects, optional backend services).

4. **Makes that software persistent and resumable**:
   - Versioning without forced significance
   - State preserved across sessions
   - Multiple parallel explorations without losing prior work
   - Queryable, searchable, discoverable

5. **Enables continuous adaptation**:
   - User can request changes without declaring new intent upfront
   - System can suggest evolution without being asked
   - Generated experiences can request further model turns through mediated capabilities
   - No distinction between "creation" and "modification"

### What the system does NOT impose

- **Fixed artifact taxonomy**: No "must generate a card," "must be a PDF," "must be a slideshow." The AI chooses.
- **Canvas layout**: No requirement for spatial arrangements, chat transcripts, or predefined regions. The experience owns its own layout.
- **Intentionality precondition**: User doesn't have to declare "I want to create X"—they can say "what does this data show?" and discovery is legitimate.
- **Finishing state**: Experiences don't have completion points. They have current states and possible next states. Versioning is time-travel access, not "revert mistakes."
- **Predetermined relationship**: The same system serves passive retrieval, active exploration, collaborative evolution, delegation, incidental discovery, and persistence without committing to one relationship model.

## Design Contracts

### The Agent's Freedom

The main model (or chain of models):
- Owns all decisions about what to build
- Can request continuation through mediated capabilities
- Can access relevant context through automated discovery
- Can generate arbitrary software within security and resource boundaries
- Cannot be overridden by template system, preset taxonomy, or fixed output format

The only constraints are:
- **Necessary engineering constraints** (sandboxing, verification, resource budgets)
- **User-expressed constraints** (explicit requirements, permissions, preferences)
- **Safety and security boundaries** (no access to ungranted host data, no arbitrary code execution)

### The User's Freedom

The user:
- Never commits to a predetermined relationship with the generated experience
- Can interact, ignore, modify, delete, share, or branch any manifestation
- Retains full control over their data and permissions
- Can see (and question) all scaffolding that generated their experience
- Can request changes without explaining why or predicting outcomes

The system never:
- Forces versioning ceremonies or save points
- Hides context or scaffolding that shaped generation
- Isolates related experiences without user-requested connection
- Requires the user to understand how what was generated works
- Imposes organizational structure beyond what the user finds useful

## Technical Principles

### No Fixed Boundaries Between Categories

Information, software, interaction, and communication are not separate things. They are:
- **Different manifestations of externalized thought-state**
- **Queryable, composable, and remixable after creation**
- **Usable in context without predetermined classification**

A "document" and a "runnable simulation" and a "calculator" are not different product features. They are different ways the same underlying system expresses ideas.

### Context is Automatic, Not Explicit

The system discovers and retrieves:
- Relevant course materials (if authorized and available)
- Recent user activity and decisions (if authorized and scoped)
- Existing implementations, libraries, analogies (through capable search and reasoning)
- Alternative approaches, edge cases, related problems
- Sources and evidence for factual claims

This context retrieval is **invisible to the user** (they don't see the machinery), but **transparent on request** (they can inspect sources and reasoning if they want to).

### Persistence Without Ownership

Experiences persist because they represent thought-states the user may return to, not because they are "projects" the user maintains:
- Storage is automatic, not ceremonial
- Users can ignore experiences indefinitely
- Retrieval is by any dimension (content, context, date, source, similarity)—not just by name
- Branching is cheap and invisible; users can explore alternatives without committing

### Composition Emerges, Not Pre-Planned

Multi-experience coordination happens through:
- **Post-hoc connection**: "Show me how Experience A's data influences Experience B"
- **Shared context**: Experiences can read each other's scope without pre-designed contracts
- **User direction**: The user (or the system observing their behavior) can suggest compositions
- Not through pre-planned, formally verified contracts

### Reliability Enables Complexity, Not the Reverse

Reliability (verification, testing, error handling, isolation) exists so the system can **attempt ambitious things**, not to restrict what it tries:
- Sandboxing enables generating arbitrary interactive software
- Verification catches problems before publish, not after
- Versioning enables branching and exploration
- State management enables experimentation and rollback

A system that only attempts safe, conventional things doesn't need sophisticated error handling. A system that generates novel, compositional, evolving software does.

## What This Means in Practice

### For Users

- "I need to study for CHEM 120" → System builds an adaptive experience tuned to your current understanding and learning preferences, using course materials if available, without asking you to choose a "lesson," "quiz," or "game" format.

- "Show me three approaches to this problem" → Three distinct, working software implementations appear. You try them. You pick one. You ask for a hybrid. The other two remain in history.

- "What patterns are in this data?" → A generated dashboard appears with appropriate visualizations and interactions. You drill down, modify the view, ask questions. The system adapts without requiring you to export, modify, and re-import.

- "I had an idea about X three months ago" → You query your experience archive by content, context, date range, involved tools—not by trying to remember what you called it. If you find it, you can branch from that moment, not start over.

- "Can this be more colorful?" / "Show me the data another way" / "Make it multiplayer" → The system revises without requiring you to understand what changed, declare new intent, or manage versions.

### For the System

- No canvas framework is required. If an experience needs a canvas, the AI decides that and implements it.

- No fixed event taxonomy. If an experience needs to handle clicks, gestures, timers, voice input, or custom events, the AI decides and implements support.

- No artifact renderer. If an experience needs to export to PDF, Figma, video, or a downloadable file, the AI implements that.

- No approval workflow. If an experience needs human review before publishing, that's part of the generated application logic, not the platform.

- No "approval stage." The system runs whatever is generated, within security boundaries and resource budgets. If quality matters to the user, they notice and request changes.

## Why These Principles Matter

The original critique of my interpretation identified a core pattern: **I was seeking predetermined abstractions**. The root problem is that most software imposes a relationship model (project, tool, document, conversation) and then builds features inside that model.

InfiniteBoard's bet is simpler and harder: **Don't impose a relationship. Build a surface that's neutral about what relationships users want, and let those relationships emerge from use.**

This requires:
- **Radical humility** about what the system should assume
- **Sophisticated scaffolding** that feels invisible
- **Tight coupling between intent discovery and execution** (the AI decides what to build based on what it understands, not what the system template allows)
- **Genuine capability**, not appearance (a fake "multiplayer" button does more harm than no button at all)

## Current Implementation Status

This thesis remains aspirational. The current implementation:
- ✓ Generates and runs arbitrary HTML/CSS/JavaScript experiences
- ✓ Preserves state and versioning
- ✓ Supports multiple parallel experiences
- ✓ Isolates experience runtime from host
- ✓ Performs verification and error detection
- ✗ Does not yet auto-discover and retrieve all proposed context types
- ✗ Does not yet support multi-region composition without pre-planning
- ✗ Does not yet distinguish between "saved version" and "current state" for users who don't care about versioning
- ✗ Does not yet enable low-friction post-hoc experience connection
- ✗ Does not yet fully absorb complexity on behalf of users

See [`03_implementation/IMPLEMENTATION_PLAN.md`](../03_implementation/IMPLEMENTATION_PLAN.md) for verified capabilities and next phases.

## Relationship to Repository Documentation

- [`DESIGN_PRINCIPLES.md`](./DESIGN_PRINCIPLES.md): Operational principles derived from this thesis; used to guide engineering decisions.
- [`CONSTRAINTS_AND_WHY.md`](./CONSTRAINTS_AND_WHY.md): Explains why certain constraints exist and when they might change.
- [`../04_decision_history/`](../04_decision_history/): Contains the complete reasoning that led to this thesis.

---

**This thesis should be challenged when:**
- Evidence shows a "predetermined relationship" actually serves users better than neutrality for a specific use case
- A "natural" manifestation emerges that the thesis would exclude
- Complexity of maintaining neutrality outweighs user benefit
- A specific constraint could be removed without compromising safety or reliability

Document challenges in [`../04_decision_history/NEXT_CHALLENGES.md`](../04_decision_history/NEXT_CHALLENGES.md) with supporting evidence.
