import { defineConfig } from "tsup";

export default defineConfig({
  entry: { cli: "src/index.ts" },
  format: ["esm"],
  target: "node18",
  platform: "node",
  outDir: "dist",
  outExtension: () => ({ js: ".mjs" }),
  clean: true,
  bundle: true,
  minify: true,
  splitting: false,
  sourcemap: false,
  noExternal: ["@agentrecap/shared", "@clack/prompts", "picocolors", "zod", "fzstd"],
  external: ["node:sqlite", "sql.js"],
  banner: {
    js: "#!/usr/bin/env node",
  },
});
