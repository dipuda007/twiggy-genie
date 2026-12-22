import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    // Set TEST_DATABASE_URL to run the same tests against a real Postgres server.
    env: { PGLITE_DIR: "memory://", DATABASE_URL: process.env.TEST_DATABASE_URL ?? "" },
    hookTimeout: 60_000,
    testTimeout: 20_000,
  },
});
