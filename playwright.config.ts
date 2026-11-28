import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  reporter: "list",
  fullyParallel: true,
  workers: "50%",
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:4173", serviceWorkers: "block" },
  webServer: {
    command: "node tests/server.mjs",
    url: "http://127.0.0.1:4173/wordgenerator/",
    reuseExistingServer: false,
  },
});
