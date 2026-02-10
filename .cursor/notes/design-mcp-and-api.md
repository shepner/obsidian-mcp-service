# Design: MCP and the Obsidian API

## Problem

We want Cursor to use Obsidian for renames (with link updates) and tag/index data. Option 2 is to extend the Local REST API. That creates a second problem: **how does Cursor talk to the API?** Raw REST is not a first-class Cursor action.

## Answer: MCP

MCP gives Cursor **tools** (e.g. `rename_obsidian_file`, `get_obsidian_tags`). The agent invokes them directly; no curl or helper script required.

## Two topologies

1. **REST + MCP wrapper (stdio)**  
   - Extend Local REST API with rename + tags.  
   - Separate MCP server (Node/Python) started by Cursor via stdio; it exposes tools that HTTP-call the API.  
   - Pros: Reuses existing plugin; MCP server is simple. Cons: Two things to run (Obsidian + REST; Cursor spawns MCP).

2. **MCP inside Obsidian (SSE)**  
   - Plugin runs an MCP server (HTTP/SSE) inside or alongside Obsidian, using the Obsidian API directly.  
   - Cursor connects to `http://localhost:PORT/sse` in `~/.cursor/mcp.json`.  
   - Pros: One process (Obsidian); no REST in the middle. Cons: Plugin must implement MCP (or spawn a small MCP server process that talks to the app).

## Cursor and “local MCP in Obsidian”

Cursor can use a local MCP service “in” Obsidian by connecting via **SSE** to a URL the plugin serves. Cursor does not need to spawn the process; the plugin starts the server when Obsidian loads. So yes—Cursor can use a local MCP service built into (or started by) Obsidian.

## Next steps

- [ ] Decide: extend upstream Local REST API vs fork.
- [x] Implement MCP inside Obsidian (Option B): plugin hosts MCP-over-SSE; exposes vault, files, rename, tags, backlinks, search, etc. See `plugin/` and `docs/CURSOR-MCP-CONFIG.md`.
- [ ] (Optional) MCP wrapper (stdio) around REST if desired.
