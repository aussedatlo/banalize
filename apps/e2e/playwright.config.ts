import { defineConfig, devices } from "@playwright/test";

import { UI_URL } from "./utils/config";
import { COVERAGE_ENABLED } from "./utils/coverage";

/**
 * Specs that assert a page-wide empty state, so they can't share the core with
 * other specs. They run after the parallel project, against a core every other
 * test has cleaned up after.
 */
const ISOLATED_SPECS = [
  "**/configs/crud.spec.ts",
  "**/notifications/crud.spec.ts",
];

/**
 * Drives the real UI (served by Caddy) which proxies /api to the real core —
 * a full UI+core end-to-end stack brought up by start-servers.sh on the
 * dedicated test ports 6042 (core) / 6043 (UI).
 */
export default defineConfig({
  testDir: "./cases",
  testMatch: "**/*.spec.ts",
  // Coverage hooks clear/merge the raw V8 data around the run (COVERAGE=1 only).
  globalSetup: COVERAGE_ENABLED
    ? "./utils/coverage-global-setup.ts"
    : undefined,
  globalTeardown: COVERAGE_ENABLED
    ? "./utils/coverage-global-teardown.ts"
    : undefined,
  // Specs share one core but each uses its own config, log file and IPs, and
  // only cleans up what it created, so they run in parallel.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 3 : 4,
  reporter: process.env.CI ? "github" : "html",
  use: {
    baseURL: UI_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: ISOLATED_SPECS,
    },
    {
      name: "chromium-isolated",
      use: { ...devices["Desktop Chrome"] },
      testMatch: ISOLATED_SPECS,
      // Tests inside an isolated file share its empty-state assumption, so
      // they run in order (the files themselves still run side by side).
      fullyParallel: false,
      dependencies: ["chromium"],
    },
  ],
  webServer: {
    command: "./start-servers.sh",
    // UI only starts once core is healthy (depends_on), so a single readiness
    // check on the UI implies the whole stack is up.
    url: UI_URL,
    reuseExistingServer: !process.env.CI,
    // The first run builds both Docker images, which can take a while
    // (notably the Rust core build on a cold CI runner).
    timeout: 600_000,
    // Give start-servers.sh's trap time to `docker compose down` the stack.
    gracefulShutdown: { signal: "SIGTERM", timeout: 30_000 },
    stdout: "pipe",
    stderr: "pipe",
  },
});
