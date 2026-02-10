# Cursor MCP config for Obsidian MCP Server

When the **Obsidian MCP Server** plugin is running in Obsidian (with the vault open), add this to your Cursor MCP config so the agent can use Obsidian tools.

**Config file:** `~/.cursor/mcp.json` (or Cursor Settings → MCP → Edit config)

Add a server entry (without API key):

```json
{
  "mcpServers": {
    "obsidian": {
      "url": "http://127.0.0.1:27124/sse"
    }
  }
}
```

If you **enable API key protection** in the plugin settings, include the key as a query parameter:

```json
{
  "mcpServers": {
    "obsidian": {
      "url": "http://127.0.0.1:27124/sse?apiKey=YOUR_GENERATED_KEY"
    }
  }
}
```

If you already have other MCP servers, merge the `obsidian` key into your existing `mcpServers` object.

**Requirements:**

- Obsidian must be running with the vault open.
- The **Obsidian MCP Service** plugin must be installed and enabled in that vault (Settings → Community plugins → enable “Obsidian MCP Service”). If you just installed the plugin, reload Obsidian or switch to another vault and back so the plugin loads.
- The plugin listens on `127.0.0.1:27124` (localhost only).

After adding the config, restart Cursor or reload MCP; the agent will have tools such as `vault_list_markdown`, `file_read`, `file_rename`, `tags_list`, `backlinks_get`, `search`, etc.
