import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite ships a WASM Postgres that must be loaded from node_modules, not bundled.
  serverExternalPackages: ["@electric-sql/pglite"],
  poweredByHeader: false,
  // Stops `next dev` from writing an AGENTS.md file into the repo.
  agentRules: false,
  // No other site may show the consent page in a frame and trick people into pressing Allow.
  headers: async () => [
    {
      source: "/oauth/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      ],
    },
  ],
};

export default config;
