import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/**/*.test.ts"],
    env: { PGLITE_DIR: "memory://", DATABASE_URL: "" },
    hookTimeout: 60_000,
    testTimeout: 20_000,
  },
});
