import { Plugin, Notice, PluginSettingTab, App, Setting } from "obsidian";
import { MCPServer } from "./mcp-server";
import { createTools } from "./tools";

const DEFAULT_PORT = 27124;
const MCP_PROTOCOL_VERSION = "2024-11-05";

interface ObsidianMCPSettings {
  /**
   * Whether the HTTP/SSE MCP server should be running.
   * Turning the plugin on does NOT start the server; this must be enabled explicitly.
   */
  enabled: boolean;
  port: number;
  requireApiKey: boolean;
  apiKey: string;
}

const DEFAULT_SETTINGS: ObsidianMCPSettings = {
  enabled: false,
  port: DEFAULT_PORT,
  requireApiKey: false,
  apiKey: "",
};

export default class ObsidianMCPServerPlugin extends Plugin {
  private server: MCPServer | null = null;
  settings: ObsidianMCPSettings = { ...DEFAULT_SETTINGS };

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

  private async startServer() {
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
      apiKey: this.settings.apiKey || undefined,
    });
    try {
      await this.server.start();
      console.log(`[Obsidian MCP] Server listening on http://127.0.0.1:${port}`);
      new Notice(
        `Obsidian MCP service running on port ${port}. Add to Cursor: "url": "http://127.0.0.1:${port}/sse"`,
      );
    } catch (e) {
      console.error("[Obsidian MCP] Failed to start server:", e);
      new Notice(`MCP server failed to start: ${(e as Error).message}`);
      this.server = null;
    }
  }

  private stopServer() {
    if (this.server) {
      this.server.stop();
      this.server = null;
      console.log("[Obsidian MCP] Server stopped.");
      new Notice("Obsidian MCP service stopped.");
    }
  }
}

class ObsidianMCPSettingTab extends PluginSettingTab {
  plugin: ObsidianMCPServerPlugin;

  constructor(app: App, plugin: ObsidianMCPServerPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Obsidian MCP Service" });

    new Setting(containerEl)
      .setName("Enable MCP service")
      .setDesc(
        "Start or stop the local HTTP/SSE MCP server. Turning the plugin on does not start the service until this is enabled.",
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.enabled).onChange(async (value) => {
          this.plugin.settings.enabled = value;
          await this.plugin.saveSettings();
          if (value) {
            await this.plugin.startServer();
          } else {
            this.plugin.stopServer();
          }
        }),
      );

    new Setting(containerEl)
      .setName("Port")
      .setDesc(
        "TCP port to listen on. Changing this requires restarting the service (toggle it off and on) or restarting Obsidian.",
      )
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_PORT.toString())
          .setValue(String(this.plugin.settings.port || DEFAULT_PORT))
          .onChange(async (value) => {
            const parsed = Number(value);
            if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 65535) {
              new Notice("Port must be a number between 1 and 65535.");
              return;
            }
            this.plugin.settings.port = parsed;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Require API key")
      .setDesc(
        "If enabled, clients must provide the API key via Authorization header (Bearer) or ?apiKey= query parameter.",
      )
      .addToggle((toggle) =>
        toggle.setValue(this.plugin.settings.requireApiKey).onChange(async (value) => {
          this.plugin.settings.requireApiKey = value;
          await this.plugin.saveSettings();
        }),
      );

    new Setting(containerEl)
      .setName("API key")
      .setDesc(
        "Shared secret for MCP clients. Store it in Cursor’s MCP config and/or pass as ?apiKey=<value> in the URL.",
      )
      .addText((text) =>
        text
          .setPlaceholder("not set")
          .setValue(this.plugin.settings.apiKey || "")
          .onChange(async (value) => {
            this.plugin.settings.apiKey = value.trim();
            await this.plugin.saveSettings();
          }),
      )
      .addButton((button) =>
        button
          .setButtonText("Generate")
          .setCta()
          .onClick(async () => {
            const array = new Uint8Array(16);
            (window.crypto || (window as any).crypto).getRandomValues(array);
            const key = Array.from(array)
              .map((b) => b.toString(16).padStart(2, "0"))
              .join("");
            this.plugin.settings.apiKey = key;
            await this.plugin.saveSettings();
            this.display();
            new Notice("Generated new API key.");
          }),
      );
  }
}
