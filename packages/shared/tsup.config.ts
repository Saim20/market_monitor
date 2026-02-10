import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: false,
  treeshake: true,
  noExternal: [],  // Bundle everything since this is a shared lib
  external: [
    // Node.js built-ins
    /^node:/,
    // npm dependencies (not bundled)
    "@supabase/supabase-js",
  ],
});
