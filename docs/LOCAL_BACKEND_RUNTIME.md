# Local backend runtime

Generated multi-file projects may include a declarative `backend` manifest. InfiniteBoard compiles and persists the project source with each revision, then provisions its tables in the local SQLite database assigned to the workspace. Ordinary experience reads and writes call deterministic service functions; they do not invoke a language model.

## Project manifest

```json
{
  "entry": "index.html",
  "files": { "index.html": "<!doctype html><html>...</html>" },
  "backend": {
    "tables": [
      {
        "name": "expenses",
        "columns": [
          { "name": "id", "type": "text", "primaryKey": true },
          { "name": "label", "type": "text", "notNull": true },
          { "name": "amount", "type": "real", "notNull": true }
        ]
      }
    ],
    "services": [
      {
        "name": "expenses",
        "functions": [
          {
            "name": "add",
            "input": {
              "label": { "type": "string", "maxLength": 120 },
              "amount": { "type": "number", "min": 0 }
            },
            "operation": {
              "type": "insert",
              "table": "expenses",
              "values": { "label": "label", "amount": "amount" }
            }
          },
          {
            "name": "list",
            "input": {},
            "operation": {
              "type": "select",
              "table": "expenses",
              "columns": ["id", "label", "amount"],
              "orderBy": [{ "column": "label" }],
              "limit": 100
            }
          }
        ]
      }
    ]
  }
}
```

Column types are `text`, `integer`, `real` and `boolean`. Service operations are `insert`, `select`, `update`, `delete` and `aggregate`. Filters use `eq`, `ne`, `lt`, `lte`, `gt`, `gte` or `contains`. Identifiers and input values are validated; values are bound parameters. Generated SQL, server code and arbitrary backend execution are not supported.

## Calling services

```js
const manifest = await window.infiniteBoardWorkspace.manifest();
const expenseService = manifest.services.find(item => item.name === "expenses");
await window.infiniteBoardWorkspace.services.call(expenseService.id, "add", {
  label: "Books",
  amount: 40
});
const rows = await window.infiniteBoardWorkspace.services.call(expenseService.id, "list", {});
```

The service id includes its owning experience id, so applications can call another application's registered functions without sharing its tables directly. Workspace data and events remain available for small shared state and notifications.

## Storage and isolation

- Source files, backend manifests and compiled HTML are stored by revision. Restoring or forking a revision restores its source definition; a fork receives its own tables and does not copy private relational rows.
- A workspace uses one SQLite file under `.data/workspaces/`, named by a hash of the workspace id. Tables are internally namespaced to their owning experience, so apps can use the same logical table name without colliding.
- Workspace databases persist across server restarts. The runtime keeps a small LRU of open connections and reopens evicted databases from disk.
- SQLite storage is capped at 64 MiB per workspace database. Service inputs are capped at 64 KiB, result sets at 100 rows, mutation calls at 100 affected rows, and each preview capability at 120 service calls per minute and eight hours.
- Adding columns, tables and indexes is supported. Existing data is retained. Required columns added to populated tables need a default. Type changes, removals, primary-key changes and new foreign keys on existing tables are rejected; a reviewed migration path is required for those changes.

## Capability boundary

Experience code runs in the existing script-only iframe sandbox. It receives a frozen workspace bridge, not database paths, SQL, provider credentials, filesystem access or arbitrary network access. The parent maps each iframe to a short-lived server capability bound to that experience and workspace. Calls resolve only registered services in that workspace. Cross-workspace access is rejected.

This runtime currently supports trusted local applications under the InfiniteBoard host's local-user boundary; it is not a multi-tenant server isolation boundary. Windows filesystem ACLs remain controlled by the account running InfiniteBoard. The database may contain generated application data, so users should protect the local `.data` directory and use the application's export/recovery facilities.
