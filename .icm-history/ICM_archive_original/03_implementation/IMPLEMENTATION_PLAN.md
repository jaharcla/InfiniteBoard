# Implementation Plan: Verified Capabilities and Next Steps

**Current implementation status, verified behavior, known limits, and prioritized next phases.**

## Current Phase: Core Runtime Verified

The system generates, verifies, and persists arbitrary HTML/CSS/JS experiences with revision history and state management.

## Verified Capabilities (2026-12-11)

### Generation Pipeline
| Capability | Status | Evidence |
|------------|--------|----------|
| Arbitrary HTML/CSS/JS generation | ✓ Verified | Live generation completed in ~64s with gpt-6-luna via OmniRoute |
| Progressive build events | ✓ Verified | First stream event in 68ms; interaction possible mid-generation |
| Multi-file project compilation | ✓ Verified | esbuild compiles TS/JSX; source tree normalized |
| Verification via Playwright | ✓ Verified | Sandbox loads generated code; checks for console errors |
| Rollback on failure | ✓ Verified | Failed candidates do not publish; last good version preserved |

### Persistence & State
| Capability | Status | Evidence |
|------------|--------|----------|
| Revision history | ✓ Verified | Immutable snapshots with content hash |
| State preservation | ✓ Verified | Per-experience JSON state up to 64KB restored on reopen |
| Concurrent update prevention | ✓ Verified | Revision conflicts properly rejected |
| Branch and restore | ✓ Verified | Users can fork from any revision |

### Runtime & Security
| Capability | Status | Evidence |
|------------|--------|----------|
| Opaque-origin iframe isolation | ✓ Verified | Generated code cannot access parent DOM |
| Restrictive CSP | ✓ Verified | `sandbox allow-scripts` only; no network, forms, navigation |
| Mediated capability API | ✓ Verified | `window.infiniteBoardWorkspace` interface for state/files |
| Rate limiting | ✓ Verified | 120 calls/min per session; TTL enforcement |

### Context & Capabilities
| Capability | Status | Evidence |
|------------|--------|----------|
| Lexical intent span extraction | ✓ Verified | Deterministic decomposition of user prompts |
| Document library search | ✓ Verified | Uploaded PDF/DOCX/text files searched during generation |
| MCP capability discovery | ✓ Verified | `lib/context-capabilities.mjs` discovers available servers |
| Context packet assembly | ✓ Verified | Prompt + constraints + retrieved context + capabilities |

### Multi-App Coordination (Experimental)
| Capability | Status | Evidence |
|------------|--------|----------|
| Contract schema definition | ✓ Verified | Integration contracts validated in tests |
| Focused patch generation | ✓ Verified | Planner sends scoped patches to each app |
| Independent browser verification | ✓ Verified | Each app verified in isolated Playwright session |
| End-to-end multi-app generation | ⚠ Not yet tested | Infrastructure exists; no live provider output recorded |

---

## Known Limitations

### Context Retrieval
- **Screenpipe**: Code exists for retrieval; authentication and performance with real data not benchmarked
- **Waterloo LEARN**: MCP connector exists; live authentication not verified for this deployment
- **NotebookLM**: Adapter exists; not tested with real notebook data
- **Semantic search**: Embedding-based retrieval not implemented; current search is lexical

### Composition & Coordination
- **Multi-region composition**: Single-region experiences work well; multi-region not extensively tested
- **Post-hoc connection**: Experiences cannot be connected after creation without pre-designed contracts
- **Cross-experience querying**: No global search across all experiences by content/context

### Generation Quality
- **Single verified generation**: Only one live generation run exists; no quality benchmarking across multiple attempts
- **Model comparison**: No comparison against ChatGPT, Claude, or Gemini for InfiniteBoard tasks
- **Success rate**: Unknown failure rate across different request types

### User Experience
- **Versioning ceremony**: Users cannot distinguish "save this version" from automatic state preservation
- **Source transparency**: Retrieved sources not prominently surfaced to users
- **Workspace organization**: Hierarchy required; cannot organize ad-hoc or flat

---

## Next Implementation Phases

### Phase 1: Strengthen Verified Capabilities (Priority: High)

**Goal**: Establish reliable baseline for generation quality and context retrieval.

**Steps**:
1. Run multiple generation tests with varied request types (study aids, games, tools, visualizations)
2. Measure success rate, quality, and user satisfaction
3. Verify Screenpipe/LEARN/NotebookLM connectors with real authentication
4. Benchmark context retrieval performance and relevance
5. Document failure modes and edge cases

