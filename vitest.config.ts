import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [
          cloudflareTest({
            wrangler: { configPath: "./wrangler.toml" },
            // Tests live in 2100 on a fake clock, so real alarms never fire by themselves.
            miniflare: { bindings: { LAUNCH_AT: "2100-01-01T00:00:00Z", ADMIN_TOKEN: "test-admin-token-0123456789", ADMIN_PASSWORD: "test-password-0123" } },
          }),
        ],
        test: { name: "worker", include: ["test/*.test.ts"] },
      },
      { test: { name: "page", include: ["test/page/*.test.tsx"], environment: "happy-dom" } },
    ],
  },
});
