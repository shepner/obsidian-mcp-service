# Obsidian MCP Service

Run an **MCP server inside Obsidian** so tools (for example, Cursor and other MCP clients) can use Obsidian’s built-in functionality—rename-with-link-update, tag index, backlinks, search, etc.—directly, without custom REST wrappers or helper scripts.

This project implements the “**MCP inside Obsidian**” topology: an Obsidian plugin that exposes the active vault as MCP tools over HTTP + SSE.

## Goals / Capabilities

- **Rename files** using Obsidian’s logic so all links (and optionally resource folders) are updated in one step.
- **Use Obsidian’s index** (tags, backlinks, etc.) instead of re-scanning the vault in Cursor or helpers.
- **Expose this to MCP clients** in a way they can use natively—i.e. as **tools**, not as “run a script that curls something.”

## Installation

### 1. Install the plugin into Obsidian

- **Requirements:** Obsidian desktop \(v1.0.0+\), Node.js \(recommended: 18+\).
- Clone this repo and build the plugin:

```bash
cd plugin
npm install
npm run build
```

- In the vault where you want to use the plugin, create a folder:
  - `<your-vault>/.obsidian/plugins/obsidian-mcp/`
- Copy the built plugin files from the `plugin/` directory into that folder:
  - At minimum: `manifest.json` and `main.js` (and `styles.css` if present).
- In Obsidian, open **Settings → Community plugins**, make sure community plugins are enabled, then enable **Obsidian MCP Service**.

### 2. Configure an MCP client

- Point your MCP client at the server URL exposed by the plugin (default: `http://127.0.0.1:27124/sse`).
- If **Require API key** is enabled in the plugin settings, include the key either as an `Authorization: Bearer <key>` header or as `?apiKey=<key>` in the URL.
- For detailed Cursor configuration (including API key examples), see `docs/CURSOR-MCP-CONFIG.md`.

### 3. Multiple vaults / Obsidian instances

- Each Obsidian vault has its own plugin settings, including **port** and **API key**.
- To run multiple vaults at the same time, give each vault a **different port** (for example `27124`, `27125`, `27126`, …) in **Settings → Obsidian MCP Service → Port**.
- (Optional but recommended) Use a **different API key per vault** if you enable key protection.
- In your MCP client config (for example, Cursor’s `mcp.json`), create one server entry per vault, each pointing at its own `http://127.0.0.1:<port>/sse` (and API key if required).

## Architecture

**MCP (Model Context Protocol)** lets clients connect to external capabilities as **tools** instead of raw HTTP. This project implements that by embedding the MCP server directly in Obsidian:

- An Obsidian plugin runs an **HTTP + SSE MCP server** alongside the vault.
- Any MCP client (including Cursor) connects over SSE and sees Obsidian as a set of named tools.
- No separate REST plugin or helper processes are required.

MCP clients can talk to the server via:

1. **SSE (HTTP)** — Connect to a URL in MCP config; the server exposes MCP messages over SSE + POST.
2. (Optionally, in other deployments) **stdio** — Not used in this repo; here we focus on the SSE transport that lets Obsidian host the server itself.

When Obsidian is running with this plugin enabled, the MCP client can call tools such as `file_rename`, `tags_list`, `backlinks_get`, etc. When Obsidian is closed, those tools are simply unavailable.

## Implemented: MCP inside Obsidian

An **Obsidian MCP Server** plugin is implemented in this repo. It runs an MCP-over-SSE server inside Obsidian and exposes Obsidian’s vault, metadata, and file operations as MCP tools.

- **Plugin source:** [`plugin/`](plugin/) (TypeScript; build with `npm run build` in `plugin/`).
- **Cursor config:** Add the MCP server URL to Cursor so the agent can use the tools. See `docs/CURSOR-MCP-CONFIG.md`.
- **Verify:** With Obsidian running and the plugin enabled in a vault, run `node plugin/test-mcp.mjs` to run a quick MCP handshake and tool call.

**Tools exposed** (among others): `vault_get_name`, `vault_list_files`, `vault_list_markdown`, `file_read`, `file_write`, `file_rename` (with link updates), `file_delete`, `tags_list`, `tags_get_notes`, `backlinks_get`, `links_get_outgoing`, `metadata_get`, `search`, `active_file_get`, `commands_list`, `command_execute`.

## References

- [Obsidian Local REST API](https://coddingtonbear.github.io/obsidian-local-rest-api/)
- [Obsidian API: FileManager.renameFile](https://docs.obsidian.md/Reference/TypeScript+API/FileManager/renameFile)
- [Model Context Protocol – Transports](https://modelcontextprotocol.io/specification/draft/basic/transports) (stdio, SSE)
- [Cursor – Model Context Protocol](https://docs.cursor.com/context/model-context-protocol)
