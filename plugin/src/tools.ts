import type { App } from "obsidian";
import { prepareSimpleSearch } from "obsidian";
import type { ToolDefWithHandler } from "./mcp-server";

function textResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], isError };
}

function jsonResult(obj: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(obj, null, 2) }] };
}

export function createTools(app: App): ToolDefWithHandler[] {
  return [
    {
      name: "vault_get_name",
      description: "Get the name of the current vault.",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => jsonResult({ name: app.vault.getName() }),
    },
    {
      name: "vault_list_files",
      description: "List all file paths in the vault (recursive). Optionally filter by folder path prefix.",
      inputSchema: {
        type: "object",
        properties: {
          folder: {
            type: "string",
            description: "Optional folder path prefix to filter files (e.g. 'Daily').",
          },
        },
        required: [],
      },
      handler: async (args) => {
        let files = app.vault.getFiles();
        const folder = args.folder as string | undefined;
        if (folder) {
          const prefix = folder.trim().endsWith("/") ? folder.trim() : folder.trim() + "/";
          files = files.filter((f) => f.path === folder || f.path.startsWith(prefix));
        }
        return jsonResult(files.map((f) => f.path));
      },
    },
    {
      name: "vault_list_markdown",
      description: "List all Markdown file paths in the vault. Optionally filter by folder path prefix.",
      inputSchema: {
        type: "object",
        properties: {
          folder: { type: "string", description: "Optional folder path prefix." },
        },
        required: [],
      },
      handler: async (args) => {
        let files = app.vault.getMarkdownFiles();
        const folder = args.folder as string | undefined;
        if (folder) {
          const prefix = folder.trim().endsWith("/") ? folder.trim() : folder.trim() + "/";
          files = files.filter((f) => f.path === folder || f.path.startsWith(prefix));
        }
        return jsonResult(files.map((f) => f.path));
      },
    },
    {
      name: "vault_list_folders",
      description: "List all folder paths in the vault.",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => {
        const folders = app.vault.getAllFolders(false).map((f) => f.path);
        return jsonResult(folders);
      },
    },
    {
      name: "file_read",
      description: "Read the full content of a file by path. Use for content you intend to modify (fresh read).",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path (e.g. 'Note.md' or 'folder/Note.md')." } },
        required: ["path"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file) return textResult(`File not found: ${path}`, true);
        const content = await app.vault.read(file);
        return textResult(content);
      },
    },
    {
      name: "file_read_cached",
      description: "Read file content from cache (fast, use for display only).",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file) return textResult(`File not found: ${path}`, true);
        const content = await app.vault.cachedRead(file);
        return textResult(content);
      },
    },
    {
      name: "file_write",
      description: "Create a new file or overwrite an existing file with the given content.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Vault-relative path (e.g. 'folder/Note.md')." },
          content: { type: "string", description: "Full file content." },
        },
        required: ["path", "content"],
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
      },
    },
    {
      name: "file_append",
      description: "Append text to the end of a file.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Vault-relative file path." },
          content: { type: "string", description: "Text to append." },
        },
        required: ["path", "content"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const content = String(args.content ?? "");
        const file = app.vault.getFileByPath(path);
        if (!file) return textResult(`File not found: ${path}`, true);
        await app.vault.append(file, content);
        return textResult(`Appended to: ${path}`);
      },
    },
    {
      name: "file_rename",
      description: "Rename or move a file using Obsidian's logic; all links to the file are updated according to user preferences.",
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", description: "Current vault-relative file path." },
          newPath: { type: "string", description: "New vault-relative path (file name or path)." },
        },
        required: ["path", "newPath"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const newPath = String(args.newPath ?? "").trim();
        const file = app.vault.getAbstractFileByPath(path);
        if (!file) return textResult(`File not found: ${path}`, true);
        try {
          await app.fileManager.renameFile(file, newPath);
          return textResult(`Renamed to: ${newPath}`);
        } catch (e) {
          return textResult((e as Error).message, true);
        }
      },
    },
    {
      name: "file_delete",
      description: "Permanently delete a file from the vault.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getAbstractFileByPath(path);
        if (!file) return textResult(`File not found: ${path}`, true);
        await app.vault.delete(file);
        return textResult(`Deleted: ${path}`);
      },
    },
    {
      name: "folder_create",
      description: "Create a folder (and any parent folders) in the vault.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative folder path." } },
        required: ["path"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        await app.vault.createFolder(path);
        return textResult(`Created folder: ${path}`);
      },
    },
    {
      name: "tags_list",
      description: "List all tags in the vault (from metadata cache). Returns object mapping tag to count of notes.",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => {
        const tags = app.metadataCache.getTags();
        const out: Record<string, number> = {};
        if (tags) {
          for (const [tag, count] of Object.entries(tags)) {
            out[tag] = count;
          }
        }
        return jsonResult(out);
      },
    },
    {
      name: "tags_get_notes",
      description: "Get list of note paths that have the given tag.",
      inputSchema: {
        type: "object",
        properties: {
          tag: { type: "string", description: "Tag name with or without leading # (e.g. 'todo' or '#todo')." },
        },
        required: ["tag"],
      },
      handler: async (args) => {
        let tag = String(args.tag ?? "").trim();
        if (tag.startsWith("#")) tag = tag.slice(1);
        const files = app.vault.getMarkdownFiles();
        const withTag: string[] = [];
        for (const file of files) {
          const cache = app.metadataCache.getFileCache(file);
          if (!cache) continue;
          const inTags = (cache.tags ?? []).map((t) => (t as { tag: string }).tag?.replace(/^#/, "") ?? "").filter(Boolean);
          const inFrontmatter = Array.isArray((cache.frontmatter as Record<string, unknown>)?.tags)
            ? ((cache.frontmatter as Record<string, unknown>).tags as string[]).map((t) => String(t).replace(/^#/, ""))
            : [];
          const all = [...inTags, ...inFrontmatter];
          if (all.includes(tag)) withTag.push(file.path);
        }
        return jsonResult(withTag);
      },
    },
    {
      name: "backlinks_get",
      description: "Get backlinks for a file: notes that link to the given path.",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file) return textResult(`File not found: ${path}`, true);
        const backlinks = app.metadataCache.getBacklinksForFile(file);
        const refs = backlinks?.data ? Object.keys(backlinks.data) : [];
        return jsonResult({ path, backlinks: refs });
      },
    },
    {
      name: "links_get_outgoing",
      description: "Get outgoing links from a file (links it contains to other notes/resources).",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file) return textResult(`File not found: ${path}`, true);
        const cache = app.metadataCache.getFileCache(file);
        const links: string[] = [];
        if (cache?.links) {
          for (const link of cache.links) {
            const dest = (link as { link?: string }).link ?? (link as { original?: string }).original;
            if (dest) links.push(dest);
          }
        }
        return jsonResult({ path, links });
      },
    },
    {
      name: "metadata_get",
      description: "Get cached metadata for a file (frontmatter, tags, headings, links).",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string", description: "Vault-relative file path." } },
        required: ["path"],
      },
      handler: async (args) => {
        const path = String(args.path ?? "").trim();
        const file = app.vault.getFileByPath(path);
        if (!file) return textResult(`File not found: ${path}`, true);
        const cache = app.metadataCache.getFileCache(file);
        if (!cache) return jsonResult({ path, metadata: null });
        const frontmatter = cache.frontmatter ? { ...cache.frontmatter } : undefined;
        delete (frontmatter as Record<string, unknown>)?.position;
        const tags = (cache.tags ?? []).map((t) => (t as { tag?: string }).tag ?? "").filter(Boolean);
        const headings = (cache.headings ?? []).map((h) => ({ level: (h as { level: number }).level, heading: (h as { heading: string }).heading }));
        return jsonResult({ path, frontmatter, tags, headings });
      },
    },
    {
      name: "search",
      description: "Search the vault with a simple query (Obsidian simple search). Returns matching file paths and optional context snippets.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search query (simple search syntax)." },
          contextLength: { type: "number", description: "Characters of context around each match (default 80)." },
        },
        required: ["query"],
      },
      handler: async (args) => {
        const query = String(args.query ?? "").trim();
        const contextLength = Math.min(500, Math.max(0, Number(args.contextLength) || 80));
        if (!query) return textResult("query is required", true);
        let searchFn: (text: string) => { matches: [number, number][]; score: number } | null;
        try {
          searchFn = prepareSimpleSearch(query);
        } catch (e) {
          return textResult(`Invalid search: ${(e as Error).message}`, true);
        }
        const results: { path: string; score: number; matches: { start: number; end: number; context: string }[] }[] = [];
        for (const file of app.vault.getMarkdownFiles()) {
          const content = await app.vault.cachedRead(file);
          const text = file.basename + "\n\n" + content;
          const offset = file.basename.length + 2;
          const result = searchFn(text);
          if (!result) continue;
          const matches: { start: number; end: number; context: string }[] = [];
          for (const [s, e] of result.matches) {
            const start = s >= offset ? s - offset : 0;
            const end = e >= offset ? e - offset : content.length;
            const contextStart = Math.max(0, start - contextLength);
            const contextEnd = Math.min(content.length, end + contextLength);
            matches.push({ start, end, context: content.slice(contextStart, contextEnd) });
          }
          results.push({ path: file.path, score: result.score, matches });
        }
        results.sort((a, b) => (b.score > a.score ? 1 : -1));
        return jsonResult(results.slice(0, 50));
      },
    },
    {
      name: "active_file_get",
      description: "Get the path and content of the currently active file in the editor (if any).",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => {
        const file = app.workspace.getActiveFile();
        if (!file) return jsonResult({ path: null, content: null });
        const content = await app.vault.cachedRead(file);
        return jsonResult({ path: file.path, content });
      },
    },
    {
      name: "commands_list",
      description: "List all available Obsidian command IDs and names.",
      inputSchema: { type: "object", properties: {}, required: [] },
      handler: async () => {
        const list = Object.entries((app as any).commands?.commands ?? {}).map(([id, cmd]) => ({
          id,
          name: (cmd as { name: string }).name,
        }));
        return jsonResult(list);
      },
    },
    {
      name: "command_execute",
      description: "Execute an Obsidian command by ID.",
      inputSchema: {
        type: "object",
        properties: { commandId: { type: "string", description: "Command ID from commands_list." } },
        required: ["commandId"],
      },
      handler: async (args) => {
        const commandId = String(args.commandId ?? "").trim();
        const cmd = (app as any).commands?.commands?.[commandId];
        if (!cmd) return textResult(`Unknown command: ${commandId}`, true);
        try {
          (app as any).commands.executeCommandById(commandId);
          return textResult(`Executed: ${commandId}`);
        } catch (e) {
          return textResult((e as Error).message, true);
        }
      },
    },
  ];
}
