# Obsidian MCP Server – Capabilities and Limits

This document describes **what this plugin can and cannot do**, how its **tools** behave, and what guarantees callers (e.g. Cursor) can rely on for future, novel uses.

The plugin exposes Obsidian’s functionality as **MCP tools** over **HTTP + SSE**.

---

## Transport and Protocol

- **Server location (default)**: `http://127.0.0.1:27124` (configurable in plugin settings)
- **SSE endpoint**: `GET /sse`
  - On connect, server sends an `endpoint` SSE event whose data is the POST URL (currently `http://127.0.0.1:27124/message`).
  - Subsequent server→client messages (if any) are sent as `message` events with JSON-encoded data.
- **Message endpoint**: `POST /message`
  - Accepts JSON-RPC 2.0 requests and notifications as defined by MCP.
  - Responses are returned in the HTTP response body.
- **Protocol version**: MCP **`2024-11-05`** (reported from `initialize`).
- **Security**:
  - Binds to **`127.0.0.1` only** (no external network exposure).
  - Validates the `Origin` header against a small allowlist (localhost- and app-style origins). Unknown origins receive `403 Forbidden`.
  - Optional **API key** protection:
    - When enabled, all requests must provide the key either:
      - As HTTP header: `Authorization: Bearer <apiKey>`, or
      - As query parameter: `?apiKey=<apiKey>` (also accepts `api_key` / `apikey`).
    - Missing/incorrect key → `401 Unauthorized`.
- **Enable/disable service, port & API key configuration**
  - The plugin exposes settings under **Settings → Community plugins → Obsidian MCP Service**:
    - **Enable MCP service** – master toggle that starts/stops the HTTP/SSE server. Simply turning the plugin on does **not** start the service until this is enabled.
    - **Port** – TCP port number; changing it requires restarting Obsidian.
    - **Require API key** – toggle API key enforcement on/off.
    - **API key** – editable shared secret with a **Generate** button that creates a random 16‑byte hex string.
  - MCP clients like Cursor should embed the selected port and key in their MCP server URL (see `docs/CURSOR-MCP-CONFIG.md`).

### Lifecycle

1. Client **MUST** send `initialize` first.
2. Server replies with:
   - `protocolVersion: "2024-11-05"`
   - `capabilities: { tools: { listChanged: true } }`
   - `serverInfo: { name: "obsidian-mcp", version: "<plugin version>" }`
3. Client **SHOULD** send `notifications/initialized` (the server accepts it but does not currently use it).

### Tool Results and Errors

For `tools/call`:

- On **success**:
  - `result: { content: [{ type: "text", text: "<JSON or plain text>" }], isError: false }`
  - Most tools encode structured data as **pretty-printed JSON in `text`**.
- On **tool-level failure** (business / domain error):
  - `result: { content: [{ type: "text", text: "<error message>" }], isError: true }`
  - Example: file not found, invalid arguments like empty query, unknown command ID.
- On **protocol-level failure** (JSON-RPC error):
  - `error: { code: number, message: string }`, no `result`.
  - Example: unknown tool name → `code: -32602`.

Callers **SHOULD**:

- Check **`error` first**, then `result.isError`.
- Treat `result.content[0].text` as either:
  - A human-readable message, or
  - A JSON string that should be parsed (see tool docs below).

---

## Tool Catalogue

Each tool describes:

- **Purpose** – what it does.
- **Input** – `arguments` object schema.
- **Output** – structure of the JSON (as string) in `result.content[0].text`.
- **Errors** – when `isError: true` or a protocol error is returned.
- **Notes / Limits** – behavior details, performance, or safety notes.

### Vault and Filesystem

#### `vault_get_name`

- **Purpose**: Get the name of the currently open vault.
- **Input**: `{}` (no arguments).
- **Output (JSON)**:
  - `{ "name": "<vault name>" }`
- **Errors**: None expected in normal operation.

#### `vault_list_files`

