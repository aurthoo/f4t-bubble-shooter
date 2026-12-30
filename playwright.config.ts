import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    {
      name: "webkit",
      use: { browserName: "webkit" },
      testMatch: /e2e\/(mobile-touch|multiplayer)\.spec\.js$/,
    },
  ],
  webServer: {
    command:
      "pnpm build && mkdir -p dist/e2e && cp e2e/harness.html e2e/mock-parent.html dist/e2e/ && npx http-server dist -p 4173 -c-1",
    url: "http://localhost:4173/e2e/harness.html",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
