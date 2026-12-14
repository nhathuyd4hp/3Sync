import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    env: { APP_SECRET: Buffer.alloc(32, 7).toString("base64"), TZ: "Asia/Ho_Chi_Minh" },
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
