# Capability Inventory: Verified Tools, Integrations, and Known Limits

**Authoritative record of what works, what's available, what's limited, and what's not yet implemented.**

Last verified: 2026-12-11

## Model Providers

### OmniRoute (Primary)
- **Endpoint**: OmniRoute provider via Hermes agent
- **Model**: gpt-6-luna (default for InfiniteBoard)
- **Status**: ✓ Working
- **Evidence**: One full generation cycle completed successfully (~64s)
- **Cost**: Subject to subscription limits
- **Fallback**: Hermes can route to other models if gpt-6-luna unavailable
- **Limitations**: 
  - Token budget enforced by upstream provider
  - Rate limits apply per-session
  - No model switching mid-generation

### Codex (Alternative)
- **Status**: Available but not tested with InfiniteBoard
- **Model**: Various Codex models
- **Cost**: Subscription-based
- **Notes**: Not currently integrated; would need provider adapter

### Local Models
- **Status**: Not integrated
- **Potential**: llama.cpp integration exists in Hermes ecosystem
- **Notes**: For offline or cost-free scenarios (future work)

---

## Context Retrieval

### Document Library Search
- **What**: Uploaded PDF, DOCX, TXT files
- **Status**: ✓ Implemented and tested
- **How**: Full-text search through uploaded workspace documents
- **Limits**: Search is lexical; no semantic understanding
- **Cost**: Local (no API calls)

