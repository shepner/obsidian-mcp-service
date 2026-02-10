import http from "http";
import url from "url";

const ALLOWED_ORIGINS = [
  "http://localhost",
  "http://127.0.0.1",
  "cursor://",
  "vscode://",
];

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  return ALLOWED_ORIGINS.some(
    (allowed) => origin === allowed || origin.startsWith(allowed + ":")
  );
}

export interface MCPServerOptions {
  port: number;
  protocolVersion: string;
  serverName: string;
  serverVersion: string;
  tools: ToolDef[];
  /**
   * If true and apiKey is non-empty, all requests must provide the key.
   */
  requireApiKey?: boolean;
  /**
   * Shared secret used for simple bearer / query auth.
   */
  apiKey?: string;
}

export interface ToolDef {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties?: Record<string, { type: string; description?: string }>;
    required?: string[];
  };
}

export type ToolHandler = (
  args: Record<string, unknown>
) => Promise<{ content: Array<{ type: "text"; text: string }>; isError?: boolean }>;

export interface ToolDefWithHandler extends ToolDef {
  handler: ToolHandler;
}

export class MCPServer {
  private server: http.Server | null = null;
  private options: MCPServerOptions & { tools: ToolDefWithHandler[] };
  private sseClients: Set<http.ServerResponse> = new Set();

  constructor(options: MCPServerOptions & { tools: ToolDefWithHandler[] }) {
    this.options = options;
  }

  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => this.handleRequest(req, res));
      this.server.listen(this.options.port, "127.0.0.1", () => {
        resolve();
      });
      this.server.on("error", reject);
    });
  }

  stop(): void {
    if (this.server) {
      this.sseClients.forEach((res) => {
        try {
          res.end();
        } catch (_) {}
      });
      this.sseClients.clear();
      this.server.close();
      this.server = null;
    }
  }

  private sendSSE(res: http.ServerResponse, event: string, data: string): void {
    res.write(`event: ${event}\n`);
    res.write(`data: ${data}\n\n`);
  }

  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const parsed = url.parse(req.url ?? "", true);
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

    // For compatibility with both legacy SSE and newer streamable HTTP
    // clients, accept POSTs on any path and route them to the MCP handler.
    if (method === "POST") {
      this.handlePost(req, res);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }

  private isAuthorized(req: http.IncomingMessage, parsed: url.UrlWithParsedQuery): boolean {
    if (!this.options.requireApiKey || !this.options.apiKey) {
      return true;
    }

    const expected = this.options.apiKey;
    const auth = req.headers["authorization"];
    if (auth && auth === `Bearer ${expected}`) return true;

    const q = parsed.query as Record<string, unknown>;
    const fromQuery =
      (q["apiKey"] as string | undefined) ||
      (q["api_key"] as string | undefined) ||
      (q["apikey"] as string | undefined);
    if (fromQuery && fromQuery === expected) return true;

    return false;
  }

  private handleSSE(req: http.IncomingMessage, res: http.ServerResponse): void {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    this.sseClients.add(res);
    req.on("close", () => this.sseClients.delete(res));

    // Preserve any query string (e.g. ?apiKey=...) when advertising the
    // POST endpoint so that clients that include secrets in the URL
    // continue to be authorized on subsequent POSTs.
    const parsed = url.parse(req.url ?? "", false);
    const search = parsed.search ?? "";
    const baseUrl = `http://127.0.0.1:${this.options.port}`;
    this.sendSSE(res, "endpoint", JSON.stringify(`${baseUrl}/message${search}`));
  }

  private async handlePost(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
    }
    let msg: { jsonrpc?: string; id?: number | string; method?: string; params?: unknown };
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
          error: { code: -32600, message: "Invalid Request" },
        })
      );
      return;
    }

    const id = msg.id;
    const method = msg.method;
    const params = (msg.params ?? {}) as Record<string, unknown>;

    if (method === "initialize") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: this.options.protocolVersion,
            capabilities: {
              tools: { listChanged: true },
            },
            serverInfo: {
              name: this.options.serverName,
              version: this.options.serverVersion,
            },
          },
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
        inputSchema: t.inputSchema,
      }));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id,
          result: { tools },
        })
      );
      return;
    }

    if (method === "tools/call") {
      const name = params.name as string;
      const args = (params.arguments as Record<string, unknown>) ?? {};
      const tool = this.options.tools.find((t) => t.name === name);
      if (!tool || !("handler" in tool)) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            error: { code: -32602, message: `Unknown tool: ${name}` },
          })
        );
        return;
      }
      try {
        const result = await (tool as ToolDefWithHandler).handler(args);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: {
              content: result.content,
              isError: result.isError ?? false,
            },
          })
        );
      } catch (err) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text" as const, text: (err as Error).message }],
              isError: true,
            },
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
        error: { code: -32601, message: `Method not found: ${method}` },
      })
    );
  }
}
