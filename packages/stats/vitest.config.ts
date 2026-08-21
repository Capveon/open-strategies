import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    isolate: true,
  },
  resolve: {
    alias: {
      "@open-strategies/core": resolve(root, "../core/src/index.ts"),
    },
  },
});
