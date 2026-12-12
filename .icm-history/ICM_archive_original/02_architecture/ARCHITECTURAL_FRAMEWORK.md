# Architectural Framework: System Model and Key Abstractions

**How InfiniteBoard's pieces fit together and interact.**

## System Layers

```
┌─────────────────────────────────────────────────────────────────┐
│                     User Interaction Layer                       │
│  (Browser UI: prompt input, experience viewer, history browser)  │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│                    Host/Orchestration Layer                      │
│  (Express server, context engine, generation pipeline manager)   │
├─────────────────────────────────────────────────────────────────┤
│ • Request handling (vague intent + context)                      │
│ • Context discovery and retrieval (MCP, documents, prior work)   │
│ • Context packet assembly (prompt + sources + capabilities)      │
│ • Generation planning and execution                              │
│ • Build and verification orchestration                           │
│ • Persistence and state management                               │
└──────────────────────────┬──────────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────────┐
│              Execution & Persistence Layer                       │
│  (Build system, verification, storage, capability interfaces)    │
├─────────────────────────────────────────────────────────────────┤
│ • Generation: Stream tokens, assemble source from output         │
│ • Build: esbuild for multi-file projects, source normalization   │
│ • Verification: Playwright sandbox load and test                 │
│ • Storage: SQLite for experiences, state, revisions, metadata    │
│ • Capability API: Mediated access to workspace/state/files       │
└──────────────────────────┬──────────────────────────────────────┘
                           │
        ┌──────────────────┴──────────────────┐
        │                                     │
┌───────▼────────────┐          ┌────────────▼──────────┐
│ Generated Experience│          │   External Services   │
│    (Sandboxed)     │          │  (MCP, APIs, Docs)    │
├────────────────────┤          ├───────────────────────┤
│ • Opaque iframe    │          │ • Screenpipe          │
│ • Restricted CSP   │          │ • LEARN               │
│ • No network       │          │ • NotebookLM          │
│ • Mediated state   │          │ • Code search         │
│ • User interactions│          │ • Capability registry │
└────────────────────┘          └───────────────────────┘
```

## Core Abstractions

### Experience
An experience is a versioned unit of generated work containing:
- **Manifest**: ID, ownership, title, creation/modification dates, permissions
- **Revision history**: Immutable snapshots with parent tracking and branching support
- **Source**: Generated code (HTML/CSS/JS, React, multi-file projects)
- **State schema**: User data structure and version migrations
- **State snapshots**: Persistent KV/blob data per session
- **Metadata**: Sources used, context retrieved, verification results

