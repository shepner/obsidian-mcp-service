# Obsidian MCP Service

Run an **MCP server inside Obsidian** so tools (like Cursor) can use Obsidian’s built-in functionality—rename-with-link-update, tag index, backlinks, search, etc.—directly, without custom REST wrappers or helper scripts.

This project implements the “**MCP inside Obsidian**” topology: an Obsidian plugin that exposes the vault as MCP tools over HTTP + SSE.

## Goals

- **Rename files** using Obsidian’s logic so all links (and optionally resource folders) are updated in one step.
- **Use Obsidian’s index** (tags, backlinks, etc.) instead of re-scanning the vault in Cursor or helpers.
- **Expose this to Cursor** in a way the agent can use natively—i.e. as **tools**, not as “run a script that curls something.”

## Architecture (MCP inside Obsidian)

**MCP (Model Context Protocol)** lets tools like Cursor connect to external capabilities as **tools** instead of raw HTTP. This project implements that by embedding the MCP server in Obsidian:

- An Obsidian plugin runs an **HTTP + SSE MCP server** alongside the vault.
- Cursor (or any MCP client) connects over SSE and sees Obsidian as a set of named tools.
- No separate REST plugin or helper processes are required.

Cursor (and other MCP clients) can talk to the server via:

1. **SSE (HTTP)** — Connect to a URL in MCP config; the server exposes MCP messages over SSE + POST.
2. (Optionally, in other deployments) **stdio** — Not used in this repo; here we focus on the SSE transport that lets Obsidian host the server itself.

When Obsidian is running with this plugin enabled, the MCP client can call tools such as `file_rename`, `tags_list`, `backlinks_get`, etc. When Obsidian is closed, those tools are simply unavailable.

## Implemented: MCP inside Obsidian (Option B)

An **Obsidian MCP Server** plugin is implemented in this repo. It runs an MCP-over-SSE server inside Obsidian and exposes Obsidian’s vault, metadata, and file operations as MCP tools.

- **Plugin source:** [`plugin/`](plugin/) (TypeScript; build with `npm run build` in `plugin/`).
- **Cursor config:** Add the MCP server URL to Cursor so the agent can use the tools. See [docs/CURSOR-MCP-CONFIG.md](docs/CURSOR-MCP-CONFIG.md).
- **Test vault:** A [Test Vault](Test%20Vault/Test%20Vault/) is set up with the plugin installed. Open that folder as a vault in Obsidian, enable the **Obsidian MCP Server** community plugin, then reload. The server listens on `http://127.0.0.1:27124/sse`.
- **Verify:** With Obsidian running and the plugin enabled, run `node plugin/test-mcp.mjs` to run a quick MCP handshake and tool call.

**Tools exposed** (among others): `vault_get_name`, `vault_list_files`, `vault_list_markdown`, `file_read`, `file_write`, `file_rename` (with link updates), `file_delete`, `tags_list`, `tags_get_notes`, `backlinks_get`, `links_get_outgoing`, `metadata_get`, `search`, `active_file_get`, `commands_list`, `command_execute`.

## References

- [Obsidian Local REST API](https://coddingtonbear.github.io/obsidian-local-rest-api/)
- [Obsidian API: FileManager.renameFile](https://docs.obsidian.md/Reference/TypeScript+API/FileManager/renameFile)
- [Model Context Protocol – Transports](https://modelcontextprotocol.io/specification/draft/basic/transports) (stdio, SSE)
- [Cursor – Model Context Protocol](https://docs.cursor.com/context/model-context-protocol)
