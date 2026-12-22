import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite ships a WASM Postgres that must be loaded from node_modules, not bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  poweredByHeader: false,
  // Stops `next dev` from writing an AGENTS.md file into the repo.
  agentRules: false,
};

export default config;