**Acceptance criteria**:
- 10+ successful generations across different request types
- Verified context retrieval from at least 2 external sources
- Documented success rate and common failure modes

### Phase 2: Reduce Friction, Increase Transparency (Priority: High)

**Goal**: Align implementation with design principles (optionality, transparency, complexity absorption).

**Steps**:
1. Surface retrieved sources prominently in generated experiences
2. Implement cheap, automatic state preservation without "save" ceremony
3. Add global search across all experiences by content, context, and date
4. Enable post-hoc connection: "Experience A, use data from Experience B"
5. Provide strong defaults for workspace organization without requiring upfront decision

**Acceptance criteria**:
- Users can see what sources shaped their experience
- Users can find any experience by querying content, not just by name
- Users can connect experiences after creation without pre-designed contracts

### Phase 3: Enable Emergence (Priority: Medium)

**Goal**: Support multi-region composition and continuous adaptation.

**Steps**:
1. Test and verify multi-region composition with real model output
2. Implement experience-initiated continuation (generated code requests another model turn)
3. Support dynamic composition changes without regeneration
4. Enable concurrent exploration of multiple alternatives
5. Implement recommendation and serendipity features

**Acceptance criteria**:
- At least 3 multi-region experiences generated and verified
- Experience can request continuation through mediated capability
- Users can compare alternatives without losing prior work

### Phase 4: Extend Capabilities (Priority: Medium)

**Goal**: Broaden the range of what can be generated and how it integrates.

**Steps**:
1. Add image generation integration (OpenDesign media pipeline)
2. Support additional export formats (PDF, video, downloadable packages)
3. Implement optional backend runtime with constrained containers
4. Add accessibility features and responsive layout support
5. Support additional MCP servers as they become available

**Acceptance criteria**:
- Generated experiences can include AI-generated images
- Users can export experiences in multiple formats
- Backend runtime available for trusted single-user scenarios

### Phase 5: Production Readiness (Priority: Lower until Phases 1-2 complete)

**Goal**: Prepare for broader deployment.

**Steps**:
1. Implement multi-user isolation (if needed for deployment model)
2. Add comprehensive error handling and recovery
3. Optimize performance for concurrent users
4. Implement usage analytics and quality monitoring
5. Create user documentation and onboarding

**Acceptance criteria**:
- System handles multiple concurrent users safely
- Error messages are actionable and recovery paths exist
- Performance metrics documented

---

## Dependencies

### External
- **OmniRoute availability**: gpt-6-luna endpoint must remain accessible
- **MCP servers**: Screenpipe, LEARN, NotebookLM connectors require stable interfaces
- **Node.js**: Version 24+ required for node:sqlite

### Internal
- **Context engine**: Must reliably discover and retrieve relevant context
- **Verification pipeline**: Must catch errors without false positives that block valid experiences
- **State management**: Must remain consistent across concurrent operations

---

## Blocked Items

| Item | Blocker | Resolution Path |
|------|---------|-----------------|
| Multi-tenant isolation | No requirement yet; design needed | Clarify deployment model before implementing |
| Semantic search | No embedding model integrated | Evaluate cost/benefit; add if retrieval quality is insufficient |
| Collaborative editing | Not yet prioritized | Wait for user demand before designing |

---

## Implementation Notes

### What to Avoid
- Do not add new constraints without justification (see [`../01_principles/CONSTRAINTS_AND_WHY.md`](../01_principles/CONSTRAINTS_AND_WHY.md))
- Do not introduce ceremony that shifts complexity to users
- Do not hardcode new output formats or artifact types
- Do not assume all users want the same relationship with their experiences

### What to Prioritize
- Evidence over assumptions: Verify behavior with real tests, not mock providers
- Transparency over invisibility: Show sources, alternatives, and reasoning
- Optionality over guidance: Provide strong defaults but don't constrain choices
- Emergence over pre-planning: Support unexpected uses and compositions

### How to Verify
- Use live model calls for generation tests
- Use actual MCP connectors for context retrieval tests
- Use real Playwright sessions for verification
- Document test evidence in [`../06_reference/CAPABILITY_INVENTORY.md`](../06_reference/CAPABILITY_INVENTORY.md)

---

**Last updated**: 2026-12-12  
**Next milestone**: Phase 1 completion with verified multi-type generations and context retrieval
