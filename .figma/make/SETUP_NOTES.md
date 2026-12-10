# Figma Make setup notes

- InfiniteBoard requires its Express server, SQLite persistence, generation engine, and provider/runtime infrastructure.
- It has no deployable static build directory, so Figma Make deploy preview was intentionally verified with `--skip`.
- Figma Make static publishing is unsupported for this application. Production hosting is managed independently and must preserve the server runtime and persistent storage.
- Do not replace production behavior with a static export. Development-only adapters or simulated events must be clearly identified as such.