### Waterloo LEARN Integration
- **What**: Course materials, assignments, schedules
- **Status**: ✓ MCP connector exists; not live-tested on this deployment
- **How**: LEARN API through Hermes MCPProxy
- **Authentication**: Requires LEARN token (depends on user's UWaterloo session)
- **Limits**: 
  - Requires active LEARN authentication
  - May be slow for large course material requests
  - Subject to LEARN API rate limits
- **Evidence needed**: Live authentication and performance testing

### Screenpipe Integration
- **What**: Recent user activity, screen/app context
- **Status**: ✓ Code exists; not production-tested
- **How**: Screenpipe local socket or HTTP endpoint
- **Privacy**: Opt-in; respects configured exclusions
- **Limits**:
  - Screenpipe must be running and accessible
  - Time window limits (avoid full history dumps)
  - Sensitive app exclusion must work correctly
- **Evidence needed**: End-to-end authentication, performance, privacy verification

### NotebookLM Integration
- **What**: Notebook-grounded sources and artifacts
- **Status**: ⚠ Not verified on this deployment
- **How**: Would access through Hermes if available
- **Authentication**: Requires NotebookLM credentials
- **Status**: Deferred pending deployment decision

### Code Search
- **What**: Public open-source code, libraries, examples
- **Status**: ✓ Available through public APIs (GitHub search, etc.)
- **How**: Via generic web search through Hermes
- **Limits**: Rate-limited by GitHub/search engines
- **Cost**: Free tier has limits

### Web Search
- **What**: General web search results and pages
- **Status**: ✓ Available through Hermes `web_search` and `web_extract`
- **How**: TinyFish provider or generic web endpoints
- **Limits**: Rate-limited; depends on provider quota
- **Cost**: Varies by provider

---

## MCP Servers & External Capabilities

### Available (Registered)
- **Screenpipe**: Screen capture, activity tracking (opt-in)
- **Waterloo LEARN**: Course materials and assignments
- **NotebookLM**: Notebook search and artifact generation
- **GitHub**: Repository search and code retrieval (via MCPProxy)
- **Google Workspace**: Gmail, Drive, Docs (requires auth)
- **File search**: Local workspace files and document library

### Not Yet Integrated
- **Figma**: Make handoff documented but not integrated
- **Slack**: Not connected
- **Notion**: Not connected
- **Custom MCP servers**: Can be added with appropriate setup

### Capability Discovery
- **Status**: ✓ Generic discovery implemented
- **How**: Probe MCP registry at runtime; include available tools in context packet
- **Limits**: Requires MCP server to be running and registered
- **Evidence**: Working discovery of Screenpipe, LEARN, file search confirmed

---

## Generation & Build

### HTML/CSS/JavaScript Generation
- **Status**: ✓ Verified working
- **Evidence**: One complete generation with gpt-6-luna, Playwright verification passing
- **Limits**: 
  - Arbitrary JS works within sandbox constraints
  - Some DOM APIs not available due to CSP

### React/TypeScript Generation
- **Status**: ✓ Supported (esbuild compilation works)
- **Evidence**: Compilation tests pass; not extensively tested with real generation
- **Limits**:
  - React version pinned to what's available in build
  - External package imports depend on CDN availability

### Multi-File Projects
- **Status**: ✓ Source tree normalization works
- **How**: esbuild with entry point resolution
- **Limits**: Circular dependencies or unusual patterns may fail
- **Evidence**: Test suite confirms basic multi-file compilation

### Image Generation
- **Status**: ✗ Not integrated
- **Notes**: Could use OpenDesign media pipeline or external service
- **Dependencies**: Would need API key and integration code

### Audio Generation
- **Status**: ✗ Not integrated
- **Potential**: Text-to-speech or music generation services

### Video/Animation
- **Status**: ✗ Not integrated for direct generation
- **Alternative**: Canvas/WebGL animations in generated HTML work

---

## Verification & Quality

### Playwright Verification
- **Status**: ✓ Working
- **What**: Load generated experience in sandboxed browser, check for errors
- **Evidence**: One successful verification run
- **Limits**:
  - Verification runs must complete within timeout (configurable)
  - Cannot test user interaction without hardcoding test scripts
  - Some timing-sensitive features may fail verification

### Console Error Detection
- **Status**: ✓ Working
- **What**: Catch JavaScript errors during load
- **Evidence**: Errors properly detected and reported
- **Limits**: Only catches errors during load, not runtime errors after interaction

### Interaction Testing
- **Status**: ⚠ Supported but not widely used
- **How**: Can define optional test scripts in experience metadata
- **Limits**: Limited by what can be tested without user interaction

---

## Persistence & State

### SQLite Storage
- **Status**: ✓ Working
- **What**: Experiences, revisions, state snapshots, context packets
- **Limits**:
  - Single-user local database (not multi-user safe)
  - No replication or backup built in
  - Not suitable for production multi-user scenarios

### State Preservation
- **Status**: ✓ Working
- **Limit**: 64KB per experience (soft; can be increased)
- **Format**: JSON-serializable data

### Versioning & Branching
- **Status**: ✓ Verified working
- **What**: Immutable revisions, parent tracking, fork support
- **Evidence**: Revision conflict prevention tested

---

## Runtime Isolation

### Iframe Sandboxing
- **Status**: ✓ Verified
- **What**: `sandbox allow-scripts` only
- **Evidence**: Generated code cannot access parent DOM
- **Limits**: 
  - Some features unavailable (forms, navigation, objects)
  - Cross-origin restrictions apply

### Capability API
- **Status**: ✓ Implemented
- **What**: `window.infiniteBoardWorkspace` mediated interface
- **Rate limits**: 120 calls/min per session
- **TTL**: 8 hours for read-write, 2 min for read-only
- **Evidence**: Rate limiting tested

### CSP Enforcement
- **Status**: ✓ Working
- **What**: Restrictive Content Security Policy
- **Evidence**: External scripts blocked, inline scripts allowed for React

---

## Known Gaps (Not Yet Implemented)

| Capability | Why It Matters | Priority | Blocker |
|------------|----------------|-----------| --------|
| Semantic context retrieval | Better relevance than lexical search | Medium | No embedding model integrated |
| Multi-region composition | Some experiences need multiple areas | Medium | Needs design clarity |
| Post-hoc experience connection | Users want to link experiences after creation | High | Needs implementation |
| Global experience search | Users want to find experiences by content | High | Search index design needed |
| Source transparency UI | Users want to see what shaped generation | High | UI design needed |
| Backend runtime | Server-side logic for some experiences | Low | Not prioritized yet |
| Multi-user isolation | For collaborative scenarios | Low | Deployment model not decided |
| Autonomous continuation | Experiences request next generation turn natively | Medium | Protocol design needed |

---

## Provider Status Summary

| Provider | Status | Evidence | Last Verified |
|----------|--------|----------|---------------|
| gpt-6-luna (OmniRoute) | ✓ Working | One full generation | 2026-12-11 |
| Playwright | ✓ Working | Verification runs | 2026-12-11 |
| SQLite | ✓ Working | Data stored and retrieved | 2026-12-11 |
| Screenpipe | ⚠ Code ready, not tested | None | Never |
| LEARN | ⚠ MCP exists, not authenticated | None | Never |
| NotebookLM | ⚠ Connector exists | None | Never |
| esbuild | ✓ Working | Compilation tests pass | 2026-12-11 |

---

## Testing Gaps

Before considering InfiniteBoard production-ready:
1. **Multi-type generation**: Test study aids, games, tools, visualizations, documents
2. **Context retrieval end-to-end**: Verify LEARN/Screenpipe/NotebookLM with real authentication
3. **Failure recovery**: Test what happens when generation fails; verify rollback works
4. **Performance**: Measure context retrieval time, generation time, verification time
5. **User experience**: Actual user testing with vague intents and real workflows
6. **Security**: Penetration testing of iframe isolation and capability API

---

**Last updated**: 2026-12-12  
**Next update**: After Phase 1 verification work (target 2026-12-15)
