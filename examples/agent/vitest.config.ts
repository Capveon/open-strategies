import { defineConfig } from "vitest/config";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: { include: ["test/**/*.test.ts"] },
  resolve: {
    alias: {
      "@open-strategies/core": resolve(root, "../../packages/core/src/index.ts"),
      "@open-strategies/stats": resolve(root, "../../packages/stats/src/index.ts"),
    },
  },
});
