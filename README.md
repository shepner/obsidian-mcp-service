# Obsidian–Cursor Bridge

Give Cursor programmatic access to Obsidian’s built-in functionality (rename-with-link-update, tag index, etc.) so the agent can use Obsidian as the source of truth instead of reimplementing logic in scripts.

**Origin:** [Cursor Access to Obsidian Functionality](https://github.com/...) (Personal Library vault note 2026-02-09). This project expands on **Option 2** (extend Local REST API) and addresses the “how does Cursor talk to the API?” question via **MCP**.

## Goals

- **Rename files** using Obsidian’s logic so all links (and optionally resource folders) are updated in one step.
- **Use Obsidian’s index** (tags, backlinks, etc.) instead of re-scanning the vault in Cursor or helpers.
- **Expose this to Cursor** in a way the agent can use natively—i.e. as **tools**, not as “run a script that curls something.”

## Option 2 and the API Problem

**Option 2** is to extend [obsidian-local-rest-api](https://github.com/coddingtonbear/obsidian-local-rest-api) (or a fork) with endpoints such as:

- `PATCH /vault/{filename}` with body `{"renameTo": "new/path.md"}` → `app.fileManager.renameFile(...)`
- `GET /tags` → `app.metadataCache.getTags()` (and optionally “notes by tag”)

That gives Obsidian the ability to do the right thing; the remaining problem is **how Cursor uses that API**:

- Cursor doesn’t have a built-in “call local REST API” as a first-class action. The agent would have to run a terminal command (e.g. `curl`) or a helper script every time it wants to rename or query tags. That’s brittle and doesn’t feel like “Cursor using Obsidian.”
- We want Cursor to see **tools** (e.g. “rename this note,” “list notes with this tag”) that it can invoke directly.

## MCP as the Solution

**MCP (Model Context Protocol)** is exactly this use case: it lets Cursor connect to external capabilities as **tools**. Cursor has first-class MCP support (stdio and SSE); the agent sees tools by name and can call them without the user writing curl or Python.

Two ways to wire this up:

| Approach | Description | Cursor sees |
|----------|-------------|-------------|
| **A. MCP wrapper around REST** | Extend Local REST API (Option 2). Run a separate MCP server (e.g. Node/Python) that Cursor starts via stdio; that server exposes tools that call the Obsidian REST API. | Tools like `rename_obsidian_file`, `get_obsidian_tags`. |
| **B. MCP inside Obsidian** | An Obsidian plugin hosts an MCP server (HTTP/SSE) that uses the Obsidian API directly (no REST in the middle). When Obsidian starts, the plugin starts the server on a port. Cursor connects to that URL. | Same tools; one less moving part, server only runs when Obsidian is open. |

Both are valid. **B** is “MCP built into Obsidian”: the plugin *is* the MCP server. Cursor just needs a URL in `~/.cursor/mcp.json` (e.g. `http://localhost:27124/sse`). No subprocess to spawn; the plugin starts the server when the app loads.

## Can Cursor Use a Local MCP Service in Obsidian?

**Yes.** Cursor supports:

1. **Stdio** — Cursor spawns the MCP server as a subprocess. That server would then talk *to* Obsidian (e.g. via REST). The server is not “inside” Obsidian.
2. **SSE (Streamable HTTP)** — Cursor connects to a URL. A process that’s already running (e.g. an Obsidian plugin) can speak MCP over SSE on that URL.

So a **local MCP service built into Obsidian** means: an Obsidian plugin that starts an HTTP server (or child process) that speaks MCP over SSE. Cursor’s config would look like:

```json
{
  "mcpServers": {
    "obsidian": {
      "url": "http://localhost:27124/sse"
    }
  }
}
```

When Obsidian is running with the plugin enabled, Cursor can call tools such as `rename_file`, `get_tags`, `get_backlinks` without running any extra process. When Obsidian is closed, those tools are simply unavailable (same as with the REST API today).

## Recommended Direction

1. **Extend Local REST API** (or fork) with `PATCH /vault/...` (rename) and `GET /tags` (and optionally backlinks/outgoing links). Keeps one well-known plugin as the HTTP surface.
2. **Add an MCP layer** so Cursor gets tools instead of raw HTTP:
   - **Option A:** Standalone MCP server (stdio) that Cursor spawns; it proxies to the extended Local REST API. Works from any Cursor window; Obsidian must be running and the REST API available.
   - **Option B:** Obsidian plugin that runs an MCP-over-SSE server and uses the Obsidian API directly. No REST in the middle; Cursor points at the plugin’s URL. Slightly more work in the plugin; one less process.

This repo can hold either or both: the extended REST API (fork or patch), the standalone MCP server, and/or the plugin that embeds MCP.

## References

- [Obsidian Local REST API](https://coddingtonbear.github.io/obsidian-local-rest-api/)
- [Obsidian API: FileManager.renameFile](https://docs.obsidian.md/Reference/TypeScript+API/FileManager/renameFile)
- [Model Context Protocol – Transports](https://modelcontextprotocol.io/specification/draft/basic/transports) (stdio, SSE)
- [Cursor – Model Context Protocol](https://docs.cursor.com/context/model-context-protocol)
- Vault note: `Personal Library/2026/202602092010 - Cursor Access to Obsidian Functionality.md`
