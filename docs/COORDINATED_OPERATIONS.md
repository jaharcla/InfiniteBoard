# Coordinated workspace operations

Status: experimental until a contract-guided live generation and synthetic bidirectional round trip pass for the three MS365 apps. Existing MS365 experiences remain unchanged.

Current automated coverage validates contract shape, target assignment, bounded parallel patch generation, isolated browser checks, revision conflicts, and all-or-none source publication. It does **not** execute a real bidirectional round trip across the generated candidates. The UI therefore describes contract flows as planned and candidates as individually checked, not as end-to-end verified.

Multi-application changes use two phases:

1. The planner chooses the smallest set of applications and returns a validated `infiniteboard/shared-integration@1` contract when they exchange data.
2. InfiniteBoard sends one focused patch request per target, in parallel. Each request receives the same contract and only that application's source, state, and assigned read/write responsibilities.

The contract contains a summary, shared resources, per-action reads and writes, directed data flows, and preservation invariants. The planner is instructed to use APIs and services from the workspace capability manifest. The server validates contract shape, resource references, target assignments, and flow direction; it does not verify that a named service exists or enforce the contract as a per-resource permission boundary. `workspace-files` resources name a key prefix; `workspace-data` resources name a namespace; `workspace-services` resources name a service ID; and `workspace-events` resources name an event type. Generated apps retain the existing workspace-scoped APIs. A flow must be written by its source action and read by its destination action.

## MS365 interoperability contract

For Wordspace, Grid, and Slidecraft, use the existing workspace file API and a separate shared namespace:

- Prefix: `ms365/artifacts/`
- File key: `ms365/artifacts/{stable-id}.json`
- Envelope: `{schema:"infiniteboard/ms365-artifact@1", id, kind, title, text, revision, updatedAt, sourceExperience, data}`
- `kind`: `document`, `spreadsheet`, or `presentation`
- `data`: app-specific JSON; consumers preserve fields they do not understand.

Apps use `window.infiniteBoardWorkspace.files.list/get/put`. The file contents are authoritative; each app rereads them when opening the integration view. An app maps its native document, cells, or slides into the common envelope and can update the same stable artifact. Existing app-specific stores and keys remain intact; linking creates or updates only the shared artifact. Do not copy user documents into another app without a user action.

The API writes one file atomically, but separate writes are not transactional. Write the artifact before emitting optional change events, and recover event gaps by listing the prefix. Keep artifacts within the existing 50 MB per-file and 512 MB per-workspace limits.

## Verification and publish

Compile and browser-verify every candidate, then exercise each directed flow with synthetic data in an isolated workspace. Verify the receiving app renders the producer's value and that edits written by the receiver can be read back by the producer and another selected app. API-call presence alone is insufficient. Save nothing to the source applications unless every candidate and integration flow passes; publish the verified set through the existing revision-checked batch transaction.
