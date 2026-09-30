import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "alp-graph-test-"));

export default defineConfig({
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    fileParallelism: false,
    maxWorkers: 1,
    pool: "forks",
    env: {
      DATA_DIR: dataDir,
      OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY ?? "test-key",
    },
  },
  resolve: {
    alias: {
      "@": root,
    },
  },
});
