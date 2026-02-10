#!/usr/bin/env node
/**
 * Quick test for the Obsidian MCP server.
 * Run with: node test-mcp.mjs
 * Requires: Obsidian open with the vault and Obsidian MCP Server plugin enabled.
 */
const PORT = process.env.MCP_OBSIDIAN_PORT || "27124";
const API_KEY = process.env.MCP_OBSIDIAN_API_KEY || "";
const BASE = `http://127.0.0.1:${PORT}`;

async function post(path, body) {
  const url = new URL(`${BASE}${path}`);
  if (API_KEY) url.searchParams.set("apiKey", API_KEY);
  const res = await fetch(url.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, data: text ? JSON.parse(text) : null };
}

async function main() {
  console.log("1. Initialize...");
  const init = await post("/message", {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "test", version: "1.0.0" },
    },
  });
  if (!init.ok || init.data?.error) {
    console.error("Initialize failed:", init.data ?? init.status);
    process.exit(1);
  }
  console.log("   Server:", init.data.result.serverInfo);

  console.log("2. List tools...");
  const list = await post("/message", {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {},
  });
  if (!list.ok || list.data?.error) {
    console.error("Tools list failed:", list.data ?? list.status);
    process.exit(1);
  }
  const tools = list.data.result.tools || [];
  console.log("   Tools:", tools.length, tools.map((t) => t.name).join(", "));

  console.log("3. Call vault_get_name...");
  const call = await post("/message", {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "vault_get_name", arguments: {} },
  });
  if (!call.ok || call.data?.error) {
    console.error("Tool call failed:", call.data ?? call.status);
    process.exit(1);
  }
  const content = call.data.result?.content?.[0]?.text;
  console.log("   Result:", content ?? call.data.result);

  console.log("\nAll MCP checks passed.");
}

main().catch((e) => {
  if (e.cause?.code === "ECONNREFUSED") {
    console.error("Connection refused. Is Obsidian running with the vault open and the MCP plugin enabled?");
  } else {
    console.error(e);
  }
  process.exit(1);
});
