# Coordinated workspace operations

Status: experimental until a contract-guided live generation and synthetic bidirectional round trip pass for the three MS365 apps. Existing MS365 experiences remain unchanged.

Current automated coverage validates contract shape, target assignment, bounded parallel patch generation, isolated browser checks, revision conflicts, and all-or-none source publication. A synthetic backend-service producer/consumer round trip now runs both candidate apps in Chromium against one scratch database, then publishes both and checks the saved consumer can call the saved producer service. A generic bidirectional workspace-file exchange across the three MS365 apps and live-provider generation remain unverified, so the coordinated feature remains experimental. The UI continues to label contract flows as planned.

Multi-application changes use two phases:

1. The planner chooses the smallest set of applications and returns a validated `infiniteboard/shared-integration@1` contract when they exchange data.
2. InfiniteBoard sends one focused request per target. Independent changes and shared contracts without new service producers build in parallel (up to two at once). When a contract references a service from a newly created experience, its producer builds first; consumers receive the candidate service manifest and are verified against the producer's scratch backend.

The contract contains a summary, shared resources, per-action reads and writes, directed data flows, and preservation invariants. The planner is instructed to use APIs and services from the workspace capability manifest. The server checks existing service IDs, validates planned service references against a creating producer action, and verifies that the producer actually emits the named service. It does not enforce the contract as a per-resource permission boundary or validate service result fields against the contract schema. `workspace-files` resources name a key prefix; `workspace-data` resources name a namespace; `workspace-services` resources name a service ID; and `workspace-events` resources name an event type. Generated apps retain the existing workspace-scoped APIs. A flow must be written by its source action and read by its destination action.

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
