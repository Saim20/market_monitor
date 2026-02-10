import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  treeshake: true,
  noExternal: [],  // Bundle workspace deps, but exclude node_modules
  external: [
    // Node.js built-ins
    /^node:/,
    // npm dependencies (not bundled)
    "express",
    "playwright",
    "playwright-core",
    "playwright-extra",
    "puppeteer-extra-plugin-stealth",
    "@google/generative-ai",
  ],
});