An experience does not enforce:
- Purpose or category (is it a tool? A document? A game? The experience doesn't claim.)
- Relationship to user (passive retrieval? Active exploration? Both are valid.)
- Format or layout (the experience owns these decisions)
- Completion state (there is no "done," only current state and possible next states)

### Revision
An immutable snapshot containing:
- **Source tree**: Complete code and assets at this point in time
- **Content hash**: For integrity and caching
- **Build output**: Compiled source, final artifacts
- **Test evidence**: Verification results (load success, console errors, interaction tests)
- **Metadata**: Parent revision(s) for branching, timestamp, context used
- **Migrations**: Schema changes from parent revision

### Context Packet
Information provided to the generation model:
- **User prompt**: Verbatim original request
- **Extracted constraints**: What the user explicitly requires
- **Relevant context**: Retrieved from documents, prior experiences, external services
- **Available capabilities**: MCP servers, tools, integrations with current availability status
- **Alternative approaches**: Distinct ways to solve the stated problem
- **Evidence and citations**: Sources with provenance
- **Open questions**: Ambiguities or areas needing user input

### State
Per-experience persistent data:
- **User data**: Any state the experience generates and wants to preserve (up to 64KB)
- **Session state**: Temporary working data, cleared on session end (not persisted)
- **Checkpoints**: User-requested savepoints or automatic versioning points
- **Migrations**: Schema version history and upgrade paths

---

## Interaction Flow

### Generation Loop
```
User provides intent
         ↓
Context engine:
  • Normalize request
  • Extract intent spans and constraints
  • Retrieve relevant context
  • Probe available capabilities
         ↓
Assemble context packet (8-10K tokens typical)
         ↓
Call main model (gpt-6-luna via OmniRoute)
  • Stream model tokens in real time
  • Collect generated source code
         ↓
Parser extracts:
  • HTML/CSS/JS or React/TypeScript source
  • Project manifest (if multi-file)
  • Optional backend schema
         ↓
Build:
  • Normalize source tree
  • Run esbuild for TS/JSX
  • Generate final assets
         ↓
Verification (Playwright):
  • Load in sandboxed iframe
  • Check for console errors
  • Optional: exercise interactions
         ↓
Publish:
  ✓ Success → Create immutable revision, update current pointer
  ✗ Failure → Rollback to last good version, offer options
```

### Experience Lifecycle
```
Create
  • User provides intent
  • System generates experience
  • First revision published
         ↓
Interact
  • User opens experience
  • Experience restores state from prior session
  • User interacts with generated code
  • State changes are preserved
         ↓
Request Change
  • User asks for modification
  • System generates new revision with changes
  • Old version available through history
         ↓
Continuation
  • Generated experience requests model turn
  • New generation adds to same experience
  • State preserved across generations
         ↓
Branching
  • User creates fork from any prior revision
  • New branch is independent experience
  • Original remains unchanged
```

---

## Runtime Boundaries

### Host (Trusted)
The host process (Node.js):
- **Provides**: Capability API, state storage, file access, external service integration
- **Can access**: User credentials, system resources, all experiences
- **Cannot access**: Generated code execution context (runs in separate iframe)
- **Responsibility**: Verify permissions, rate limit, enforce security boundaries

### Generated Experience (Untrusted)
Running in opaque-origin iframe:
- **Can do**: All JavaScript capabilities within sandbox (DOM, timers, state mutations)
- **Cannot do**: Access parent frame, sibling experiences, ungranted capabilities, network
- **Can request**: State read/write through mediated API, capability access, continuation
- **Responsibility**: None re: security (host enforces boundaries)

### External Services (Conditional Trust)
Connected via MCP or direct API:
- **Authorized by**: User permissions and deployment configuration
- **Accessed through**: Mediated host interface (not direct from experience)
- **Scoped by**: Capability limits and query restrictions
- **Responsibility**: Respect authentication, enforce rate limits, verify responses

---

## Data Model

### Stored in SQLite
```
experiences
  id (UUID)
  workspace_id (FK)
  title TEXT
  created_at TIMESTAMP
  modified_at TIMESTAMP
  current_revision_id (FK)
  state_schema_version INT

revisions
  id (UUID)
  experience_id (FK)
  parent_id (FK, nullable for branching)
  content_hash TEXT
  source_tree BLOB (compressed JSON)
  build_output BLOB
  verification_results JSON
  created_at TIMESTAMP

state_snapshots
  id (UUID)
  experience_id (FK)
  session_id TEXT
  data BLOB (up to 64KB)
  created_at TIMESTAMP

context_packets
  id (UUID)
  experience_id (FK)
  revision_id (FK)
  original_prompt TEXT
  extracted_spans JSON
  retrieved_sources JSON (with provenance)
  capabilities JSON
  created_at TIMESTAMP

workspaces
  id (UUID)
  owner_id TEXT
  name TEXT
  created_at TIMESTAMP

mcp_sources
  id (UUID)
  workspace_id (FK)
  name TEXT
  status (available|unavailable)
  last_query_at TIMESTAMP
```

---

## Key Design Decisions

### Why Context is Pre-Assembled
Sending context to the model pre-structured (not requiring the model to request it) means:
- **Lower latency**: No back-and-forth for context discovery
- **Better quality**: Model sees full context window upfront, can reason about relationships
- **Lower cost**: One model call instead of multiple roundtrips
- **Easier verification**: We control what the model sees

### Why Verification Happens Before Publish
Broken experiences (silent failures, crashes) degrade trust more than any benefit of skipping verification:
- **Quality floor**: Users expect generated code to at least *run*
- **Evidence**: We have verifiable proof something works before claiming success
- **Recovery**: Clear failures enable offering alternatives or rollback

### Why Isolation is Strict
Sandboxing is not just security—it's a product feature:
- **Safety**: Users don't have to worry about experiences interfering
- **Predictability**: Each experience owns its environment completely
- **Composability**: Multiple experiences can coexist without side effects
- **Transparency**: Clear boundaries about what can and cannot access what

### Why State is Small and Scoped
64KB per-experience state limit and no cross-experience shared state mean:
- **Simplicity**: State is predictable and serializable
- **Isolation**: Changes in one experience don't cascade
- **Restoration**: State is easily serializable and versionable
- **Composition**: For coordination, experiences use explicit mediated interfaces

---

## Evolution Points

As the system evolves, these decisions might change:

| Decision | Might Change If | Alternative |
|----------|-----------------|-------------|
| Pre-assembled context | Requires real-time retrieval for large contexts | Streaming context discovery |
| Verification before publish | Users want speed over guarantees | Optional "fast mode" with rollback |
| Strict iframe isolation | Need collaborative multi-user editing | Relaxed isolation + conflict detection |
| 64KB state limit | Experiences consistently need more state | Larger limits + compression, or external state storage |
| Single workspace hierarchy | Users find hierarchy restrictive | Flat list with queryable tags |

---

## Relationship to Principles

This architecture operationalizes the design principles:

| Principle | Architectural Support |
|-----------|----------------------|
| Optionality | Experiences don't force category or relationship; state management is flexible |
| Transparency | Context packets stored with provenance; verification results visible |
| Separation of concerns | Host/experience boundary is strict; MCP isolation is clear |
| Emergence | Revisions support branching; experiences can coordinate post-hoc |
| Complexity absorption | Context discovery automatic; build and verification invisible |

---

**Last updated**: 2026-12-12  
**Next review**: When implementation approaches multi-region composition or external service integration
