import esbuild from "esbuild";
import process from "process";
import builtins from "builtin-modules";

const banner = `/*
Obsidian MCP Server - built with esbuild
*/`;

const prod = process.argv[2] === "production";

esbuild
  .build({
    banner: { js: banner },
    entryPoints: ["src/main.ts"],
    bundle: true,
    platform: "node",
    external: ["obsidian", "electron", ...builtins],
    format: "cjs",
    target: "es2020",
    logLevel: "info",
    sourcemap: prod ? false : "inline",
    treeShaking: true,
    outfile: "main.js",
  })
  .catch(() => process.exit(1));
