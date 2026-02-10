/*
Obsidian MCP Server - built with esbuild
*/
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => ObsidianMCPServerPlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian2 = require("obsidian");

// src/mcp-server.ts
var import_http = __toESM(require("http"));
var import_url = __toESM(require("url"));
var ALLOWED_ORIGINS = [
  "http://localhost",
  "http://127.0.0.1",
  "cursor://",
  "vscode://"
];
function isAllowedOrigin(origin) {
  if (!origin)
    return true;
  return ALLOWED_ORIGINS.some(
    (allowed) => origin === allowed || origin.startsWith(allowed + ":")
  );
}
var MCPServer = class {
  constructor(options) {
    this.server = null;
    this.sseClients = /* @__PURE__ */ new Set();
    this.options = options;
  }
  async start() {
    return new Promise((resolve, reject) => {
      this.server = import_http.default.createServer((req, res) => this.handleRequest(req, res));
      this.server.listen(this.options.port, "127.0.0.1", () => {
        resolve();
      });
      this.server.on("error", reject);
    });
  }
  stop() {
    if (this.server) {
      this.sseClients.forEach((res) => {
        try {
          res.end();
        } catch (_) {
        }
      });
      this.sseClients.clear();
      this.server.close();
      this.server = null;
    }
  }
  sendSSE(res, event, data) {
    res.write(`event: ${event}
`);
    res.write(`data: ${data}

`);
  }
  handleRequest(req, res) {
    const parsed = import_url.default.parse(req.url ?? "", true);
    const pathname = parsed.pathname ?? "";
    const method = req.method ?? "GET";
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin)) {
      res.writeHead(403, { "Content-Type": "text/plain" });
      res.end("Forbidden: origin not allowed");
      return;
    }
    if (!this.isAuthorized(req, parsed)) {
      res.writeHead(401, { "Content-Type": "text/plain" });
      res.end("Unauthorized");
      return;
    }
    if (method === "GET" && pathname === "/sse") {
      this.handleSSE(req, res);
      return;
    }
    if (method === "POST") {
      this.handlePost(req, res);
      return;
    }
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }
  isAuthorized(req, parsed) {
    if (!this.options.requireApiKey || !this.options.apiKey) {
      return true;
    }
    const expected = this.options.apiKey;
    const auth = req.headers["authorization"];
    if (auth && auth === `Bearer ${expected}`)
      return true;
    const q = parsed.query;
    const fromQuery = q["apiKey"] || q["api_key"] || q["apikey"];
    if (fromQuery && fromQuery === expected)
      return true;
    return false;
  }
  handleSSE(req, res) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    this.sseClients.add(res);
    req.on("close", () => this.sseClients.delete(res));
    const parsed = import_url.default.parse(req.url ?? "", false);
    const search = parsed.search ?? "";
    const baseUrl = `http://127.0.0.1:${this.options.port}`;
    this.sendSSE(res, "endpoint", JSON.stringify(`${baseUrl}/message${search}`));
  }
  async handlePost(req, res) {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
    }
    let msg;
    try {
      msg = JSON.parse(body);
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" } }));
      return;
    }
    if (msg.jsonrpc !== "2.0") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: msg.id,
          error: { code: -32600, message: "Invalid Request" }
        })
      );
      return;
    }
    const id = msg.id;
    const method = msg.method;
    const params = msg.params ?? {};
    if (method === "initialize") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: this.options.protocolVersion,
            capabilities: {
              tools: { listChanged: true }
            },
            serverInfo: {
              name: this.options.serverName,
              version: this.options.serverVersion
            }
          }
        })
      );
      return;
    }
    if (method === "notifications/initialized") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("");
      return;
    }
    if (method === "tools/list") {
      const tools = this.options.tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema
      }));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: { tools }
        })
      );
      return;
    }
    if (method === "tools/call") {
      const name = params.name;
      const args = params.arguments ?? {};
      const tool = this.options.tools.find((t) => t.name === name);
      if (!tool || !("handler" in tool)) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: `Unknown tool: ${name}` }
          })
        );
        return;
      }
      try {
        const result = await tool.handler(args);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: {
              content: result.content,
              isError: result.isError ?? false
            }
          })
        );
      } catch (err) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: err.message }],
              isError: true
            }
          })
        );
      }
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` }
      })
    );
  }
};

// src/tools.ts
var import_obsidian = require("obsidian");
function textResult(text, isError = false) {
  return { content: [{ type: "text", text }], isError };
}
function jsonResult(obj) {
  return { content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] };
}
function createTools(app) {
  return [
    {
      name: "vault_get_name",
      description: "Get the name of the current vault.",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => jsonResult({ name: app.vault.getName() })
    },
    {
      name: "vault_list_files",
      description: "List all file paths in the vault (recursive). Optionally filter by folder path prefix.",
      inputSchema: {
        type: "object",
        properties: {
          folder: {
            type: "string",
            description: "Optional folder path prefix to filter files (e.g. 'Daily')."
          }
        },
        required: []
      },
      handler: async (args) => {
        let files = app.vault.getFiles();
        const folder = args.folder;
        if (folder) {
          const prefix = folder.trim().endsWith("/") ? folder.trim() : folder.trim() + "/";
          files = files.filter((f) => f.path === folder || f.path.startsWith(prefix));
        }
        return jsonResult(files.map((f) => f.path));
      }
    },
    {
      name: "vault_list_markdown",
      description: "List all Markdown file paths in the vault. Optionally filter by folder path prefix.",
      inputSchema: {
        type: "object",
        properties: {
          folder: { type: "string", description: "Optional folder path prefix." }
        },
        required: []
      },
      handler: async (args) => {
        let files = app.vault.getMarkdownFiles();
        const folder = args.folder;
        if (folder) {
          const prefix = folder.trim().endsWith("/") ? folder.trim() : folder.trim() + "/";
          files = files.filter((f) => f.path === folder || f.path.startsWith(prefix));
        }
        return jsonResult(files.map((f) => f.path));
      }
    },
    {
      name: "vault_list_folders",
      description: "List all folder paths in the vault.",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => {
        const folders = app.vault.getAllFolders(false).map((f) => f.path);
        return jsonResult(folders);
      }
    },
    {
      name: "file_read",
      description: "Read the full content of a file by path. Use for content you intend to modify (fresh read).",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path (e.g. 'Note.md' or 'folder/Note.md')." } },
        required: ["path"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file)
          return textResult(`File not found: ${path}`, true);
        const content = await app.vault.read(file);
        return textResult(content);
      }
    },
    {
      name: "file_read_cached",
      description: "Read file content from cache (fast, use for display only).",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file)
          return textResult(`File not found: ${path}`, true);
        const content = await app.vault.cachedRead(file);
        return textResult(content);
      }
    },
    {
      name: "file_write",
      description: "Create a new file or overwrite an existing file with the given content.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Vault-relative path (e.g. 'folder/Note.md')." },
          content: { type: "string", description: "Full file content." }
        },
        required: ["path", "content"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const content = String(args.content ?? "");
        const existing = app.vault.getFileByPath(path);
        if (existing) {
          await app.vault.modify(existing, content);
          return textResult(`Updated: ${path}`);
        }
        await app.vault.create(path, content);
        return textResult(`Created: ${path}`);
      }
    },
    {
      name: "file_append",
      description: "Append text to the end of a file.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Vault-relative file path." },
          content: { type: "string", description: "Text to append." }
        },
        required: ["path", "content"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const content = String(args.content ?? "");
        const file = app.vault.getFileByPath(path);
        if (!file)
          return textResult(`File not found: ${path}`, true);
        await app.vault.append(file, content);
        return textResult(`Appended to: ${path}`);
      }
    },
    {
      name: "file_rename",
      description: "Rename or move a file using Obsidian's logic; all links to the file are updated according to user preferences.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Current vault-relative file path." },
          newPath: { type: "string", description: "New vault-relative path (file name or path)." }
        },
        required: ["path", "newPath"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const newPath = String(args.newPath ?? "").trim();
        const file = app.vault.getAbstractFileByPath(path);
        if (!file)
          return textResult(`File not found: ${path}`, true);
        try {
          await app.fileManager.renameFile(file, newPath);
          return textResult(`Renamed to: ${newPath}`);
        } catch (e) {
          return textResult(e.message, true);
        }
      }
    },
    {
      name: "file_delete",
      description: "Permanently delete a file from the vault.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getAbstractFileByPath(path);
        if (!file)
          return textResult(`File not found: ${path}`, true);
        await app.vault.delete(file);
        return textResult(`Deleted: ${path}`);
      }
    },
    {
      name: "folder_create",
      description: "Create a folder (and any parent folders) in the vault.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative folder path." } },
        required: ["path"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        await app.vault.createFolder(path);
        return textResult(`Created folder: ${path}`);
      }
    },
    {
      name: "tags_list",
      description: "List all tags in the vault (from metadata cache). Returns object mapping tag to count of notes.",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => {
        const tags = app.metadataCache.getTags();
        const out = {};
        if (tags) {
          for (const [tag, count] of Object.entries(tags)) {
            out[tag] = count;
          }
        }
        return jsonResult(out);
      }
    },
    {
      name: "tags_get_notes",
      description: "Get list of note paths that have the given tag.",
      inputSchema: {
        type: "object",
        properties: {
          tag: { type: "string", description: "Tag name with or without leading # (e.g. 'todo' or '#todo')." }
        },
        required: ["tag"]
      },
      handler: async (args) => {
        let tag = String(args.tag ?? "").trim();
        if (tag.startsWith("#"))
          tag = tag.slice(1);
        const files = app.vault.getMarkdownFiles();
        const withTag = [];
        for (const file of files) {
          const cache = app.metadataCache.getFileCache(file);
          if (!cache)
            continue;
          const inTags = (cache.tags ?? []).map((t) => t.tag?.replace(/^#/, "") ?? "").filter(Boolean);
          const inFrontmatter = Array.isArray(cache.frontmatter?.tags) ? cache.frontmatter.tags.map((t) => String(t).replace(/^#/, "")) : [];
          const all = [...inTags, ...inFrontmatter];
          if (all.includes(tag))
            withTag.push(file.path);
        }
        return jsonResult(withTag);
      }
    },
    {
      name: "backlinks_get",
      description: "Get backlinks for a file: notes that link to the given path.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file)
          return textResult(`File not found: ${path}`, true);
        const backlinks = app.metadataCache.getBacklinksForFile(file);
        const refs = backlinks?.data ? Object.keys(backlinks.data) : [];
        return jsonResult({ path, backlinks: refs });
      }
    },
    {
      name: "links_get_outgoing",
      description: "Get outgoing links from a file (links it contains to other notes/resources).",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file)
          return textResult(`File not found: ${path}`, true);
        const cache = app.metadataCache.getFileCache(file);
        const links = [];
        if (cache?.links) {
          for (const link of cache.links) {
            const dest = link.link ?? link.original;
            if (dest)
              links.push(dest);
          }
        }
        return jsonResult({ path, links });
      }
    },
    {
      name: "metadata_get",
      description: "Get cached metadata for a file (frontmatter, tags, headings, links).",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"]
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file)
          return textResult(`File not found: ${path}`, true);
        const cache = app.metadataCache.getFileCache(file);
        if (!cache)
          return jsonResult({ path, metadata: null });
        const frontmatter = cache.frontmatter ? { ...cache.frontmatter } : void 0;
        delete frontmatter?.position;
        const tags = (cache.tags ?? []).map((t) => t.tag ?? "").filter(Boolean);
        const headings = (cache.headings ?? []).map((h) => ({ level: h.level, heading: h.heading }));
        return jsonResult({ path, frontmatter, tags, headings });
      }
    },
    {
      name: "search",
      description: "Search the vault with a simple query (Obsidian simple search). Returns matching file paths and optional context snippets.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query (simple search syntax)." },
          contextLength: { type: "number", description: "Characters of context around each match (default 80)." }
        },
        required: ["query"]
      },
      handler: async (args) => {
        const query = String(args.query ?? "").trim();
        const contextLength = Math.min(500, Math.max(0, Number(args.contextLength) || 80));
        if (!query)
          return textResult("query is required", true);
        let searchFn;
        try {
          searchFn = (0, import_obsidian.prepareSimpleSearch)(query);
        } catch (e) {
          return textResult(`Invalid search: ${e.message}`, true);
        }
        const results = [];
        for (const file of app.vault.getMarkdownFiles()) {
          const content = await app.vault.cachedRead(file);
          const text = file.basename + "\n\n" + content;
          const offset = file.basename.length + 2;
          const result = searchFn(text);
          if (!result)
            continue;
          const matches = [];
          for (const [s, e] of result.matches) {
            const start = s >= offset ? s - offset : 0;
            const end = e >= offset ? e - offset : content.length;
            const contextStart = Math.max(0, start - contextLength);
            const contextEnd = Math.min(content.length, end + contextLength);
            matches.push({ start, end, context: content.slice(contextStart, contextEnd) });
          }
          results.push({ path: file.path, score: result.score, matches });
        }
        results.sort((a, b) => b.score > a.score ? 1 : -1);
        return jsonResult(results.slice(0, 50));
      }
    },
    {
      name: "active_file_get",
      description: "Get the path and content of the currently active file in the editor (if any).",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => {
        const file = app.workspace.getActiveFile();
        if (!file)
          return jsonResult({ path: null, content: null });
        const content = await app.vault.cachedRead(file);
        return jsonResult({ path: file.path, content });
      }
    },
    {
      name: "commands_list",
      description: "List all available Obsidian command IDs and names.",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => {
        const list = Object.entries(app.commands?.commands ?? {}).map(([id, cmd]) => ({
          id,
          name: cmd.name
        }));
        return jsonResult(list);
      }
    },
    {
      name: "command_execute",
      description: "Execute an Obsidian command by ID.",
      inputSchema: {
        type: "object",
        properties: { commandId: { type: "string", description: "Command ID from commands_list." } },
        required: ["commandId"]
      },
      handler: async (args) => {
        const commandId = String(args.commandId ?? "").trim();
        const cmd = app.commands?.commands?.[commandId];
        if (!cmd)
          return textResult(`Unknown command: ${commandId}`, true);
        try {
          app.commands.executeCommandById(commandId);
          return textResult(`Executed: ${commandId}`);
        } catch (e) {
          return textResult(e.message, true);
        }
      }
    }
  ];
}

// src/main.ts
var DEFAULT_PORT = 27124;
var MCP_PROTOCOL_VERSION = "2024-11-05";
var DEFAULT_SETTINGS = {
  enabled: false,
  port: DEFAULT_PORT,
  requireApiKey: false,
  apiKey: ""
};
var ObsidianMCPServerPlugin = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    this.server = null;
    this.settings = { ...DEFAULT_SETTINGS };
  }
  async onload() {
    await this.loadSettings();
    this.addSettingTab(new ObsidianMCPSettingTab(this.app, this));
    if (this.settings.enabled) {
      await this.startServer();
    } else {
      console.log("[Obsidian MCP] Plugin loaded; MCP service is disabled in settings.");
    }
  }
  onunload() {
    if (this.server) {
      this.server.stop();
      this.server = null;
    }
  }
  async loadSettings() {
    const data = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
  }
  async saveSettings() {
    await this.saveData(this.settings);
  }
  async startServer() {
    if (this.server) {
      this.server.stop();
      this.server = null;
    }
    const port = this.settings.port || DEFAULT_PORT;
    const tools = createTools(this.app);
    this.server = new MCPServer({
      port,
      tools,
      protocolVersion: MCP_PROTOCOL_VERSION,
      serverName: "obsidian-mcp",
      serverVersion: this.manifest.version,
      requireApiKey: this.settings.requireApiKey,
      apiKey: this.settings.apiKey || void 0
    });
    try {
      await this.server.start();
      console.log(`[Obsidian MCP] Server listening on http://127.0.0.1:${port}`);
      new import_obsidian2.Notice(
        `Obsidian MCP service running on port ${port}. Add to Cursor: "url": "http://127.0.0.1:${port}/sse"`
      );
    } catch (e) {
      console.error("[Obsidian MCP] Failed to start server:", e);
      new import_obsidian2.Notice(`MCP server failed to start: ${e.message}`);
      this.server = null;
    }
  }
  stopServer() {
    if (this.server) {
      this.server.stop();
      this.server = null;
      console.log("[Obsidian MCP] Server stopped.");
      new import_obsidian2.Notice("Obsidian MCP service stopped.");
    }
  }
};
var ObsidianMCPSettingTab = class extends import_obsidian2.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Obsidian MCP Service" });
    new import_obsidian2.Setting(containerEl).setName("Enable MCP service").setDesc(
      "Start or stop the local HTTP/SSE MCP server. Turning the plugin on does not start the service until this is enabled."
    ).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.enabled).onChange(async (value) => {
        this.plugin.settings.enabled = value;
        await this.plugin.saveSettings();
        if (value) {
          await this.plugin.startServer();
        } else {
          this.plugin.stopServer();
        }
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Port").setDesc(
      "TCP port to listen on. Changing this requires restarting the service (toggle it off and on) or restarting Obsidian."
    ).addText(
      (text) => text.setPlaceholder(DEFAULT_PORT.toString()).setValue(String(this.plugin.settings.port || DEFAULT_PORT)).onChange(async (value) => {
        const parsed = Number(value);
        if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 65535) {
          new import_obsidian2.Notice("Port must be a number between 1 and 65535.");
          return;
        }
        this.plugin.settings.port = parsed;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("Require API key").setDesc(
      "If enabled, clients must provide the API key via Authorization header (Bearer) or ?apiKey= query parameter."
    ).addToggle(
      (toggle) => toggle.setValue(this.plugin.settings.requireApiKey).onChange(async (value) => {
        this.plugin.settings.requireApiKey = value;
        await this.plugin.saveSettings();
      })
    );
    new import_obsidian2.Setting(containerEl).setName("API key").setDesc(
      "Shared secret for MCP clients. Store it in Cursor\u2019s MCP config and/or pass as ?apiKey=<value> in the URL."
    ).addText(
      (text) => text.setPlaceholder("not set").setValue(this.plugin.settings.apiKey || "").onChange(async (value) => {
        this.plugin.settings.apiKey = value.trim();
        await this.plugin.saveSettings();
      })
    ).addButton(
      (button) => button.setButtonText("Generate").setCta().onClick(async () => {
        const array = new Uint8Array(16);
        (window.crypto || window.crypto).getRandomValues(array);
        const key = Array.from(array).map((b) => b.toString(16).padStart(2, "0")).join("");
        this.plugin.settings.apiKey = key;
        await this.plugin.saveSettings();
        this.display();
        new import_obsidian2.Notice("Generated new API key.");
      })
    );
  }
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsic3JjL21haW4udHMiLCAic3JjL21jcC1zZXJ2ZXIudHMiLCAic3JjL3Rvb2xzLnRzIl0sCiAgInNvdXJjZXNDb250ZW50IjogWyJpbXBvcnQgeyBQbHVnaW4sIE5vdGljZSwgUGx1Z2luU2V0dGluZ1RhYiwgQXBwLCBTZXR0aW5nIH0gZnJvbSBcIm9ic2lkaWFuXCI7XG5pbXBvcnQgeyBNQ1BTZXJ2ZXIgfSBmcm9tIFwiLi9tY3Atc2VydmVyXCI7XG5pbXBvcnQgeyBjcmVhdGVUb29scyB9IGZyb20gXCIuL3Rvb2xzXCI7XG5cbmNvbnN0IERFRkFVTFRfUE9SVCA9IDI3MTI0O1xuY29uc3QgTUNQX1BST1RPQ09MX1ZFUlNJT04gPSBcIjIwMjQtMTEtMDVcIjtcblxuaW50ZXJmYWNlIE9ic2lkaWFuTUNQU2V0dGluZ3Mge1xuICAvKipcbiAgICogV2hldGhlciB0aGUgSFRUUC9TU0UgTUNQIHNlcnZlciBzaG91bGQgYmUgcnVubmluZy5cbiAgICogVHVybmluZyB0aGUgcGx1Z2luIG9uIGRvZXMgTk9UIHN0YXJ0IHRoZSBzZXJ2ZXI7IHRoaXMgbXVzdCBiZSBlbmFibGVkIGV4cGxpY2l0bHkuXG4gICAqL1xuICBlbmFibGVkOiBib29sZWFuO1xuICBwb3J0OiBudW1iZXI7XG4gIHJlcXVpcmVBcGlLZXk6IGJvb2xlYW47XG4gIGFwaUtleTogc3RyaW5nO1xufVxuXG5jb25zdCBERUZBVUxUX1NFVFRJTkdTOiBPYnNpZGlhbk1DUFNldHRpbmdzID0ge1xuICBlbmFibGVkOiBmYWxzZSxcbiAgcG9ydDogREVGQVVMVF9QT1JULFxuICByZXF1aXJlQXBpS2V5OiBmYWxzZSxcbiAgYXBpS2V5OiBcIlwiLFxufTtcblxuZXhwb3J0IGRlZmF1bHQgY2xhc3MgT2JzaWRpYW5NQ1BTZXJ2ZXJQbHVnaW4gZXh0ZW5kcyBQbHVnaW4ge1xuICBwcml2YXRlIHNlcnZlcjogTUNQU2VydmVyIHwgbnVsbCA9IG51bGw7XG4gIHNldHRpbmdzOiBPYnNpZGlhbk1DUFNldHRpbmdzID0geyAuLi5ERUZBVUxUX1NFVFRJTkdTIH07XG5cbiAgYXN5bmMgb25sb2FkKCkge1xuICAgIGF3YWl0IHRoaXMubG9hZFNldHRpbmdzKCk7XG4gICAgdGhpcy5hZGRTZXR0aW5nVGFiKG5ldyBPYnNpZGlhbk1DUFNldHRpbmdUYWIodGhpcy5hcHAsIHRoaXMpKTtcblxuICAgIGlmICh0aGlzLnNldHRpbmdzLmVuYWJsZWQpIHtcbiAgICAgIGF3YWl0IHRoaXMuc3RhcnRTZXJ2ZXIoKTtcbiAgICB9IGVsc2Uge1xuICAgICAgY29uc29sZS5sb2coXCJbT2JzaWRpYW4gTUNQXSBQbHVnaW4gbG9hZGVkOyBNQ1Agc2VydmljZSBpcyBkaXNhYmxlZCBpbiBzZXR0aW5ncy5cIik7XG4gICAgfVxuICB9XG5cbiAgb251bmxvYWQoKSB7XG4gICAgaWYgKHRoaXMuc2VydmVyKSB7XG4gICAgICB0aGlzLnNlcnZlci5zdG9wKCk7XG4gICAgICB0aGlzLnNlcnZlciA9IG51bGw7XG4gICAgfVxuICB9XG5cbiAgYXN5bmMgbG9hZFNldHRpbmdzKCkge1xuICAgIGNvbnN0IGRhdGEgPSBhd2FpdCB0aGlzLmxvYWREYXRhKCk7XG4gICAgdGhpcy5zZXR0aW5ncyA9IE9iamVjdC5hc3NpZ24oe30sIERFRkFVTFRfU0VUVElOR1MsIGRhdGEpO1xuICB9XG5cbiAgYXN5bmMgc2F2ZVNldHRpbmdzKCkge1xuICAgIGF3YWl0IHRoaXMuc2F2ZURhdGEodGhpcy5zZXR0aW5ncyk7XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIHN0YXJ0U2VydmVyKCkge1xuICAgIGlmICh0aGlzLnNlcnZlcikge1xuICAgICAgdGhpcy5zZXJ2ZXIuc3RvcCgpO1xuICAgICAgdGhpcy5zZXJ2ZXIgPSBudWxsO1xuICAgIH1cblxuICAgIGNvbnN0IHBvcnQgPSB0aGlzLnNldHRpbmdzLnBvcnQgfHwgREVGQVVMVF9QT1JUO1xuICAgIGNvbnN0IHRvb2xzID0gY3JlYXRlVG9vbHModGhpcy5hcHApO1xuICAgIHRoaXMuc2VydmVyID0gbmV3IE1DUFNlcnZlcih7XG4gICAgICBwb3J0LFxuICAgICAgdG9vbHMsXG4gICAgICBwcm90b2NvbFZlcnNpb246IE1DUF9QUk9UT0NPTF9WRVJTSU9OLFxuICAgICAgc2VydmVyTmFtZTogXCJvYnNpZGlhbi1tY3BcIixcbiAgICAgIHNlcnZlclZlcnNpb246IHRoaXMubWFuaWZlc3QudmVyc2lvbixcbiAgICAgIHJlcXVpcmVBcGlLZXk6IHRoaXMuc2V0dGluZ3MucmVxdWlyZUFwaUtleSxcbiAgICAgIGFwaUtleTogdGhpcy5zZXR0aW5ncy5hcGlLZXkgfHwgdW5kZWZpbmVkLFxuICAgIH0pO1xuICAgIHRyeSB7XG4gICAgICBhd2FpdCB0aGlzLnNlcnZlci5zdGFydCgpO1xuICAgICAgY29uc29sZS5sb2coYFtPYnNpZGlhbiBNQ1BdIFNlcnZlciBsaXN0ZW5pbmcgb24gaHR0cDovLzEyNy4wLjAuMToke3BvcnR9YCk7XG4gICAgICBuZXcgTm90aWNlKFxuICAgICAgICBgT2JzaWRpYW4gTUNQIHNlcnZpY2UgcnVubmluZyBvbiBwb3J0ICR7cG9ydH0uIEFkZCB0byBDdXJzb3I6IFwidXJsXCI6IFwiaHR0cDovLzEyNy4wLjAuMToke3BvcnR9L3NzZVwiYCxcbiAgICAgICk7XG4gICAgfSBjYXRjaCAoZSkge1xuICAgICAgY29uc29sZS5lcnJvcihcIltPYnNpZGlhbiBNQ1BdIEZhaWxlZCB0byBzdGFydCBzZXJ2ZXI6XCIsIGUpO1xuICAgICAgbmV3IE5vdGljZShgTUNQIHNlcnZlciBmYWlsZWQgdG8gc3RhcnQ6ICR7KGUgYXMgRXJyb3IpLm1lc3NhZ2V9YCk7XG4gICAgICB0aGlzLnNlcnZlciA9IG51bGw7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBzdG9wU2VydmVyKCkge1xuICAgIGlmICh0aGlzLnNlcnZlcikge1xuICAgICAgdGhpcy5zZXJ2ZXIuc3RvcCgpO1xuICAgICAgdGhpcy5zZXJ2ZXIgPSBudWxsO1xuICAgICAgY29uc29sZS5sb2coXCJbT2JzaWRpYW4gTUNQXSBTZXJ2ZXIgc3RvcHBlZC5cIik7XG4gICAgICBuZXcgTm90aWNlKFwiT2JzaWRpYW4gTUNQIHNlcnZpY2Ugc3RvcHBlZC5cIik7XG4gICAgfVxuICB9XG59XG5cbmNsYXNzIE9ic2lkaWFuTUNQU2V0dGluZ1RhYiBleHRlbmRzIFBsdWdpblNldHRpbmdUYWIge1xuICBwbHVnaW46IE9ic2lkaWFuTUNQU2VydmVyUGx1Z2luO1xuXG4gIGNvbnN0cnVjdG9yKGFwcDogQXBwLCBwbHVnaW46IE9ic2lkaWFuTUNQU2VydmVyUGx1Z2luKSB7XG4gICAgc3VwZXIoYXBwLCBwbHVnaW4pO1xuICAgIHRoaXMucGx1Z2luID0gcGx1Z2luO1xuICB9XG5cbiAgZGlzcGxheSgpOiB2b2lkIHtcbiAgICBjb25zdCB7IGNvbnRhaW5lckVsIH0gPSB0aGlzO1xuICAgIGNvbnRhaW5lckVsLmVtcHR5KCk7XG5cbiAgICBjb250YWluZXJFbC5jcmVhdGVFbChcImgyXCIsIHsgdGV4dDogXCJPYnNpZGlhbiBNQ1AgU2VydmljZVwiIH0pO1xuXG4gICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAuc2V0TmFtZShcIkVuYWJsZSBNQ1Agc2VydmljZVwiKVxuICAgICAgLnNldERlc2MoXG4gICAgICAgIFwiU3RhcnQgb3Igc3RvcCB0aGUgbG9jYWwgSFRUUC9TU0UgTUNQIHNlcnZlci4gVHVybmluZyB0aGUgcGx1Z2luIG9uIGRvZXMgbm90IHN0YXJ0IHRoZSBzZXJ2aWNlIHVudGlsIHRoaXMgaXMgZW5hYmxlZC5cIixcbiAgICAgIClcbiAgICAgIC5hZGRUb2dnbGUoKHRvZ2dsZSkgPT5cbiAgICAgICAgdG9nZ2xlLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLmVuYWJsZWQpLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLmVuYWJsZWQgPSB2YWx1ZTtcbiAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgICBpZiAodmFsdWUpIHtcbiAgICAgICAgICAgIGF3YWl0IHRoaXMucGx1Z2luLnN0YXJ0U2VydmVyKCk7XG4gICAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICAgIHRoaXMucGx1Z2luLnN0b3BTZXJ2ZXIoKTtcbiAgICAgICAgICB9XG4gICAgICAgIH0pLFxuICAgICAgKTtcblxuICAgIG5ldyBTZXR0aW5nKGNvbnRhaW5lckVsKVxuICAgICAgLnNldE5hbWUoXCJQb3J0XCIpXG4gICAgICAuc2V0RGVzYyhcbiAgICAgICAgXCJUQ1AgcG9ydCB0byBsaXN0ZW4gb24uIENoYW5naW5nIHRoaXMgcmVxdWlyZXMgcmVzdGFydGluZyB0aGUgc2VydmljZSAodG9nZ2xlIGl0IG9mZiBhbmQgb24pIG9yIHJlc3RhcnRpbmcgT2JzaWRpYW4uXCIsXG4gICAgICApXG4gICAgICAuYWRkVGV4dCgodGV4dCkgPT5cbiAgICAgICAgdGV4dFxuICAgICAgICAgIC5zZXRQbGFjZWhvbGRlcihERUZBVUxUX1BPUlQudG9TdHJpbmcoKSlcbiAgICAgICAgICAuc2V0VmFsdWUoU3RyaW5nKHRoaXMucGx1Z2luLnNldHRpbmdzLnBvcnQgfHwgREVGQVVMVF9QT1JUKSlcbiAgICAgICAgICAub25DaGFuZ2UoYXN5bmMgKHZhbHVlKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBwYXJzZWQgPSBOdW1iZXIodmFsdWUpO1xuICAgICAgICAgICAgaWYgKCFOdW1iZXIuaXNGaW5pdGUocGFyc2VkKSB8fCBwYXJzZWQgPD0gMCB8fCBwYXJzZWQgPiA2NTUzNSkge1xuICAgICAgICAgICAgICBuZXcgTm90aWNlKFwiUG9ydCBtdXN0IGJlIGEgbnVtYmVyIGJldHdlZW4gMSBhbmQgNjU1MzUuXCIpO1xuICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICB9XG4gICAgICAgICAgICB0aGlzLnBsdWdpbi5zZXR0aW5ncy5wb3J0ID0gcGFyc2VkO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgfSksXG4gICAgICApO1xuXG4gICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAuc2V0TmFtZShcIlJlcXVpcmUgQVBJIGtleVwiKVxuICAgICAgLnNldERlc2MoXG4gICAgICAgIFwiSWYgZW5hYmxlZCwgY2xpZW50cyBtdXN0IHByb3ZpZGUgdGhlIEFQSSBrZXkgdmlhIEF1dGhvcml6YXRpb24gaGVhZGVyIChCZWFyZXIpIG9yID9hcGlLZXk9IHF1ZXJ5IHBhcmFtZXRlci5cIixcbiAgICAgIClcbiAgICAgIC5hZGRUb2dnbGUoKHRvZ2dsZSkgPT5cbiAgICAgICAgdG9nZ2xlLnNldFZhbHVlKHRoaXMucGx1Z2luLnNldHRpbmdzLnJlcXVpcmVBcGlLZXkpLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgIHRoaXMucGx1Z2luLnNldHRpbmdzLnJlcXVpcmVBcGlLZXkgPSB2YWx1ZTtcbiAgICAgICAgICBhd2FpdCB0aGlzLnBsdWdpbi5zYXZlU2V0dGluZ3MoKTtcbiAgICAgICAgfSksXG4gICAgICApO1xuXG4gICAgbmV3IFNldHRpbmcoY29udGFpbmVyRWwpXG4gICAgICAuc2V0TmFtZShcIkFQSSBrZXlcIilcbiAgICAgIC5zZXREZXNjKFxuICAgICAgICBcIlNoYXJlZCBzZWNyZXQgZm9yIE1DUCBjbGllbnRzLiBTdG9yZSBpdCBpbiBDdXJzb3JcdTIwMTlzIE1DUCBjb25maWcgYW5kL29yIHBhc3MgYXMgP2FwaUtleT08dmFsdWU+IGluIHRoZSBVUkwuXCIsXG4gICAgICApXG4gICAgICAuYWRkVGV4dCgodGV4dCkgPT5cbiAgICAgICAgdGV4dFxuICAgICAgICAgIC5zZXRQbGFjZWhvbGRlcihcIm5vdCBzZXRcIilcbiAgICAgICAgICAuc2V0VmFsdWUodGhpcy5wbHVnaW4uc2V0dGluZ3MuYXBpS2V5IHx8IFwiXCIpXG4gICAgICAgICAgLm9uQ2hhbmdlKGFzeW5jICh2YWx1ZSkgPT4ge1xuICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuYXBpS2V5ID0gdmFsdWUudHJpbSgpO1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgfSksXG4gICAgICApXG4gICAgICAuYWRkQnV0dG9uKChidXR0b24pID0+XG4gICAgICAgIGJ1dHRvblxuICAgICAgICAgIC5zZXRCdXR0b25UZXh0KFwiR2VuZXJhdGVcIilcbiAgICAgICAgICAuc2V0Q3RhKClcbiAgICAgICAgICAub25DbGljayhhc3luYyAoKSA9PiB7XG4gICAgICAgICAgICBjb25zdCBhcnJheSA9IG5ldyBVaW50OEFycmF5KDE2KTtcbiAgICAgICAgICAgICh3aW5kb3cuY3J5cHRvIHx8ICh3aW5kb3cgYXMgYW55KS5jcnlwdG8pLmdldFJhbmRvbVZhbHVlcyhhcnJheSk7XG4gICAgICAgICAgICBjb25zdCBrZXkgPSBBcnJheS5mcm9tKGFycmF5KVxuICAgICAgICAgICAgICAubWFwKChiKSA9PiBiLnRvU3RyaW5nKDE2KS5wYWRTdGFydCgyLCBcIjBcIikpXG4gICAgICAgICAgICAgIC5qb2luKFwiXCIpO1xuICAgICAgICAgICAgdGhpcy5wbHVnaW4uc2V0dGluZ3MuYXBpS2V5ID0ga2V5O1xuICAgICAgICAgICAgYXdhaXQgdGhpcy5wbHVnaW4uc2F2ZVNldHRpbmdzKCk7XG4gICAgICAgICAgICB0aGlzLmRpc3BsYXkoKTtcbiAgICAgICAgICAgIG5ldyBOb3RpY2UoXCJHZW5lcmF0ZWQgbmV3IEFQSSBrZXkuXCIpO1xuICAgICAgICAgIH0pLFxuICAgICAgKTtcbiAgfVxufVxuIiwgImltcG9ydCBodHRwIGZyb20gXCJodHRwXCI7XG5pbXBvcnQgdXJsIGZyb20gXCJ1cmxcIjtcblxuY29uc3QgQUxMT1dFRF9PUklHSU5TID0gW1xuICBcImh0dHA6Ly9sb2NhbGhvc3RcIixcbiAgXCJodHRwOi8vMTI3LjAuMC4xXCIsXG4gIFwiY3Vyc29yOi8vXCIsXG4gIFwidnNjb2RlOi8vXCIsXG5dO1xuXG5mdW5jdGlvbiBpc0FsbG93ZWRPcmlnaW4ob3JpZ2luOiBzdHJpbmcgfCB1bmRlZmluZWQpOiBib29sZWFuIHtcbiAgaWYgKCFvcmlnaW4pIHJldHVybiB0cnVlO1xuICByZXR1cm4gQUxMT1dFRF9PUklHSU5TLnNvbWUoXG4gICAgKGFsbG93ZWQpID0+IG9yaWdpbiA9PT0gYWxsb3dlZCB8fCBvcmlnaW4uc3RhcnRzV2l0aChhbGxvd2VkICsgXCI6XCIpXG4gICk7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgTUNQU2VydmVyT3B0aW9ucyB7XG4gIHBvcnQ6IG51bWJlcjtcbiAgcHJvdG9jb2xWZXJzaW9uOiBzdHJpbmc7XG4gIHNlcnZlck5hbWU6IHN0cmluZztcbiAgc2VydmVyVmVyc2lvbjogc3RyaW5nO1xuICB0b29sczogVG9vbERlZltdO1xuICAvKipcbiAgICogSWYgdHJ1ZSBhbmQgYXBpS2V5IGlzIG5vbi1lbXB0eSwgYWxsIHJlcXVlc3RzIG11c3QgcHJvdmlkZSB0aGUga2V5LlxuICAgKi9cbiAgcmVxdWlyZUFwaUtleT86IGJvb2xlYW47XG4gIC8qKlxuICAgKiBTaGFyZWQgc2VjcmV0IHVzZWQgZm9yIHNpbXBsZSBiZWFyZXIgLyBxdWVyeSBhdXRoLlxuICAgKi9cbiAgYXBpS2V5Pzogc3RyaW5nO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIFRvb2xEZWYge1xuICBuYW1lOiBzdHJpbmc7XG4gIGRlc2NyaXB0aW9uOiBzdHJpbmc7XG4gIGlucHV0U2NoZW1hOiB7XG4gICAgdHlwZTogXCJvYmplY3RcIjtcbiAgICBwcm9wZXJ0aWVzPzogUmVjb3JkPHN0cmluZywgeyB0eXBlOiBzdHJpbmc7IGRlc2NyaXB0aW9uPzogc3RyaW5nIH0+O1xuICAgIHJlcXVpcmVkPzogc3RyaW5nW107XG4gIH07XG59XG5cbmV4cG9ydCB0eXBlIFRvb2xIYW5kbGVyID0gKFxuICBhcmdzOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPlxuKSA9PiBQcm9taXNlPHsgY29udGVudDogQXJyYXk8eyB0eXBlOiBcInRleHRcIjsgdGV4dDogc3RyaW5nIH0+OyBpc0Vycm9yPzogYm9vbGVhbiB9PjtcblxuZXhwb3J0IGludGVyZmFjZSBUb29sRGVmV2l0aEhhbmRsZXIgZXh0ZW5kcyBUb29sRGVmIHtcbiAgaGFuZGxlcjogVG9vbEhhbmRsZXI7XG59XG5cbmV4cG9ydCBjbGFzcyBNQ1BTZXJ2ZXIge1xuICBwcml2YXRlIHNlcnZlcjogaHR0cC5TZXJ2ZXIgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBvcHRpb25zOiBNQ1BTZXJ2ZXJPcHRpb25zICYgeyB0b29sczogVG9vbERlZldpdGhIYW5kbGVyW10gfTtcbiAgcHJpdmF0ZSBzc2VDbGllbnRzOiBTZXQ8aHR0cC5TZXJ2ZXJSZXNwb25zZT4gPSBuZXcgU2V0KCk7XG5cbiAgY29uc3RydWN0b3Iob3B0aW9uczogTUNQU2VydmVyT3B0aW9ucyAmIHsgdG9vbHM6IFRvb2xEZWZXaXRoSGFuZGxlcltdIH0pIHtcbiAgICB0aGlzLm9wdGlvbnMgPSBvcHRpb25zO1xuICB9XG5cbiAgYXN5bmMgc3RhcnQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgcmV0dXJuIG5ldyBQcm9taXNlKChyZXNvbHZlLCByZWplY3QpID0+IHtcbiAgICAgIHRoaXMuc2VydmVyID0gaHR0cC5jcmVhdGVTZXJ2ZXIoKHJlcSwgcmVzKSA9PiB0aGlzLmhhbmRsZVJlcXVlc3QocmVxLCByZXMpKTtcbiAgICAgIHRoaXMuc2VydmVyLmxpc3Rlbih0aGlzLm9wdGlvbnMucG9ydCwgXCIxMjcuMC4wLjFcIiwgKCkgPT4ge1xuICAgICAgICByZXNvbHZlKCk7XG4gICAgICB9KTtcbiAgICAgIHRoaXMuc2VydmVyLm9uKFwiZXJyb3JcIiwgcmVqZWN0KTtcbiAgICB9KTtcbiAgfVxuXG4gIHN0b3AoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuc2VydmVyKSB7XG4gICAgICB0aGlzLnNzZUNsaWVudHMuZm9yRWFjaCgocmVzKSA9PiB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgcmVzLmVuZCgpO1xuICAgICAgICB9IGNhdGNoIChfKSB7fVxuICAgICAgfSk7XG4gICAgICB0aGlzLnNzZUNsaWVudHMuY2xlYXIoKTtcbiAgICAgIHRoaXMuc2VydmVyLmNsb3NlKCk7XG4gICAgICB0aGlzLnNlcnZlciA9IG51bGw7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBzZW5kU1NFKHJlczogaHR0cC5TZXJ2ZXJSZXNwb25zZSwgZXZlbnQ6IHN0cmluZywgZGF0YTogc3RyaW5nKTogdm9pZCB7XG4gICAgcmVzLndyaXRlKGBldmVudDogJHtldmVudH1cXG5gKTtcbiAgICByZXMud3JpdGUoYGRhdGE6ICR7ZGF0YX1cXG5cXG5gKTtcbiAgfVxuXG4gIHByaXZhdGUgaGFuZGxlUmVxdWVzdChyZXE6IGh0dHAuSW5jb21pbmdNZXNzYWdlLCByZXM6IGh0dHAuU2VydmVyUmVzcG9uc2UpOiB2b2lkIHtcbiAgICBjb25zdCBwYXJzZWQgPSB1cmwucGFyc2UocmVxLnVybCA/PyBcIlwiLCB0cnVlKTtcbiAgICBjb25zdCBwYXRobmFtZSA9IHBhcnNlZC5wYXRobmFtZSA/PyBcIlwiO1xuICAgIGNvbnN0IG1ldGhvZCA9IHJlcS5tZXRob2QgPz8gXCJHRVRcIjtcblxuICAgIGNvbnN0IG9yaWdpbiA9IHJlcS5oZWFkZXJzLm9yaWdpbjtcbiAgICBpZiAoIWlzQWxsb3dlZE9yaWdpbihvcmlnaW4pKSB7XG4gICAgICByZXMud3JpdGVIZWFkKDQwMywgeyBcIkNvbnRlbnQtVHlwZVwiOiBcInRleHQvcGxhaW5cIiB9KTtcbiAgICAgIHJlcy5lbmQoXCJGb3JiaWRkZW46IG9yaWdpbiBub3QgYWxsb3dlZFwiKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBpZiAoIXRoaXMuaXNBdXRob3JpemVkKHJlcSwgcGFyc2VkKSkge1xuICAgICAgcmVzLndyaXRlSGVhZCg0MDEsIHsgXCJDb250ZW50LVR5cGVcIjogXCJ0ZXh0L3BsYWluXCIgfSk7XG4gICAgICByZXMuZW5kKFwiVW5hdXRob3JpemVkXCIpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGlmIChtZXRob2QgPT09IFwiR0VUXCIgJiYgcGF0aG5hbWUgPT09IFwiL3NzZVwiKSB7XG4gICAgICB0aGlzLmhhbmRsZVNTRShyZXEsIHJlcyk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgLy8gRm9yIGNvbXBhdGliaWxpdHkgd2l0aCBib3RoIGxlZ2FjeSBTU0UgYW5kIG5ld2VyIHN0cmVhbWFibGUgSFRUUFxuICAgIC8vIGNsaWVudHMsIGFjY2VwdCBQT1NUcyBvbiBhbnkgcGF0aCBhbmQgcm91dGUgdGhlbSB0byB0aGUgTUNQIGhhbmRsZXIuXG4gICAgaWYgKG1ldGhvZCA9PT0gXCJQT1NUXCIpIHtcbiAgICAgIHRoaXMuaGFuZGxlUG9zdChyZXEsIHJlcyk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgcmVzLndyaXRlSGVhZCg0MDQsIHsgXCJDb250ZW50LVR5cGVcIjogXCJ0ZXh0L3BsYWluXCIgfSk7XG4gICAgcmVzLmVuZChcIk5vdCBmb3VuZFwiKTtcbiAgfVxuXG4gIHByaXZhdGUgaXNBdXRob3JpemVkKHJlcTogaHR0cC5JbmNvbWluZ01lc3NhZ2UsIHBhcnNlZDogdXJsLlVybFdpdGhQYXJzZWRRdWVyeSk6IGJvb2xlYW4ge1xuICAgIGlmICghdGhpcy5vcHRpb25zLnJlcXVpcmVBcGlLZXkgfHwgIXRoaXMub3B0aW9ucy5hcGlLZXkpIHtcbiAgICAgIHJldHVybiB0cnVlO1xuICAgIH1cblxuICAgIGNvbnN0IGV4cGVjdGVkID0gdGhpcy5vcHRpb25zLmFwaUtleTtcbiAgICBjb25zdCBhdXRoID0gcmVxLmhlYWRlcnNbXCJhdXRob3JpemF0aW9uXCJdO1xuICAgIGlmIChhdXRoICYmIGF1dGggPT09IGBCZWFyZXIgJHtleHBlY3RlZH1gKSByZXR1cm4gdHJ1ZTtcblxuICAgIGNvbnN0IHEgPSBwYXJzZWQucXVlcnkgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gICAgY29uc3QgZnJvbVF1ZXJ5ID1cbiAgICAgIChxW1wiYXBpS2V5XCJdIGFzIHN0cmluZyB8IHVuZGVmaW5lZCkgfHxcbiAgICAgIChxW1wiYXBpX2tleVwiXSBhcyBzdHJpbmcgfCB1bmRlZmluZWQpIHx8XG4gICAgICAocVtcImFwaWtleVwiXSBhcyBzdHJpbmcgfCB1bmRlZmluZWQpO1xuICAgIGlmIChmcm9tUXVlcnkgJiYgZnJvbVF1ZXJ5ID09PSBleHBlY3RlZCkgcmV0dXJuIHRydWU7XG5cbiAgICByZXR1cm4gZmFsc2U7XG4gIH1cblxuICBwcml2YXRlIGhhbmRsZVNTRShyZXE6IGh0dHAuSW5jb21pbmdNZXNzYWdlLCByZXM6IGh0dHAuU2VydmVyUmVzcG9uc2UpOiB2b2lkIHtcbiAgICByZXMud3JpdGVIZWFkKDIwMCwge1xuICAgICAgXCJDb250ZW50LVR5cGVcIjogXCJ0ZXh0L2V2ZW50LXN0cmVhbVwiLFxuICAgICAgXCJDYWNoZS1Db250cm9sXCI6IFwibm8tY2FjaGVcIixcbiAgICAgIENvbm5lY3Rpb246IFwia2VlcC1hbGl2ZVwiLFxuICAgIH0pO1xuICAgIHRoaXMuc3NlQ2xpZW50cy5hZGQocmVzKTtcbiAgICByZXEub24oXCJjbG9zZVwiLCAoKSA9PiB0aGlzLnNzZUNsaWVudHMuZGVsZXRlKHJlcykpO1xuXG4gICAgLy8gUHJlc2VydmUgYW55IHF1ZXJ5IHN0cmluZyAoZS5nLiA/YXBpS2V5PS4uLikgd2hlbiBhZHZlcnRpc2luZyB0aGVcbiAgICAvLyBQT1NUIGVuZHBvaW50IHNvIHRoYXQgY2xpZW50cyB0aGF0IGluY2x1ZGUgc2VjcmV0cyBpbiB0aGUgVVJMXG4gICAgLy8gY29udGludWUgdG8gYmUgYXV0aG9yaXplZCBvbiBzdWJzZXF1ZW50IFBPU1RzLlxuICAgIGNvbnN0IHBhcnNlZCA9IHVybC5wYXJzZShyZXEudXJsID8/IFwiXCIsIGZhbHNlKTtcbiAgICBjb25zdCBzZWFyY2ggPSBwYXJzZWQuc2VhcmNoID8/IFwiXCI7XG4gICAgY29uc3QgYmFzZVVybCA9IGBodHRwOi8vMTI3LjAuMC4xOiR7dGhpcy5vcHRpb25zLnBvcnR9YDtcbiAgICB0aGlzLnNlbmRTU0UocmVzLCBcImVuZHBvaW50XCIsIEpTT04uc3RyaW5naWZ5KGAke2Jhc2VVcmx9L21lc3NhZ2Uke3NlYXJjaH1gKSk7XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIGhhbmRsZVBvc3QocmVxOiBodHRwLkluY29taW5nTWVzc2FnZSwgcmVzOiBodHRwLlNlcnZlclJlc3BvbnNlKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgbGV0IGJvZHkgPSBcIlwiO1xuICAgIGZvciBhd2FpdCAoY29uc3QgY2h1bmsgb2YgcmVxKSB7XG4gICAgICBib2R5ICs9IGNodW5rO1xuICAgIH1cbiAgICBsZXQgbXNnOiB7IGpzb25ycGM/OiBzdHJpbmc7IGlkPzogbnVtYmVyIHwgc3RyaW5nOyBtZXRob2Q/OiBzdHJpbmc7IHBhcmFtcz86IHVua25vd24gfTtcbiAgICB0cnkge1xuICAgICAgbXNnID0gSlNPTi5wYXJzZShib2R5KTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHJlcy53cml0ZUhlYWQoNDAwLCB7IFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0pO1xuICAgICAgcmVzLmVuZChKU09OLnN0cmluZ2lmeSh7IGpzb25ycGM6IFwiMi4wXCIsIGVycm9yOiB7IGNvZGU6IC0zMjcwMCwgbWVzc2FnZTogXCJQYXJzZSBlcnJvclwiIH0gfSkpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGlmIChtc2cuanNvbnJwYyAhPT0gXCIyLjBcIikge1xuICAgICAgcmVzLndyaXRlSGVhZCgyMDAsIHsgXCJDb250ZW50LVR5cGVcIjogXCJhcHBsaWNhdGlvbi9qc29uXCIgfSk7XG4gICAgICByZXMuZW5kKFxuICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAganNvbnJwYzogXCIyLjBcIixcbiAgICAgICAgICBpZDogbXNnLmlkLFxuICAgICAgICAgIGVycm9yOiB7IGNvZGU6IC0zMjYwMCwgbWVzc2FnZTogXCJJbnZhbGlkIFJlcXVlc3RcIiB9LFxuICAgICAgICB9KVxuICAgICAgKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBjb25zdCBpZCA9IG1zZy5pZDtcbiAgICBjb25zdCBtZXRob2QgPSBtc2cubWV0aG9kO1xuICAgIGNvbnN0IHBhcmFtcyA9IChtc2cucGFyYW1zID8/IHt9KSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcblxuICAgIGlmIChtZXRob2QgPT09IFwiaW5pdGlhbGl6ZVwiKSB7XG4gICAgICByZXMud3JpdGVIZWFkKDIwMCwgeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9KTtcbiAgICAgIHJlcy5lbmQoXG4gICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICBqc29ucnBjOiBcIjIuMFwiLFxuICAgICAgICAgIGlkLFxuICAgICAgICAgIHJlc3VsdDoge1xuICAgICAgICAgICAgcHJvdG9jb2xWZXJzaW9uOiB0aGlzLm9wdGlvbnMucHJvdG9jb2xWZXJzaW9uLFxuICAgICAgICAgICAgY2FwYWJpbGl0aWVzOiB7XG4gICAgICAgICAgICAgIHRvb2xzOiB7IGxpc3RDaGFuZ2VkOiB0cnVlIH0sXG4gICAgICAgICAgICB9LFxuICAgICAgICAgICAgc2VydmVySW5mbzoge1xuICAgICAgICAgICAgICBuYW1lOiB0aGlzLm9wdGlvbnMuc2VydmVyTmFtZSxcbiAgICAgICAgICAgICAgdmVyc2lvbjogdGhpcy5vcHRpb25zLnNlcnZlclZlcnNpb24sXG4gICAgICAgICAgICB9LFxuICAgICAgICAgIH0sXG4gICAgICAgIH0pXG4gICAgICApO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGlmIChtZXRob2QgPT09IFwibm90aWZpY2F0aW9ucy9pbml0aWFsaXplZFwiKSB7XG4gICAgICByZXMud3JpdGVIZWFkKDIwMCwgeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9KTtcbiAgICAgIHJlcy5lbmQoXCJcIik7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgaWYgKG1ldGhvZCA9PT0gXCJ0b29scy9saXN0XCIpIHtcbiAgICAgIGNvbnN0IHRvb2xzID0gdGhpcy5vcHRpb25zLnRvb2xzLm1hcCgodCkgPT4gKHtcbiAgICAgICAgbmFtZTogdC5uYW1lLFxuICAgICAgICBkZXNjcmlwdGlvbjogdC5kZXNjcmlwdGlvbixcbiAgICAgICAgaW5wdXRTY2hlbWE6IHQuaW5wdXRTY2hlbWEsXG4gICAgICB9KSk7XG4gICAgICByZXMud3JpdGVIZWFkKDIwMCwgeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9KTtcbiAgICAgIHJlcy5lbmQoXG4gICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICBqc29ucnBjOiBcIjIuMFwiLFxuICAgICAgICAgIGlkLFxuICAgICAgICAgIHJlc3VsdDogeyB0b29scyB9LFxuICAgICAgICB9KVxuICAgICAgKTtcbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICBpZiAobWV0aG9kID09PSBcInRvb2xzL2NhbGxcIikge1xuICAgICAgY29uc3QgbmFtZSA9IHBhcmFtcy5uYW1lIGFzIHN0cmluZztcbiAgICAgIGNvbnN0IGFyZ3MgPSAocGFyYW1zLmFyZ3VtZW50cyBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikgPz8ge307XG4gICAgICBjb25zdCB0b29sID0gdGhpcy5vcHRpb25zLnRvb2xzLmZpbmQoKHQpID0+IHQubmFtZSA9PT0gbmFtZSk7XG4gICAgICBpZiAoIXRvb2wgfHwgIShcImhhbmRsZXJcIiBpbiB0b29sKSkge1xuICAgICAgICByZXMud3JpdGVIZWFkKDIwMCwgeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9KTtcbiAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICBqc29ucnBjOiBcIjIuMFwiLFxuICAgICAgICAgICAgaWQsXG4gICAgICAgICAgICBlcnJvcjogeyBjb2RlOiAtMzI2MDIsIG1lc3NhZ2U6IGBVbmtub3duIHRvb2w6ICR7bmFtZX1gIH0sXG4gICAgICAgICAgfSlcbiAgICAgICAgKTtcbiAgICAgICAgcmV0dXJuO1xuICAgICAgfVxuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgKHRvb2wgYXMgVG9vbERlZldpdGhIYW5kbGVyKS5oYW5kbGVyKGFyZ3MpO1xuICAgICAgICByZXMud3JpdGVIZWFkKDIwMCwgeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9KTtcbiAgICAgICAgcmVzLmVuZChcbiAgICAgICAgICBKU09OLnN0cmluZ2lmeSh7XG4gICAgICAgICAgICBqc29ucnBjOiBcIjIuMFwiLFxuICAgICAgICAgICAgaWQsXG4gICAgICAgICAgICByZXN1bHQ6IHtcbiAgICAgICAgICAgICAgY29udGVudDogcmVzdWx0LmNvbnRlbnQsXG4gICAgICAgICAgICAgIGlzRXJyb3I6IHJlc3VsdC5pc0Vycm9yID8/IGZhbHNlLFxuICAgICAgICAgICAgfSxcbiAgICAgICAgICB9KVxuICAgICAgICApO1xuICAgICAgfSBjYXRjaCAoZXJyKSB7XG4gICAgICAgIHJlcy53cml0ZUhlYWQoMjAwLCB7IFwiQ29udGVudC1UeXBlXCI6IFwiYXBwbGljYXRpb24vanNvblwiIH0pO1xuICAgICAgICByZXMuZW5kKFxuICAgICAgICAgIEpTT04uc3RyaW5naWZ5KHtcbiAgICAgICAgICAgIGpzb25ycGM6IFwiMi4wXCIsXG4gICAgICAgICAgICBpZCxcbiAgICAgICAgICAgIHJlc3VsdDoge1xuICAgICAgICAgICAgICBjb250ZW50OiBbeyB0eXBlOiBcInRleHRcIiBhcyBjb25zdCwgdGV4dDogKGVyciBhcyBFcnJvcikubWVzc2FnZSB9XSxcbiAgICAgICAgICAgICAgaXNFcnJvcjogdHJ1ZSxcbiAgICAgICAgICAgIH0sXG4gICAgICAgICAgfSlcbiAgICAgICAgKTtcbiAgICAgIH1cbiAgICAgIHJldHVybjtcbiAgICB9XG5cbiAgICByZXMud3JpdGVIZWFkKDIwMCwgeyBcIkNvbnRlbnQtVHlwZVwiOiBcImFwcGxpY2F0aW9uL2pzb25cIiB9KTtcbiAgICByZXMuZW5kKFxuICAgICAgSlNPTi5zdHJpbmdpZnkoe1xuICAgICAgICBqc29ucnBjOiBcIjIuMFwiLFxuICAgICAgICBpZCxcbiAgICAgICAgZXJyb3I6IHsgY29kZTogLTMyNjAxLCBtZXNzYWdlOiBgTWV0aG9kIG5vdCBmb3VuZDogJHttZXRob2R9YCB9LFxuICAgICAgfSlcbiAgICApO1xuICB9XG59XG4iLCAiaW1wb3J0IHR5cGUgeyBBcHAgfSBmcm9tIFwib2JzaWRpYW5cIjtcbmltcG9ydCB7IHByZXBhcmVTaW1wbGVTZWFyY2ggfSBmcm9tIFwib2JzaWRpYW5cIjtcbmltcG9ydCB0eXBlIHsgVG9vbERlZldpdGhIYW5kbGVyIH0gZnJvbSBcIi4vbWNwLXNlcnZlclwiO1xuXG5mdW5jdGlvbiB0ZXh0UmVzdWx0KHRleHQ6IHN0cmluZywgaXNFcnJvciA9IGZhbHNlKSB7XG4gIHJldHVybiB7IGNvbnRlbnQ6IFt7IHR5cGU6IFwidGV4dFwiIGFzIGNvbnN0LCB0ZXh0IH1dLCBpc0Vycm9yIH07XG59XG5cbmZ1bmN0aW9uIGpzb25SZXN1bHQob2JqOiB1bmtub3duKSB7XG4gIHJldHVybiB7IGNvbnRlbnQ6IFt7IHR5cGU6IFwidGV4dFwiIGFzIGNvbnN0LCB0ZXh0OiBKU09OLnN0cmluZ2lmeShvYmosIG51bGwsIDIpIH1dIH07XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBjcmVhdGVUb29scyhhcHA6IEFwcCk6IFRvb2xEZWZXaXRoSGFuZGxlcltdIHtcbiAgcmV0dXJuIFtcbiAgICB7XG4gICAgICBuYW1lOiBcInZhdWx0X2dldF9uYW1lXCIsXG4gICAgICBkZXNjcmlwdGlvbjogXCJHZXQgdGhlIG5hbWUgb2YgdGhlIGN1cnJlbnQgdmF1bHQuXCIsXG4gICAgICBpbnB1dFNjaGVtYTogeyB0eXBlOiBcIm9iamVjdFwiLCBwcm9wZXJ0aWVzOiB7fSwgcmVxdWlyZWQ6IFtdIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoKSA9PiBqc29uUmVzdWx0KHsgbmFtZTogYXBwLnZhdWx0LmdldE5hbWUoKSB9KSxcbiAgICB9LFxuICAgIHtcbiAgICAgIG5hbWU6IFwidmF1bHRfbGlzdF9maWxlc1wiLFxuICAgICAgZGVzY3JpcHRpb246IFwiTGlzdCBhbGwgZmlsZSBwYXRocyBpbiB0aGUgdmF1bHQgKHJlY3Vyc2l2ZSkuIE9wdGlvbmFsbHkgZmlsdGVyIGJ5IGZvbGRlciBwYXRoIHByZWZpeC5cIixcbiAgICAgIGlucHV0U2NoZW1hOiB7XG4gICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgIHByb3BlcnRpZXM6IHtcbiAgICAgICAgICBmb2xkZXI6IHtcbiAgICAgICAgICAgIHR5cGU6IFwic3RyaW5nXCIsXG4gICAgICAgICAgICBkZXNjcmlwdGlvbjogXCJPcHRpb25hbCBmb2xkZXIgcGF0aCBwcmVmaXggdG8gZmlsdGVyIGZpbGVzIChlLmcuICdEYWlseScpLlwiLFxuICAgICAgICAgIH0sXG4gICAgICAgIH0sXG4gICAgICAgIHJlcXVpcmVkOiBbXSxcbiAgICAgIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICBsZXQgZmlsZXMgPSBhcHAudmF1bHQuZ2V0RmlsZXMoKTtcbiAgICAgICAgY29uc3QgZm9sZGVyID0gYXJncy5mb2xkZXIgYXMgc3RyaW5nIHwgdW5kZWZpbmVkO1xuICAgICAgICBpZiAoZm9sZGVyKSB7XG4gICAgICAgICAgY29uc3QgcHJlZml4ID0gZm9sZGVyLnRyaW0oKS5lbmRzV2l0aChcIi9cIikgPyBmb2xkZXIudHJpbSgpIDogZm9sZGVyLnRyaW0oKSArIFwiL1wiO1xuICAgICAgICAgIGZpbGVzID0gZmlsZXMuZmlsdGVyKChmKSA9PiBmLnBhdGggPT09IGZvbGRlciB8fCBmLnBhdGguc3RhcnRzV2l0aChwcmVmaXgpKTtcbiAgICAgICAgfVxuICAgICAgICByZXR1cm4ganNvblJlc3VsdChmaWxlcy5tYXAoKGYpID0+IGYucGF0aCkpO1xuICAgICAgfSxcbiAgICB9LFxuICAgIHtcbiAgICAgIG5hbWU6IFwidmF1bHRfbGlzdF9tYXJrZG93blwiLFxuICAgICAgZGVzY3JpcHRpb246IFwiTGlzdCBhbGwgTWFya2Rvd24gZmlsZSBwYXRocyBpbiB0aGUgdmF1bHQuIE9wdGlvbmFsbHkgZmlsdGVyIGJ5IGZvbGRlciBwYXRoIHByZWZpeC5cIixcbiAgICAgIGlucHV0U2NoZW1hOiB7XG4gICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgIHByb3BlcnRpZXM6IHtcbiAgICAgICAgICBmb2xkZXI6IHsgdHlwZTogXCJzdHJpbmdcIiwgZGVzY3JpcHRpb246IFwiT3B0aW9uYWwgZm9sZGVyIHBhdGggcHJlZml4LlwiIH0sXG4gICAgICAgIH0sXG4gICAgICAgIHJlcXVpcmVkOiBbXSxcbiAgICAgIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICBsZXQgZmlsZXMgPSBhcHAudmF1bHQuZ2V0TWFya2Rvd25GaWxlcygpO1xuICAgICAgICBjb25zdCBmb2xkZXIgPSBhcmdzLmZvbGRlciBhcyBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gICAgICAgIGlmIChmb2xkZXIpIHtcbiAgICAgICAgICBjb25zdCBwcmVmaXggPSBmb2xkZXIudHJpbSgpLmVuZHNXaXRoKFwiL1wiKSA/IGZvbGRlci50cmltKCkgOiBmb2xkZXIudHJpbSgpICsgXCIvXCI7XG4gICAgICAgICAgZmlsZXMgPSBmaWxlcy5maWx0ZXIoKGYpID0+IGYucGF0aCA9PT0gZm9sZGVyIHx8IGYucGF0aC5zdGFydHNXaXRoKHByZWZpeCkpO1xuICAgICAgICB9XG4gICAgICAgIHJldHVybiBqc29uUmVzdWx0KGZpbGVzLm1hcCgoZikgPT4gZi5wYXRoKSk7XG4gICAgICB9LFxuICAgIH0sXG4gICAge1xuICAgICAgbmFtZTogXCJ2YXVsdF9saXN0X2ZvbGRlcnNcIixcbiAgICAgIGRlc2NyaXB0aW9uOiBcIkxpc3QgYWxsIGZvbGRlciBwYXRocyBpbiB0aGUgdmF1bHQuXCIsXG4gICAgICBpbnB1dFNjaGVtYTogeyB0eXBlOiBcIm9iamVjdFwiLCBwcm9wZXJ0aWVzOiB7fSwgcmVxdWlyZWQ6IFtdIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoKSA9PiB7XG4gICAgICAgIGNvbnN0IGZvbGRlcnMgPSBhcHAudmF1bHQuZ2V0QWxsRm9sZGVycyhmYWxzZSkubWFwKChmKSA9PiBmLnBhdGgpO1xuICAgICAgICByZXR1cm4ganNvblJlc3VsdChmb2xkZXJzKTtcbiAgICAgIH0sXG4gICAgfSxcbiAgICB7XG4gICAgICBuYW1lOiBcImZpbGVfcmVhZFwiLFxuICAgICAgZGVzY3JpcHRpb246IFwiUmVhZCB0aGUgZnVsbCBjb250ZW50IG9mIGEgZmlsZSBieSBwYXRoLiBVc2UgZm9yIGNvbnRlbnQgeW91IGludGVuZCB0byBtb2RpZnkgKGZyZXNoIHJlYWQpLlwiLFxuICAgICAgaW5wdXRTY2hlbWE6IHtcbiAgICAgICAgdHlwZTogXCJvYmplY3RcIixcbiAgICAgICAgcHJvcGVydGllczogeyBwYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIGRlc2NyaXB0aW9uOiBcIlZhdWx0LXJlbGF0aXZlIGZpbGUgcGF0aCAoZS5nLiAnTm90ZS5tZCcgb3IgJ2ZvbGRlci9Ob3RlLm1kJykuXCIgfSB9LFxuICAgICAgICByZXF1aXJlZDogW1wicGF0aFwiXSxcbiAgICAgIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICBjb25zdCBwYXRoID0gU3RyaW5nKGFyZ3MucGF0aCA/PyBcIlwiKS50cmltKCk7XG4gICAgICAgIGNvbnN0IGZpbGUgPSBhcHAudmF1bHQuZ2V0RmlsZUJ5UGF0aChwYXRoKTtcbiAgICAgICAgaWYgKCFmaWxlKSByZXR1cm4gdGV4dFJlc3VsdChgRmlsZSBub3QgZm91bmQ6ICR7cGF0aH1gLCB0cnVlKTtcbiAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IGFwcC52YXVsdC5yZWFkKGZpbGUpO1xuICAgICAgICByZXR1cm4gdGV4dFJlc3VsdChjb250ZW50KTtcbiAgICAgIH0sXG4gICAgfSxcbiAgICB7XG4gICAgICBuYW1lOiBcImZpbGVfcmVhZF9jYWNoZWRcIixcbiAgICAgIGRlc2NyaXB0aW9uOiBcIlJlYWQgZmlsZSBjb250ZW50IGZyb20gY2FjaGUgKGZhc3QsIHVzZSBmb3IgZGlzcGxheSBvbmx5KS5cIixcbiAgICAgIGlucHV0U2NoZW1hOiB7XG4gICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgIHByb3BlcnRpZXM6IHsgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJWYXVsdC1yZWxhdGl2ZSBmaWxlIHBhdGguXCIgfSB9LFxuICAgICAgICByZXF1aXJlZDogW1wicGF0aFwiXSxcbiAgICAgIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICBjb25zdCBwYXRoID0gU3RyaW5nKGFyZ3MucGF0aCA/PyBcIlwiKS50cmltKCk7XG4gICAgICAgIGNvbnN0IGZpbGUgPSBhcHAudmF1bHQuZ2V0RmlsZUJ5UGF0aChwYXRoKTtcbiAgICAgICAgaWYgKCFmaWxlKSByZXR1cm4gdGV4dFJlc3VsdChgRmlsZSBub3QgZm91bmQ6ICR7cGF0aH1gLCB0cnVlKTtcbiAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IGFwcC52YXVsdC5jYWNoZWRSZWFkKGZpbGUpO1xuICAgICAgICByZXR1cm4gdGV4dFJlc3VsdChjb250ZW50KTtcbiAgICAgIH0sXG4gICAgfSxcbiAgICB7XG4gICAgICBuYW1lOiBcImZpbGVfd3JpdGVcIixcbiAgICAgIGRlc2NyaXB0aW9uOiBcIkNyZWF0ZSBhIG5ldyBmaWxlIG9yIG92ZXJ3cml0ZSBhbiBleGlzdGluZyBmaWxlIHdpdGggdGhlIGdpdmVuIGNvbnRlbnQuXCIsXG4gICAgICBpbnB1dFNjaGVtYToge1xuICAgICAgICB0eXBlOiBcIm9iamVjdFwiLFxuICAgICAgICBwcm9wZXJ0aWVzOiB7XG4gICAgICAgICAgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJWYXVsdC1yZWxhdGl2ZSBwYXRoIChlLmcuICdmb2xkZXIvTm90ZS5tZCcpLlwiIH0sXG4gICAgICAgICAgY29udGVudDogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJGdWxsIGZpbGUgY29udGVudC5cIiB9LFxuICAgICAgICB9LFxuICAgICAgICByZXF1aXJlZDogW1wicGF0aFwiLCBcImNvbnRlbnRcIl0sXG4gICAgICB9LFxuICAgICAgaGFuZGxlcjogYXN5bmMgKGFyZ3MpID0+IHtcbiAgICAgICAgY29uc3QgcGF0aCA9IFN0cmluZyhhcmdzLnBhdGggPz8gXCJcIikudHJpbSgpO1xuICAgICAgICBjb25zdCBjb250ZW50ID0gU3RyaW5nKGFyZ3MuY29udGVudCA/PyBcIlwiKTtcbiAgICAgICAgY29uc3QgZXhpc3RpbmcgPSBhcHAudmF1bHQuZ2V0RmlsZUJ5UGF0aChwYXRoKTtcbiAgICAgICAgaWYgKGV4aXN0aW5nKSB7XG4gICAgICAgICAgYXdhaXQgYXBwLnZhdWx0Lm1vZGlmeShleGlzdGluZywgY29udGVudCk7XG4gICAgICAgICAgcmV0dXJuIHRleHRSZXN1bHQoYFVwZGF0ZWQ6ICR7cGF0aH1gKTtcbiAgICAgICAgfVxuICAgICAgICBhd2FpdCBhcHAudmF1bHQuY3JlYXRlKHBhdGgsIGNvbnRlbnQpO1xuICAgICAgICByZXR1cm4gdGV4dFJlc3VsdChgQ3JlYXRlZDogJHtwYXRofWApO1xuICAgICAgfSxcbiAgICB9LFxuICAgIHtcbiAgICAgIG5hbWU6IFwiZmlsZV9hcHBlbmRcIixcbiAgICAgIGRlc2NyaXB0aW9uOiBcIkFwcGVuZCB0ZXh0IHRvIHRoZSBlbmQgb2YgYSBmaWxlLlwiLFxuICAgICAgaW5wdXRTY2hlbWE6IHtcbiAgICAgICAgdHlwZTogXCJvYmplY3RcIixcbiAgICAgICAgcHJvcGVydGllczoge1xuICAgICAgICAgIHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgZGVzY3JpcHRpb246IFwiVmF1bHQtcmVsYXRpdmUgZmlsZSBwYXRoLlwiIH0sXG4gICAgICAgICAgY29udGVudDogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJUZXh0IHRvIGFwcGVuZC5cIiB9LFxuICAgICAgICB9LFxuICAgICAgICByZXF1aXJlZDogW1wicGF0aFwiLCBcImNvbnRlbnRcIl0sXG4gICAgICB9LFxuICAgICAgaGFuZGxlcjogYXN5bmMgKGFyZ3MpID0+IHtcbiAgICAgICAgY29uc3QgcGF0aCA9IFN0cmluZyhhcmdzLnBhdGggPz8gXCJcIikudHJpbSgpO1xuICAgICAgICBjb25zdCBjb250ZW50ID0gU3RyaW5nKGFyZ3MuY29udGVudCA/PyBcIlwiKTtcbiAgICAgICAgY29uc3QgZmlsZSA9IGFwcC52YXVsdC5nZXRGaWxlQnlQYXRoKHBhdGgpO1xuICAgICAgICBpZiAoIWZpbGUpIHJldHVybiB0ZXh0UmVzdWx0KGBGaWxlIG5vdCBmb3VuZDogJHtwYXRofWAsIHRydWUpO1xuICAgICAgICBhd2FpdCBhcHAudmF1bHQuYXBwZW5kKGZpbGUsIGNvbnRlbnQpO1xuICAgICAgICByZXR1cm4gdGV4dFJlc3VsdChgQXBwZW5kZWQgdG86ICR7cGF0aH1gKTtcbiAgICAgIH0sXG4gICAgfSxcbiAgICB7XG4gICAgICBuYW1lOiBcImZpbGVfcmVuYW1lXCIsXG4gICAgICBkZXNjcmlwdGlvbjogXCJSZW5hbWUgb3IgbW92ZSBhIGZpbGUgdXNpbmcgT2JzaWRpYW4ncyBsb2dpYzsgYWxsIGxpbmtzIHRvIHRoZSBmaWxlIGFyZSB1cGRhdGVkIGFjY29yZGluZyB0byB1c2VyIHByZWZlcmVuY2VzLlwiLFxuICAgICAgaW5wdXRTY2hlbWE6IHtcbiAgICAgICAgdHlwZTogXCJvYmplY3RcIixcbiAgICAgICAgcHJvcGVydGllczoge1xuICAgICAgICAgIHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgZGVzY3JpcHRpb246IFwiQ3VycmVudCB2YXVsdC1yZWxhdGl2ZSBmaWxlIHBhdGguXCIgfSxcbiAgICAgICAgICBuZXdQYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIGRlc2NyaXB0aW9uOiBcIk5ldyB2YXVsdC1yZWxhdGl2ZSBwYXRoIChmaWxlIG5hbWUgb3IgcGF0aCkuXCIgfSxcbiAgICAgICAgfSxcbiAgICAgICAgcmVxdWlyZWQ6IFtcInBhdGhcIiwgXCJuZXdQYXRoXCJdLFxuICAgICAgfSxcbiAgICAgIGhhbmRsZXI6IGFzeW5jIChhcmdzKSA9PiB7XG4gICAgICAgIGNvbnN0IHBhdGggPSBTdHJpbmcoYXJncy5wYXRoID8/IFwiXCIpLnRyaW0oKTtcbiAgICAgICAgY29uc3QgbmV3UGF0aCA9IFN0cmluZyhhcmdzLm5ld1BhdGggPz8gXCJcIikudHJpbSgpO1xuICAgICAgICBjb25zdCBmaWxlID0gYXBwLnZhdWx0LmdldEFic3RyYWN0RmlsZUJ5UGF0aChwYXRoKTtcbiAgICAgICAgaWYgKCFmaWxlKSByZXR1cm4gdGV4dFJlc3VsdChgRmlsZSBub3QgZm91bmQ6ICR7cGF0aH1gLCB0cnVlKTtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICBhd2FpdCBhcHAuZmlsZU1hbmFnZXIucmVuYW1lRmlsZShmaWxlLCBuZXdQYXRoKTtcbiAgICAgICAgICByZXR1cm4gdGV4dFJlc3VsdChgUmVuYW1lZCB0bzogJHtuZXdQYXRofWApO1xuICAgICAgICB9IGNhdGNoIChlKSB7XG4gICAgICAgICAgcmV0dXJuIHRleHRSZXN1bHQoKGUgYXMgRXJyb3IpLm1lc3NhZ2UsIHRydWUpO1xuICAgICAgICB9XG4gICAgICB9LFxuICAgIH0sXG4gICAge1xuICAgICAgbmFtZTogXCJmaWxlX2RlbGV0ZVwiLFxuICAgICAgZGVzY3JpcHRpb246IFwiUGVybWFuZW50bHkgZGVsZXRlIGEgZmlsZSBmcm9tIHRoZSB2YXVsdC5cIixcbiAgICAgIGlucHV0U2NoZW1hOiB7XG4gICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgIHByb3BlcnRpZXM6IHsgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJWYXVsdC1yZWxhdGl2ZSBmaWxlIHBhdGguXCIgfSB9LFxuICAgICAgICByZXF1aXJlZDogW1wicGF0aFwiXSxcbiAgICAgIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICBjb25zdCBwYXRoID0gU3RyaW5nKGFyZ3MucGF0aCA/PyBcIlwiKS50cmltKCk7XG4gICAgICAgIGNvbnN0IGZpbGUgPSBhcHAudmF1bHQuZ2V0QWJzdHJhY3RGaWxlQnlQYXRoKHBhdGgpO1xuICAgICAgICBpZiAoIWZpbGUpIHJldHVybiB0ZXh0UmVzdWx0KGBGaWxlIG5vdCBmb3VuZDogJHtwYXRofWAsIHRydWUpO1xuICAgICAgICBhd2FpdCBhcHAudmF1bHQuZGVsZXRlKGZpbGUpO1xuICAgICAgICByZXR1cm4gdGV4dFJlc3VsdChgRGVsZXRlZDogJHtwYXRofWApO1xuICAgICAgfSxcbiAgICB9LFxuICAgIHtcbiAgICAgIG5hbWU6IFwiZm9sZGVyX2NyZWF0ZVwiLFxuICAgICAgZGVzY3JpcHRpb246IFwiQ3JlYXRlIGEgZm9sZGVyIChhbmQgYW55IHBhcmVudCBmb2xkZXJzKSBpbiB0aGUgdmF1bHQuXCIsXG4gICAgICBpbnB1dFNjaGVtYToge1xuICAgICAgICB0eXBlOiBcIm9iamVjdFwiLFxuICAgICAgICBwcm9wZXJ0aWVzOiB7IHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgZGVzY3JpcHRpb246IFwiVmF1bHQtcmVsYXRpdmUgZm9sZGVyIHBhdGguXCIgfSB9LFxuICAgICAgICByZXF1aXJlZDogW1wicGF0aFwiXSxcbiAgICAgIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICBjb25zdCBwYXRoID0gU3RyaW5nKGFyZ3MucGF0aCA/PyBcIlwiKS50cmltKCk7XG4gICAgICAgIGF3YWl0IGFwcC52YXVsdC5jcmVhdGVGb2xkZXIocGF0aCk7XG4gICAgICAgIHJldHVybiB0ZXh0UmVzdWx0KGBDcmVhdGVkIGZvbGRlcjogJHtwYXRofWApO1xuICAgICAgfSxcbiAgICB9LFxuICAgIHtcbiAgICAgIG5hbWU6IFwidGFnc19saXN0XCIsXG4gICAgICBkZXNjcmlwdGlvbjogXCJMaXN0IGFsbCB0YWdzIGluIHRoZSB2YXVsdCAoZnJvbSBtZXRhZGF0YSBjYWNoZSkuIFJldHVybnMgb2JqZWN0IG1hcHBpbmcgdGFnIHRvIGNvdW50IG9mIG5vdGVzLlwiLFxuICAgICAgaW5wdXRTY2hlbWE6IHsgdHlwZTogXCJvYmplY3RcIiwgcHJvcGVydGllczoge30sIHJlcXVpcmVkOiBbXSB9LFxuICAgICAgaGFuZGxlcjogYXN5bmMgKCkgPT4ge1xuICAgICAgICBjb25zdCB0YWdzID0gYXBwLm1ldGFkYXRhQ2FjaGUuZ2V0VGFncygpO1xuICAgICAgICBjb25zdCBvdXQ6IFJlY29yZDxzdHJpbmcsIG51bWJlcj4gPSB7fTtcbiAgICAgICAgaWYgKHRhZ3MpIHtcbiAgICAgICAgICBmb3IgKGNvbnN0IFt0YWcsIGNvdW50XSBvZiBPYmplY3QuZW50cmllcyh0YWdzKSkge1xuICAgICAgICAgICAgb3V0W3RhZ10gPSBjb3VudDtcbiAgICAgICAgICB9XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIGpzb25SZXN1bHQob3V0KTtcbiAgICAgIH0sXG4gICAgfSxcbiAgICB7XG4gICAgICBuYW1lOiBcInRhZ3NfZ2V0X25vdGVzXCIsXG4gICAgICBkZXNjcmlwdGlvbjogXCJHZXQgbGlzdCBvZiBub3RlIHBhdGhzIHRoYXQgaGF2ZSB0aGUgZ2l2ZW4gdGFnLlwiLFxuICAgICAgaW5wdXRTY2hlbWE6IHtcbiAgICAgICAgdHlwZTogXCJvYmplY3RcIixcbiAgICAgICAgcHJvcGVydGllczoge1xuICAgICAgICAgIHRhZzogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJUYWcgbmFtZSB3aXRoIG9yIHdpdGhvdXQgbGVhZGluZyAjIChlLmcuICd0b2RvJyBvciAnI3RvZG8nKS5cIiB9LFxuICAgICAgICB9LFxuICAgICAgICByZXF1aXJlZDogW1widGFnXCJdLFxuICAgICAgfSxcbiAgICAgIGhhbmRsZXI6IGFzeW5jIChhcmdzKSA9PiB7XG4gICAgICAgIGxldCB0YWcgPSBTdHJpbmcoYXJncy50YWcgPz8gXCJcIikudHJpbSgpO1xuICAgICAgICBpZiAodGFnLnN0YXJ0c1dpdGgoXCIjXCIpKSB0YWcgPSB0YWcuc2xpY2UoMSk7XG4gICAgICAgIGNvbnN0IGZpbGVzID0gYXBwLnZhdWx0LmdldE1hcmtkb3duRmlsZXMoKTtcbiAgICAgICAgY29uc3Qgd2l0aFRhZzogc3RyaW5nW10gPSBbXTtcbiAgICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGZpbGVzKSB7XG4gICAgICAgICAgY29uc3QgY2FjaGUgPSBhcHAubWV0YWRhdGFDYWNoZS5nZXRGaWxlQ2FjaGUoZmlsZSk7XG4gICAgICAgICAgaWYgKCFjYWNoZSkgY29udGludWU7XG4gICAgICAgICAgY29uc3QgaW5UYWdzID0gKGNhY2hlLnRhZ3MgPz8gW10pLm1hcCgodCkgPT4gKHQgYXMgeyB0YWc6IHN0cmluZyB9KS50YWc/LnJlcGxhY2UoL14jLywgXCJcIikgPz8gXCJcIikuZmlsdGVyKEJvb2xlYW4pO1xuICAgICAgICAgIGNvbnN0IGluRnJvbnRtYXR0ZXIgPSBBcnJheS5pc0FycmF5KChjYWNoZS5mcm9udG1hdHRlciBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPik/LnRhZ3MpXG4gICAgICAgICAgICA/ICgoY2FjaGUuZnJvbnRtYXR0ZXIgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pLnRhZ3MgYXMgc3RyaW5nW10pLm1hcCgodCkgPT4gU3RyaW5nKHQpLnJlcGxhY2UoL14jLywgXCJcIikpXG4gICAgICAgICAgICA6IFtdO1xuICAgICAgICAgIGNvbnN0IGFsbCA9IFsuLi5pblRhZ3MsIC4uLmluRnJvbnRtYXR0ZXJdO1xuICAgICAgICAgIGlmIChhbGwuaW5jbHVkZXModGFnKSkgd2l0aFRhZy5wdXNoKGZpbGUucGF0aCk7XG4gICAgICAgIH1cbiAgICAgICAgcmV0dXJuIGpzb25SZXN1bHQod2l0aFRhZyk7XG4gICAgICB9LFxuICAgIH0sXG4gICAge1xuICAgICAgbmFtZTogXCJiYWNrbGlua3NfZ2V0XCIsXG4gICAgICBkZXNjcmlwdGlvbjogXCJHZXQgYmFja2xpbmtzIGZvciBhIGZpbGU6IG5vdGVzIHRoYXQgbGluayB0byB0aGUgZ2l2ZW4gcGF0aC5cIixcbiAgICAgIGlucHV0U2NoZW1hOiB7XG4gICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgIHByb3BlcnRpZXM6IHsgcGF0aDogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJWYXVsdC1yZWxhdGl2ZSBmaWxlIHBhdGguXCIgfSB9LFxuICAgICAgICByZXF1aXJlZDogW1wicGF0aFwiXSxcbiAgICAgIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICBjb25zdCBwYXRoID0gU3RyaW5nKGFyZ3MucGF0aCA/PyBcIlwiKS50cmltKCk7XG4gICAgICAgIGNvbnN0IGZpbGUgPSBhcHAudmF1bHQuZ2V0RmlsZUJ5UGF0aChwYXRoKTtcbiAgICAgICAgaWYgKCFmaWxlKSByZXR1cm4gdGV4dFJlc3VsdChgRmlsZSBub3QgZm91bmQ6ICR7cGF0aH1gLCB0cnVlKTtcbiAgICAgICAgY29uc3QgYmFja2xpbmtzID0gYXBwLm1ldGFkYXRhQ2FjaGUuZ2V0QmFja2xpbmtzRm9yRmlsZShmaWxlKTtcbiAgICAgICAgY29uc3QgcmVmcyA9IGJhY2tsaW5rcz8uZGF0YSA/IE9iamVjdC5rZXlzKGJhY2tsaW5rcy5kYXRhKSA6IFtdO1xuICAgICAgICByZXR1cm4ganNvblJlc3VsdCh7IHBhdGgsIGJhY2tsaW5rczogcmVmcyB9KTtcbiAgICAgIH0sXG4gICAgfSxcbiAgICB7XG4gICAgICBuYW1lOiBcImxpbmtzX2dldF9vdXRnb2luZ1wiLFxuICAgICAgZGVzY3JpcHRpb246IFwiR2V0IG91dGdvaW5nIGxpbmtzIGZyb20gYSBmaWxlIChsaW5rcyBpdCBjb250YWlucyB0byBvdGhlciBub3Rlcy9yZXNvdXJjZXMpLlwiLFxuICAgICAgaW5wdXRTY2hlbWE6IHtcbiAgICAgICAgdHlwZTogXCJvYmplY3RcIixcbiAgICAgICAgcHJvcGVydGllczogeyBwYXRoOiB7IHR5cGU6IFwic3RyaW5nXCIsIGRlc2NyaXB0aW9uOiBcIlZhdWx0LXJlbGF0aXZlIGZpbGUgcGF0aC5cIiB9IH0sXG4gICAgICAgIHJlcXVpcmVkOiBbXCJwYXRoXCJdLFxuICAgICAgfSxcbiAgICAgIGhhbmRsZXI6IGFzeW5jIChhcmdzKSA9PiB7XG4gICAgICAgIGNvbnN0IHBhdGggPSBTdHJpbmcoYXJncy5wYXRoID8/IFwiXCIpLnRyaW0oKTtcbiAgICAgICAgY29uc3QgZmlsZSA9IGFwcC52YXVsdC5nZXRGaWxlQnlQYXRoKHBhdGgpO1xuICAgICAgICBpZiAoIWZpbGUpIHJldHVybiB0ZXh0UmVzdWx0KGBGaWxlIG5vdCBmb3VuZDogJHtwYXRofWAsIHRydWUpO1xuICAgICAgICBjb25zdCBjYWNoZSA9IGFwcC5tZXRhZGF0YUNhY2hlLmdldEZpbGVDYWNoZShmaWxlKTtcbiAgICAgICAgY29uc3QgbGlua3M6IHN0cmluZ1tdID0gW107XG4gICAgICAgIGlmIChjYWNoZT8ubGlua3MpIHtcbiAgICAgICAgICBmb3IgKGNvbnN0IGxpbmsgb2YgY2FjaGUubGlua3MpIHtcbiAgICAgICAgICAgIGNvbnN0IGRlc3QgPSAobGluayBhcyB7IGxpbms/OiBzdHJpbmcgfSkubGluayA/PyAobGluayBhcyB7IG9yaWdpbmFsPzogc3RyaW5nIH0pLm9yaWdpbmFsO1xuICAgICAgICAgICAgaWYgKGRlc3QpIGxpbmtzLnB1c2goZGVzdCk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICAgIHJldHVybiBqc29uUmVzdWx0KHsgcGF0aCwgbGlua3MgfSk7XG4gICAgICB9LFxuICAgIH0sXG4gICAge1xuICAgICAgbmFtZTogXCJtZXRhZGF0YV9nZXRcIixcbiAgICAgIGRlc2NyaXB0aW9uOiBcIkdldCBjYWNoZWQgbWV0YWRhdGEgZm9yIGEgZmlsZSAoZnJvbnRtYXR0ZXIsIHRhZ3MsIGhlYWRpbmdzLCBsaW5rcykuXCIsXG4gICAgICBpbnB1dFNjaGVtYToge1xuICAgICAgICB0eXBlOiBcIm9iamVjdFwiLFxuICAgICAgICBwcm9wZXJ0aWVzOiB7IHBhdGg6IHsgdHlwZTogXCJzdHJpbmdcIiwgZGVzY3JpcHRpb246IFwiVmF1bHQtcmVsYXRpdmUgZmlsZSBwYXRoLlwiIH0gfSxcbiAgICAgICAgcmVxdWlyZWQ6IFtcInBhdGhcIl0sXG4gICAgICB9LFxuICAgICAgaGFuZGxlcjogYXN5bmMgKGFyZ3MpID0+IHtcbiAgICAgICAgY29uc3QgcGF0aCA9IFN0cmluZyhhcmdzLnBhdGggPz8gXCJcIikudHJpbSgpO1xuICAgICAgICBjb25zdCBmaWxlID0gYXBwLnZhdWx0LmdldEZpbGVCeVBhdGgocGF0aCk7XG4gICAgICAgIGlmICghZmlsZSkgcmV0dXJuIHRleHRSZXN1bHQoYEZpbGUgbm90IGZvdW5kOiAke3BhdGh9YCwgdHJ1ZSk7XG4gICAgICAgIGNvbnN0IGNhY2hlID0gYXBwLm1ldGFkYXRhQ2FjaGUuZ2V0RmlsZUNhY2hlKGZpbGUpO1xuICAgICAgICBpZiAoIWNhY2hlKSByZXR1cm4ganNvblJlc3VsdCh7IHBhdGgsIG1ldGFkYXRhOiBudWxsIH0pO1xuICAgICAgICBjb25zdCBmcm9udG1hdHRlciA9IGNhY2hlLmZyb250bWF0dGVyID8geyAuLi5jYWNoZS5mcm9udG1hdHRlciB9IDogdW5kZWZpbmVkO1xuICAgICAgICBkZWxldGUgKGZyb250bWF0dGVyIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KT8ucG9zaXRpb247XG4gICAgICAgIGNvbnN0IHRhZ3MgPSAoY2FjaGUudGFncyA/PyBbXSkubWFwKCh0KSA9PiAodCBhcyB7IHRhZz86IHN0cmluZyB9KS50YWcgPz8gXCJcIikuZmlsdGVyKEJvb2xlYW4pO1xuICAgICAgICBjb25zdCBoZWFkaW5ncyA9IChjYWNoZS5oZWFkaW5ncyA/PyBbXSkubWFwKChoKSA9PiAoeyBsZXZlbDogKGggYXMgeyBsZXZlbDogbnVtYmVyIH0pLmxldmVsLCBoZWFkaW5nOiAoaCBhcyB7IGhlYWRpbmc6IHN0cmluZyB9KS5oZWFkaW5nIH0pKTtcbiAgICAgICAgcmV0dXJuIGpzb25SZXN1bHQoeyBwYXRoLCBmcm9udG1hdHRlciwgdGFncywgaGVhZGluZ3MgfSk7XG4gICAgICB9LFxuICAgIH0sXG4gICAge1xuICAgICAgbmFtZTogXCJzZWFyY2hcIixcbiAgICAgIGRlc2NyaXB0aW9uOiBcIlNlYXJjaCB0aGUgdmF1bHQgd2l0aCBhIHNpbXBsZSBxdWVyeSAoT2JzaWRpYW4gc2ltcGxlIHNlYXJjaCkuIFJldHVybnMgbWF0Y2hpbmcgZmlsZSBwYXRocyBhbmQgb3B0aW9uYWwgY29udGV4dCBzbmlwcGV0cy5cIixcbiAgICAgIGlucHV0U2NoZW1hOiB7XG4gICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgIHByb3BlcnRpZXM6IHtcbiAgICAgICAgICBxdWVyeTogeyB0eXBlOiBcInN0cmluZ1wiLCBkZXNjcmlwdGlvbjogXCJTZWFyY2ggcXVlcnkgKHNpbXBsZSBzZWFyY2ggc3ludGF4KS5cIiB9LFxuICAgICAgICAgIGNvbnRleHRMZW5ndGg6IHsgdHlwZTogXCJudW1iZXJcIiwgZGVzY3JpcHRpb246IFwiQ2hhcmFjdGVycyBvZiBjb250ZXh0IGFyb3VuZCBlYWNoIG1hdGNoIChkZWZhdWx0IDgwKS5cIiB9LFxuICAgICAgICB9LFxuICAgICAgICByZXF1aXJlZDogW1wicXVlcnlcIl0sXG4gICAgICB9LFxuICAgICAgaGFuZGxlcjogYXN5bmMgKGFyZ3MpID0+IHtcbiAgICAgICAgY29uc3QgcXVlcnkgPSBTdHJpbmcoYXJncy5xdWVyeSA/PyBcIlwiKS50cmltKCk7XG4gICAgICAgIGNvbnN0IGNvbnRleHRMZW5ndGggPSBNYXRoLm1pbig1MDAsIE1hdGgubWF4KDAsIE51bWJlcihhcmdzLmNvbnRleHRMZW5ndGgpIHx8IDgwKSk7XG4gICAgICAgIGlmICghcXVlcnkpIHJldHVybiB0ZXh0UmVzdWx0KFwicXVlcnkgaXMgcmVxdWlyZWRcIiwgdHJ1ZSk7XG4gICAgICAgIGxldCBzZWFyY2hGbjogKHRleHQ6IHN0cmluZykgPT4geyBtYXRjaGVzOiBbbnVtYmVyLCBudW1iZXJdW107IHNjb3JlOiBudW1iZXIgfSB8IG51bGw7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgc2VhcmNoRm4gPSBwcmVwYXJlU2ltcGxlU2VhcmNoKHF1ZXJ5KTtcbiAgICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICAgIHJldHVybiB0ZXh0UmVzdWx0KGBJbnZhbGlkIHNlYXJjaDogJHsoZSBhcyBFcnJvcikubWVzc2FnZX1gLCB0cnVlKTtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCByZXN1bHRzOiB7IHBhdGg6IHN0cmluZzsgc2NvcmU6IG51bWJlcjsgbWF0Y2hlczogeyBzdGFydDogbnVtYmVyOyBlbmQ6IG51bWJlcjsgY29udGV4dDogc3RyaW5nIH1bXSB9W10gPSBbXTtcbiAgICAgICAgZm9yIChjb25zdCBmaWxlIG9mIGFwcC52YXVsdC5nZXRNYXJrZG93bkZpbGVzKCkpIHtcbiAgICAgICAgICBjb25zdCBjb250ZW50ID0gYXdhaXQgYXBwLnZhdWx0LmNhY2hlZFJlYWQoZmlsZSk7XG4gICAgICAgICAgY29uc3QgdGV4dCA9IGZpbGUuYmFzZW5hbWUgKyBcIlxcblxcblwiICsgY29udGVudDtcbiAgICAgICAgICBjb25zdCBvZmZzZXQgPSBmaWxlLmJhc2VuYW1lLmxlbmd0aCArIDI7XG4gICAgICAgICAgY29uc3QgcmVzdWx0ID0gc2VhcmNoRm4odGV4dCk7XG4gICAgICAgICAgaWYgKCFyZXN1bHQpIGNvbnRpbnVlO1xuICAgICAgICAgIGNvbnN0IG1hdGNoZXM6IHsgc3RhcnQ6IG51bWJlcjsgZW5kOiBudW1iZXI7IGNvbnRleHQ6IHN0cmluZyB9W10gPSBbXTtcbiAgICAgICAgICBmb3IgKGNvbnN0IFtzLCBlXSBvZiByZXN1bHQubWF0Y2hlcykge1xuICAgICAgICAgICAgY29uc3Qgc3RhcnQgPSBzID49IG9mZnNldCA/IHMgLSBvZmZzZXQgOiAwO1xuICAgICAgICAgICAgY29uc3QgZW5kID0gZSA+PSBvZmZzZXQgPyBlIC0gb2Zmc2V0IDogY29udGVudC5sZW5ndGg7XG4gICAgICAgICAgICBjb25zdCBjb250ZXh0U3RhcnQgPSBNYXRoLm1heCgwLCBzdGFydCAtIGNvbnRleHRMZW5ndGgpO1xuICAgICAgICAgICAgY29uc3QgY29udGV4dEVuZCA9IE1hdGgubWluKGNvbnRlbnQubGVuZ3RoLCBlbmQgKyBjb250ZXh0TGVuZ3RoKTtcbiAgICAgICAgICAgIG1hdGNoZXMucHVzaCh7IHN0YXJ0LCBlbmQsIGNvbnRleHQ6IGNvbnRlbnQuc2xpY2UoY29udGV4dFN0YXJ0LCBjb250ZXh0RW5kKSB9KTtcbiAgICAgICAgICB9XG4gICAgICAgICAgcmVzdWx0cy5wdXNoKHsgcGF0aDogZmlsZS5wYXRoLCBzY29yZTogcmVzdWx0LnNjb3JlLCBtYXRjaGVzIH0pO1xuICAgICAgICB9XG4gICAgICAgIHJlc3VsdHMuc29ydCgoYSwgYikgPT4gKGIuc2NvcmUgPiBhLnNjb3JlID8gMSA6IC0xKSk7XG4gICAgICAgIHJldHVybiBqc29uUmVzdWx0KHJlc3VsdHMuc2xpY2UoMCwgNTApKTtcbiAgICAgIH0sXG4gICAgfSxcbiAgICB7XG4gICAgICBuYW1lOiBcImFjdGl2ZV9maWxlX2dldFwiLFxuICAgICAgZGVzY3JpcHRpb246IFwiR2V0IHRoZSBwYXRoIGFuZCBjb250ZW50IG9mIHRoZSBjdXJyZW50bHkgYWN0aXZlIGZpbGUgaW4gdGhlIGVkaXRvciAoaWYgYW55KS5cIixcbiAgICAgIGlucHV0U2NoZW1hOiB7IHR5cGU6IFwib2JqZWN0XCIsIHByb3BlcnRpZXM6IHt9LCByZXF1aXJlZDogW10gfSxcbiAgICAgIGhhbmRsZXI6IGFzeW5jICgpID0+IHtcbiAgICAgICAgY29uc3QgZmlsZSA9IGFwcC53b3Jrc3BhY2UuZ2V0QWN0aXZlRmlsZSgpO1xuICAgICAgICBpZiAoIWZpbGUpIHJldHVybiBqc29uUmVzdWx0KHsgcGF0aDogbnVsbCwgY29udGVudDogbnVsbCB9KTtcbiAgICAgICAgY29uc3QgY29udGVudCA9IGF3YWl0IGFwcC52YXVsdC5jYWNoZWRSZWFkKGZpbGUpO1xuICAgICAgICByZXR1cm4ganNvblJlc3VsdCh7IHBhdGg6IGZpbGUucGF0aCwgY29udGVudCB9KTtcbiAgICAgIH0sXG4gICAgfSxcbiAgICB7XG4gICAgICBuYW1lOiBcImNvbW1hbmRzX2xpc3RcIixcbiAgICAgIGRlc2NyaXB0aW9uOiBcIkxpc3QgYWxsIGF2YWlsYWJsZSBPYnNpZGlhbiBjb21tYW5kIElEcyBhbmQgbmFtZXMuXCIsXG4gICAgICBpbnB1dFNjaGVtYTogeyB0eXBlOiBcIm9iamVjdFwiLCBwcm9wZXJ0aWVzOiB7fSwgcmVxdWlyZWQ6IFtdIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoKSA9PiB7XG4gICAgICAgIGNvbnN0IGxpc3QgPSBPYmplY3QuZW50cmllcygoYXBwIGFzIGFueSkuY29tbWFuZHM/LmNvbW1hbmRzID8/IHt9KS5tYXAoKFtpZCwgY21kXSkgPT4gKHtcbiAgICAgICAgICBpZCxcbiAgICAgICAgICBuYW1lOiAoY21kIGFzIHsgbmFtZTogc3RyaW5nIH0pLm5hbWUsXG4gICAgICAgIH0pKTtcbiAgICAgICAgcmV0dXJuIGpzb25SZXN1bHQobGlzdCk7XG4gICAgICB9LFxuICAgIH0sXG4gICAge1xuICAgICAgbmFtZTogXCJjb21tYW5kX2V4ZWN1dGVcIixcbiAgICAgIGRlc2NyaXB0aW9uOiBcIkV4ZWN1dGUgYW4gT2JzaWRpYW4gY29tbWFuZCBieSBJRC5cIixcbiAgICAgIGlucHV0U2NoZW1hOiB7XG4gICAgICAgIHR5cGU6IFwib2JqZWN0XCIsXG4gICAgICAgIHByb3BlcnRpZXM6IHsgY29tbWFuZElkOiB7IHR5cGU6IFwic3RyaW5nXCIsIGRlc2NyaXB0aW9uOiBcIkNvbW1hbmQgSUQgZnJvbSBjb21tYW5kc19saXN0LlwiIH0gfSxcbiAgICAgICAgcmVxdWlyZWQ6IFtcImNvbW1hbmRJZFwiXSxcbiAgICAgIH0sXG4gICAgICBoYW5kbGVyOiBhc3luYyAoYXJncykgPT4ge1xuICAgICAgICBjb25zdCBjb21tYW5kSWQgPSBTdHJpbmcoYXJncy5jb21tYW5kSWQgPz8gXCJcIikudHJpbSgpO1xuICAgICAgICBjb25zdCBjbWQgPSAoYXBwIGFzIGFueSkuY29tbWFuZHM/LmNvbW1hbmRzPy5bY29tbWFuZElkXTtcbiAgICAgICAgaWYgKCFjbWQpIHJldHVybiB0ZXh0UmVzdWx0KGBVbmtub3duIGNvbW1hbmQ6ICR7Y29tbWFuZElkfWAsIHRydWUpO1xuICAgICAgICB0cnkge1xuICAgICAgICAgIChhcHAgYXMgYW55KS5jb21tYW5kcy5leGVjdXRlQ29tbWFuZEJ5SWQoY29tbWFuZElkKTtcbiAgICAgICAgICByZXR1cm4gdGV4dFJlc3VsdChgRXhlY3V0ZWQ6ICR7Y29tbWFuZElkfWApO1xuICAgICAgICB9IGNhdGNoIChlKSB7XG4gICAgICAgICAgcmV0dXJuIHRleHRSZXN1bHQoKGUgYXMgRXJyb3IpLm1lc3NhZ2UsIHRydWUpO1xuICAgICAgICB9XG4gICAgICB9LFxuICAgIH0sXG4gIF07XG59XG4iXSwKICAibWFwcGluZ3MiOiAiOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsSUFBQUEsbUJBQStEOzs7QUNBL0Qsa0JBQWlCO0FBQ2pCLGlCQUFnQjtBQUVoQixJQUFNLGtCQUFrQjtBQUFBLEVBQ3RCO0FBQUEsRUFDQTtBQUFBLEVBQ0E7QUFBQSxFQUNBO0FBQ0Y7QUFFQSxTQUFTLGdCQUFnQixRQUFxQztBQUM1RCxNQUFJLENBQUM7QUFBUSxXQUFPO0FBQ3BCLFNBQU8sZ0JBQWdCO0FBQUEsSUFDckIsQ0FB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
