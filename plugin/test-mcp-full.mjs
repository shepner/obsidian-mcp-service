#!/usr/bin/env node
/**
 * Comprehensive test suite for the Obsidian MCP Server plugin.
 *
 * Run with:
 *   cd plugin
 *   node test-mcp-full.mjs
 *
 * Requirements:
 * - Obsidian desktop running
 * - Test Vault open (the one that has this repo’s Test Vault/Test Vault)
 * - Obsidian MCP Server community plugin enabled for that vault
 */

const PORT = process.env.MCP_OBSIDIAN_PORT || "27124";
const API_KEY = process.env.MCP_OBSIDIAN_API_KEY || "";
const BASE = `http://127.0.0.1:${PORT}`;

async function post(body) {
  const url = new URL(`${BASE}/message`);
  if (API_KEY) url.searchParams.set("apiKey", API_KEY);
  const res = await fetch(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, data: text ? JSON.parse(text) : null };
}

async function callRPC(id, method, params) {
  const resp = await post({ jsonrpc: "2.0", id, method, params });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} for ${method}`);
  }
  if (resp.data?.error) {
    const e = resp.data.error;
    throw new Error(`RPC error for ${method}: ${e.code} ${e.message}`);
  }
  return resp.data;
}

async function callTool(id, name, args = {}) {
  const resp = await callRPC(id, "tools/call", { name, arguments: args });
  if (!resp.result) throw new Error(`No result from tool ${name}`);
  if (resp.result.isError) {
    const text = resp.result.content?.[0]?.text ?? JSON.stringify(resp.result);
    throw new Error(`Tool ${name} returned isError=true: ${text}`);
  }
  return resp.result;
}

async function main() {
  console.log("=== MCP initialize ===");
  const init = await callRPC(1, "initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "test-full", version: "1.0.0" },
  });
  console.log("Server info:", init.result.serverInfo);

  console.log("\n=== tools/list ===");
  const list = await callRPC(2, "tools/list", {});
  const tools = list.result.tools || [];
  console.log("Tools:", tools.map((t) => t.name).join(", "));

  // Basic invariants: all implemented tools present
  const expectedTools = [
    "vault_get_name",
    "vault_list_files",
    "vault_list_markdown",
    "vault_list_folders",
    "file_read",
    "file_read_cached",
    "file_write",
    "file_append",
    "file_rename",
    "file_delete",
    "folder_create",
    "tags_list",
    "tags_get_notes",
    "backlinks_get",
    "links_get_outgoing",
    "metadata_get",
    "search",
    "active_file_get",
    "commands_list",
    "command_execute",
  ];
  for (const name of expectedTools) {
    if (!tools.find((t) => t.name === name)) {
      throw new Error(`Expected tool missing from tools/list: ${name}`);
    }
  }

  console.log("\n=== vault_* tools ===");
  const vaultName = await callTool(10, "vault_get_name");
  console.log("vault_get_name:", vaultName.content[0].text.trim());

  const listMarkdown = await callTool(11, "vault_list_markdown", {});
  console.log("vault_list_markdown count:", JSON.parse(listMarkdown.content[0].text).length);

  const listFolders = await callTool(12, "vault_list_folders", {});
  console.log("vault_list_folders:", listFolders.content[0].text.trim());

  console.log("\n=== file_* happy paths ===");
  // Create a scratch folder to keep test noise contained (idempotent)
  {
    const resp = await callRPC(20, "tools/call", {
      name: "folder_create",
      arguments: { path: "MCP Tests" },
    });
    if (resp.result?.isError) {
      const msg = resp.result.content?.[0]?.text || "";
      // Treat "already exists" as success so the test is repeatable.
      if (!/already exists/i.test(msg)) {
        throw new Error(`folder_create failed: ${msg}`);
      }
    }
  }

  // Create and overwrite
  const testPath = "MCP Tests/Test Note.md";
  await callTool(21, "file_write", { path: testPath, content: "# Test\nFirst line.\n" });
  await callTool(22, "file_append", { path: testPath, content: "Appended.\n" });
  const read = await callTool(23, "file_read", { path: testPath });
  console.log("file_read length:", read.content[0].text.length);

  // Rename, then cached read
  const renamedPath = "MCP Tests/Test Note Renamed.md";
  await callTool(24, "file_rename", { path: testPath, newPath: renamedPath });
  const cached = await callTool(25, "file_read_cached", { path: renamedPath });
  console.log("file_read_cached length:", cached.content[0].text.length);

  // Delete
  await callTool(26, "file_delete", { path: renamedPath });

  console.log("\n=== file_* error cases ===");
  const badRead = await post({
    jsonrpc: "2.0",
    id: 30,
    method: "tools/call",
    params: { name: "file_read", arguments: { path: "does-not-exist.md" } },
  });
  if (!badRead.ok) throw new Error("Unexpected HTTP error for bad file_read");
  if (!badRead.data?.result?.isError) {
    throw new Error("Expected isError=true for file_read on missing file");
  }
  console.log("file_read on missing file correctly returned isError=true");

  console.log("\n=== tags / backlinks / links / metadata ===");
  const tagsList = await callTool(40, "tags_list", {});
  console.log("tags_list keys:", Object.keys(JSON.parse(tagsList.content[0].text)).length);

  const backlinks = await callTool(41, "backlinks_get", { path: "Welcome.md" });
  console.log("backlinks_get for Welcome.md:", backlinks.content[0].text.trim());

  const outgoing = await callTool(42, "links_get_outgoing", { path: "Welcome.md" });
  console.log("links_get_outgoing for Welcome.md:", outgoing.content[0].text.trim());

  const metadata = await callTool(43, "metadata_get", { path: "Welcome.md" });
  console.log("metadata_get for Welcome.md:", metadata.content[0].text.trim());

  console.log("\n=== search ===");
  const searchOk = await callTool(50, "search", { query: "Welcome", contextLength: 20 });
  console.log("search results:", searchOk.content[0].text.trim());

  const searchBad = await post({
    jsonrpc: "2.0",
    id: 51,
    method: "tools/call",
    params: { name: "search", arguments: { query: "" } },
  });
  if (!searchBad.data?.result?.isError) {
    throw new Error("Expected isError=true for search with empty query");
  }
  console.log("search with empty query correctly returned isError=true");

  console.log("\n=== workspace / commands ===");
  const active = await callTool(60, "active_file_get", {});
  console.log("active_file_get:", active.content[0].text.trim());

  const cmds = await callTool(61, "commands_list", {});
  const commands = JSON.parse(cmds.content[0].text);
  console.log("commands_list count:", commands.length);

  // command_execute negative case
  const badCmd = await post({
    jsonrpc: "2.0",
    id: 62,
    method: "tools/call",
    params: { name: "command_execute", arguments: { commandId: "nonexistent-command-id" } },
  });
  if (!badCmd.data?.result?.isError) {
    throw new Error("Expected isError=true for command_execute with bad ID");
  }
  console.log("command_execute with bad ID correctly returned isError=true");

  console.log("\n=== protocol-level errors ===");
  const unknownTool = await post({
    jsonrpc: "2.0",
    id: 70,
    method: "tools/call",
    params: { name: "not_a_real_tool", arguments: {} },
  });
  if (!unknownTool.data?.error || unknownTool.data.error.code !== -32602) {
    throw new Error("Expected protocol error -32602 for unknown tool");
  }
  console.log("Unknown tool correctly returned JSON-RPC error -32602");

  console.log("\nAll comprehensive MCP tests passed.");
}

main().catch((e) => {
  if (e.cause?.code === "ECONNREFUSED") {
    console.error("Connection refused. Is Obsidian running with the Test Vault open and the MCP plugin enabled?");
  } else {
    console.error(e);
  }
  process.exit(1);
});