- **Purpose**: List **all files** in the vault, optionally under a folder prefix.
- **Input**:
  - `folder?: string` – optional vault-relative folder prefix (e.g. `"Daily"` or `"Daily/"`).
- **Output (JSON)**:
  - `["path/to/file.md", "..."]` – array of file paths.
- **Behavior**:
  - If `folder` is omitted → all files.
  - If `folder` is provided → only files whose `path === folder` or `path` starts with `folder + "/"`.
- **Errors**:
  - No `isError` for “empty” results; returns `[]`.

#### `vault_list_markdown`

- **Purpose**: List **only Markdown files** (`.md`) in the vault, optionally within a folder.
- **Input**:
  - `folder?: string` – optional folder prefix, same semantics as `vault_list_files`.
- **Output (JSON)**:
  - `["Note.md", "Sub/Child.md", ...]`
- **Errors**: Same behavior as `vault_list_files` (empty array if no matches).

#### `vault_list_folders`

- **Purpose**: List all folders in the vault.
- **Input**: `{}`.
- **Output (JSON)**:
  - `["", "Folder", "Folder/Subfolder", ...]` – root folder is `""`.
- **Errors**: None expected under normal conditions.

#### `folder_create`

- **Purpose**: Create a folder (and parent folders if needed).
- **Input**:
  - `path: string` – vault-relative folder path.
- **Output (text)**:
  - Success message, e.g. `"Created folder: My/Folder"`.
- **Errors (`isError: true`)**:
  - Obsidian may throw for illegal names (plugin passes through the message).

### File Operations

All file paths are **vault-relative** (e.g. `"Note.md"`, `"Folder/Note.md"`).

#### `file_read`

- **Purpose**: Read full file content, ensuring fresh data (for modification).
- **Input**:
  - `path: string`
- **Output (text)**:
  - Raw file content.
- **Errors (`isError: true`)**:
  - `File not found: <path>`

#### `file_read_cached`

- **Purpose**: Read file content via Obsidian’s `cachedRead` (faster, for display).
- **Input**:
  - `path: string`
- **Output (text)**:
  - Cached file content.
- **Errors (`isError: true`)**:
  - `File not found: <path>`

#### `file_write`

- **Purpose**: Create or **overwrite** a plaintext file.
- **Input**:
  - `path: string` – vault-relative path.
  - `content: string` – full new content.
- **Output (text)**:
  - `"Created: <path>"` or `"Updated: <path>"`.
- **Behavior**:
  - Uses `vault.getFileByPath`:
    - If file exists → `vault.modify`.
    - Else → `vault.create`.
- **Errors (`isError: true`)**:
  - Underlying Obsidian errors (e.g., parent folder missing and cannot be created).

#### `file_append`

- **Purpose**: Append text to an existing file.
- **Input**:
  - `path: string`
  - `content: string` – appended verbatim (you decide whether to include `\n`).
- **Output (text)**:
  - `"Appended to: <path>"`.
- **Errors (`isError: true`)**:
  - `File not found: <path>`.

#### `file_rename`

- **Purpose**: Rename/move a file using **Obsidian’s `fileManager.renameFile`**, so links update according to user settings.
- **Input**:
  - `path: string` – current path.
  - `newPath: string` – new vault-relative path (can change folder and name).
- **Output (text)**:
  - `"Renamed to: <newPath>"`.
- **Behavior**:
  - Uses `app.fileManager.renameFile` directly.
  - Obeys the user’s Obsidian settings for updating links and related behaviors.
- **Errors**:
  - `isError: true` if:
    - File not found.
    - Underlying rename fails (name conflicts, invalid paths, etc. – message from Obsidian).

#### `file_delete`

- **Purpose**: Permanently delete a file or folder from the vault.
- **Input**:
  - `path: string`
- **Output (text)**:
  - `"Deleted: <path>"`.
- **Behavior**:
  - Uses `vault.delete` on the abstract file (file or folder).
- **Errors (`isError: true`)**:
  - `File not found: <path>`.

---

