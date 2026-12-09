import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./worker/index.js",
      miniflare: {
        compatibilityDate: "2026-12-05",
        durableObjects: { ROOMS: { className: "BingoRoom", useSQLite: true } },
        bindings: {
          ALLOWED_ORIGINS: "https://bingo.test,http://localhost:8788",
          ALLOW_INSECURE_LOCAL: "true",
        },
      },
    }),
  ],
  test: { include: ["worker/**/*.test.js"], fileParallelism: false },
});
