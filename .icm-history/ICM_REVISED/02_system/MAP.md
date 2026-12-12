# System map — source navigation and verification

**Last verified**: 2026-12-12 (from supplied snapshots)  
**Authority**: Repository structure guide, not a parallel specification  
**Use**: Inspect actual checkout before claiming implementation facts

The following paths are from supplied source snapshots reviewed on 2026-12-12. Confirm they still exist and are current. No live server checkout or independent runtime verification was performed for this reference.

| Concern | Inspect first | Supporting resources |
|---------|--------------|----------------------|
| HTTP endpoints, generation orchestration | `server.mjs` | `test/runtime.test.mjs`, `test/scope-api.test.mjs` |
| Intent context, graph, source ranking | `context.mjs`, `lib/context-capabilities.mjs` | `docs/ASSOCIATIVE_ENGINE.md`, `test/context-capabilities.test.mjs` |
| Model calls, streaming, provider normalization | `lib/provider.mjs`, `provider-parser.mjs` | `test/provider.test.mjs` |
| Candidate generation, compilation, verification | `lib/builder.mjs`, `lib/browser-verifier.mjs` | `test/builder.test.mjs`, `docs/EXPERIENCE_RUNTIME.md` |
| Persistence, revisions, workspace ownership | `store.mjs` | `test/persistence.test.mjs`, `test/workspace-operations.test.mjs` |
| Shared backend, mediated runtime | `lib/backend.mjs`, `public/workspace-host.js` | `docs/LOCAL_BACKEND_RUNTIME.md`, `test/backend.test.mjs` |
| Multi-experience coordination | `lib/operations.mjs` | `docs/COORDINATED_OPERATIONS.md`, `test/coordinated-operation.test.mjs` |
| User interaction, host setup | `public/host.js`, `public/index.html` | `test/runtime.test.mjs` |

## Key interfaces to preserve

- Generated code runs in scoped sandbox (not host authority)
- Code revisions and user data are distinct concerns
- Candidate generation, compile, verify, and publish are distinguishable stages
- Some endpoints return candidates before publishing; trace actual caller
- Do not assume a capability exists live merely because a module or test exists

## Before claiming implementation facts

1. Check the actual worktree: `git status`, `git log`, confirm branch
2. Run relevant tests: `npm test` with explicit output, capture exit code
3. Inspect live runtime if authorized: use actual provider, not stubs
4. Date your observations and note environment (Node version, free disk, provider status)
5. Mark what is fixture vs. live behavior

---

**Next**: For what is actually verified, see [03_work/EVIDENCE.md](../03_work/EVIDENCE.md). For current work status, see [03_work/STATUS.md](../03_work/STATUS.md).