## Tags, Links, and Metadata

#### `tags_list`

- **Purpose**: Get a **global tag index** from Obsidian’s metadata cache.
- **Input**: `{}`.
- **Output (JSON)**:
  - `{ "#tag": count, "#another": count, ... }`
  - Keys include the leading `#`, as returned by `metadataCache.getTags()`.
- **Errors**: None expected; empty object if no tags.

#### `tags_get_notes`

- **Purpose**: Get all Markdown notes that have a given tag (inline or frontmatter).
- **Input**:
  - `tag: string` – with or without leading `#` (e.g. `"todo"` or `"#todo"`).
- **Output (JSON)**:
  - `["path/to/note.md", ...]`.
- **Behavior**:
  - Normalizes `tag` (strips leading `#`).
  - For each Markdown file:
    - Reads `cache.tags` (inline tags) and `cache.frontmatter.tags` (if array), strips `#`, merges and deduplicates.
  - Includes file if the normalized tag appears in that set.
- **Errors (`isError: true`)**:
  - None for “no matches” – returns `[]`.

#### `backlinks_get`

- **Purpose**: Get **backlinks** for a file – notes that link to it.
- **Input**:
  - `path: string` – target note.
- **Output (JSON)**:
  - `{ "path": "<path>", "backlinks": ["Other.md", "Folder/Note.md", ...] }`
  - Paths are vault-relative.
- **Behavior**:
  - Uses `metadataCache.getBacklinksForFile(file)` and returns `Object.keys(backlinks.data)`.
- **Errors (`isError: true`)**:
  - `File not found: <path>`.

#### `links_get_outgoing`

- **Purpose**: Get **outgoing links** from a file (links it contains).
- **Input**:
  - `path: string`.
- **Output (JSON)**:
  - `{ "path": "<path>", "links": ["Target", "Other/Note", ...] }`
  - These are Obsidian link targets (can be “wiki” link paths, not necessarily exact file paths).
- **Behavior**:
  - Uses `metadataCache.getFileCache(file).links` and collects `link` or `original` fields.
- **Errors (`isError: true`)**:
  - `File not found: <path>`.

#### `metadata_get`

- **Purpose**: Get summarized metadata for a file.
- **Input**:
  - `path: string`.
- **Output (JSON)**:
  - ```json
    {
      "path": "Note.md",
      "frontmatter": { /* frontmatter without position */ },
      "tags": ["#tag1", "#tag2", ...],
      "headings": [
        { "level": 1, "heading": "Title" },
        { "level": 2, "heading": "Sub" }
      ]
    }
    ```
- **Behavior**:
  - Uses `metadataCache.getFileCache(file)`.
  - Copies `frontmatter` but **removes the `position` field** (noise).
  - Collects `cache.tags[*].tag` and `cache.headings`.
- **Errors**:
  - `File not found: <path>` → `isError: true`.
  - If no cache yet → returns `{ path, metadata: null }`.

---

## Search

#### `search`

- **Purpose**: Search the vault using Obsidian’s **simple search** and return matches with context.
- **Input**:
  - `query: string` – simple search query.
  - `contextLength?: number` – characters of context around each match (default 80, clamped to `[0, 500]`).
- **Output (JSON)**:
  - ```json
    [
      {
        "path": "Note.md",
        "score": 0.123,
        "matches": [
          { "start": 10, "end": 20, "context": "..." }
        ]
      },
      ...
    ]
    ```
  - Results sorted by score, limited to first 50 entries.
- **Behavior**:
  - Uses `prepareSimpleSearch(query)` and scans all Markdown files.
  - `start`/`end` indices are relative to the file content (not including the synthetic filename prefix).
- **Errors**:
  - `query` empty → `isError: true` with message `"query is required"`.
  - Invalid query for `prepareSimpleSearch` → `isError: true` with the underlying error message.

---

## Workspace and Commands

#### `active_file_get`

