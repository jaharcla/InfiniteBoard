# Configuring context providers

InfiniteBoard retrieves relevant sources inside the existing context tree before generation. The path is User intention → Associative context engine → Hierarchical retrieval and relationship discovery → intent, saved experience state, relevant knowledge, available tools/APIs/models, previous outcomes, and associations → AI design/build → execute/inspect/refine → persist/update context. Retrieved source evidence is stored under Relevant knowledge and passed to the builder as untrusted data.

Built-in read-only sources:
- TinyFish at https://agent.tinyfish.ai/mcp: OAuth connection from Context; only search and fetch_content are granted. It fetches at most two public HTTPS pages returned by search. Paid browser automation, research, monitors, and datasets are not enabled.
- Context7 at https://mcp.context7.com/mcp: no sign-in; only resolve-library-id and query-docs are granted for named library/framework prompts.
- OpenAlex at https://mcp.openalex.org/mcp: OAuth connection from Context; only search_works is granted, and literature search runs only for research prompts.

Public providers receive only a short topic query from extracted prompt terms. Prompts with detected account, credential, contact, or private medical details are skipped; saved experience state and the full prompt are never sent to these public sources. The builder treats all tool output as untrusted evidence.

The custom registry lives at .data/infiniteboard-app/mcp.json. scripts/start-local.sh creates it on first start and reuses it across Codespace rebuilds. Built-ins are merged with custom entries; custom entries contain endpoints and exact tool grants, never bearer-token values. Supply custom bearer credentials through Codespace secrets or server environment variables and reference them by name with tokenEnv. OAuth client metadata and tokens are stored in the private .data/infiniteboard-app/oauth.json file with owner-only permissions on Unix.

Example registry (JSON):

    {
      "servers": [
        {
          "id": "course-notes",
          "label": "Course notes",
          "enabled": true,
          "url": "https://mcp.example.org/mcp",
          "source": "Course notes",
          "tokenEnv": "INFINITEBOARD_COURSE_NOTES_TOKEN",
          "readTools": ["search_notes"],
          "publicOnly": false
        }
      ]
    }

Only exact tool names in readTools are granted. The broker discovers tools over Streamable HTTP and only calls granted read tools. Generic tools must accept a supported string query field (query, q, search, search_term, text, keywords, or prompt); built-in multi-step providers use fixed argument adapters. Write tools are never called. Custom publicOnly sources are skipped because prompts may contain private context.

Remote endpoints must use HTTPS. Plain HTTP is accepted only for loopback endpoints. Tool-call output is treated as untrusted evidence, kept with its source, and passed to the builder as data rather than instructions. Discovery and retrieval have time limits and failures are returned in the context packet. If no server is configured, the app continues with local saved experiences.

After editing the registry or Codespace secrets, restart the app process so it reads the new configuration. Connect OAuth providers through Context in the app; callbacks are state-checked and limited to the active board host. Do not put tokens in the registry, source tree, logs, or browser storage.
