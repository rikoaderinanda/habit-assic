import { defineConfig, devices } from "@playwright/test";

import {
  API_PROJECT,
  BASE_URL,
  KEYS_DIR,
  MINTER_PROJECT,
  REPO_ROOT,
  TIME_ZONE,
  databaseUrl,
} from "./support/env";

/**
 * End-to-end tests against the real stack: the ASP.NET Core API (Production mode) serving the built
 * SPA on :5180, backed by the local PostgreSQL in E2E_DATABASE_URL. Fixtures are created by
 * global-setup and removed by global-teardown. See docs/TESTING.md.
 *
 * The web server command first writes the Data Protection key ring that the session minter also
 * uses, then builds the SPA into wwwroot and starts the API.
 */
const quote = (p: string) => `"${p}"`;

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: "test-results",
  globalSetup: "./global-setup.ts",
  globalTeardown: "./global-teardown.ts",
  // Specs share one database: keep them serial so counts and assertions are stable.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: BASE_URL,
    locale: "id-ID",
    timezoneId: TIME_ZONE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "desktop",
      // Data-changing and heavier flows run once, on desktop only (see test.skip in the specs).
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
    },
    { name: "mobile", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: [
      `dotnet run --project ${quote(MINTER_PROJECT)} -- keys ${quote(KEYS_DIR)}`,
      "npm --prefix frontend run build",
      `dotnet run --project ${quote(API_PROJECT)} --no-launch-profile`,
    ].join(" && "),
    cwd: REPO_ROOT,
    url: `${BASE_URL}/api/health`,
    timeout: 300_000,
    reuseExistingServer: !process.env.CI,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      ASPNETCORE_ENVIRONMENT: "Production",
      ASPNETCORE_URLS: BASE_URL,
      DATABASE_URL: databaseUrl(),
      DATA_PROTECTION_KEYS_PATH: KEYS_DIR,
      APP_TIMEZONE: TIME_ZONE,
      ADMIN_EMAILS: "",
      // The Google round trip is never completed in tests: placeholders are enough to start the
      // challenge (auth.spec.ts checks the redirect to Google, not the login itself).
      AUTH_GOOGLE_ID: "e2e-test-client.apps.googleusercontent.com",
      AUTH_GOOGLE_SECRET: "e2e-placeholder",
    },
  },
});