- **Purpose**: Get the currently active file (if any) and its content.
- **Input**: `{}`.
- **Output (JSON)**:
  - If a file is active:
    - `{ "path": "<path>", "content": "<cached content>" }`
  - If no file is active:
    - `{ "path": null, "content": null }`
- **Behavior**:
  - Uses `workspace.getActiveFile()` and `vault.cachedRead`.

#### `commands_list`

- **Purpose**: List all available Obsidian command IDs and names.
- **Input**: `{}`.
- **Output (JSON)**:
  - `[ { "id": "command-id", "name": "Human Name" }, ... ]`
- **Behavior**:
  - Reads `(app as any).commands.commands`.

#### `command_execute`

- **Purpose**: Execute a command by ID.
- **Input**:
  - `commandId: string` – one of the IDs from `commands_list`.
- **Output (text)**:
  - `"Executed: <commandId>"` on success.
- **Errors (`isError: true`)**:
  - `Unknown command: <commandId>` if the ID is not found.
  - Underlying errors when executing the command (message from Obsidian).

---

## What Is *Not* Supported (Yet)

The plugin **does not** currently expose tools for:

- Canvas files / Canvas editing.
- Binary files beyond basic delete/rename (no binary read/write helpers).
- Bases / Properties-specific CRUD operations (beyond what metadata exposes).
- Workspace layout manipulation (opening/splitting panes, focusing views).
- Editor-level operations (cursor movement, selections, in-place edits).
- Dataview / query APIs, periodic notes, or other 3rd-party plugin-specific APIs.

These could be added as new tools, but are **not implemented or tested** right now.

---

## Robustness and Testing

Automated tests verify:

- **Protocol**:
  - `initialize` and `tools/list` round trips.
  - Unknown tool name returns JSON-RPC error `code: -32602`.
- **Happy paths**:
  - Vault introspection (`vault_get_name`, `vault_list_*`).
  - File lifecycle:
    - `file_write` (create + overwrite),
    - `file_append`,
    - `file_read` / `file_read_cached`,
    - `file_rename` with Obsidian-managed link updates,
    - `file_delete`,
    - `folder_create` for a scratch test folder.
  - Index APIs:
    - `tags_list`, `tags_get_notes`,
    - `backlinks_get`, `links_get_outgoing`,
    - `metadata_get`.
  - `search` with a valid query.
  - Workspace and commands:
    - `active_file_get`,
    - `commands_list`,
    - `command_execute` negative case (unknown ID).
- **Error paths**:
  - `file_read` on missing file → `isError: true`.
  - `search` with empty query → `isError: true`.
  - `command_execute` with bad ID → `isError: true`.
  - Unknown tool name → JSON-RPC error (`error.code = -32602`).

See:

- `plugin/test-mcp.mjs` – minimal smoke test.
- `plugin/test-mcp-full.mjs` – comprehensive tool and error-path test.

To run the full suite:

```bash
cd plugin
node test-mcp-full.mjs
```

Make sure:

- Obsidian desktop is running.
- The Test Vault (with this plugin installed) is open.
- The **Obsidian MCP Server** plugin is enabled in that vault.

---

## Guidance for Novel Uses

When building new workflows on top of this plugin:

- Prefer tools that return **JSON** and parse `content[0].text` where appropriate.
- For file operations:
  - Use `file_read` before modifications; use `file_read_cached` for display-only.
  - Use `file_rename` instead of `file_write`+`file_delete` to keep Obsidian’s links consistent.
- For navigation / refactors:
  - Combine `search` + `metadata_get` + `backlinks_get` / `links_get_outgoing` to understand note neighborhoods.
  - Use `tags_*` tools to build tag-centric workflows without reindexing the vault.
- Treat any `isError: true` as a domain failure and surface the message to the user; treat `error` as protocol/usage bugs that likely need code changes.

This contract is designed so additional tools can be added without breaking existing ones. New tools will follow the same pattern: JSON-RPC 2.0, MCP `tools/list` / `tools/call`, and text or JSON-encoded results with explicit `isError` semantics.

