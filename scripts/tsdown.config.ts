import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    run: "./start-with-tunnel.ts"
  },
  shims: true,
  tsconfig: "../tsconfig.json",
  outDir: "tunnel",
  deps: {
    neverBundle: ["ws"],
    alwaysBundle: [/^@x(?:\/.*)?$/]
  }
});
