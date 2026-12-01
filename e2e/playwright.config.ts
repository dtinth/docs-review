import { defineConfig } from '@playwright/test'

// Needs Grist on GRIST_TEST_URL (default http://localhost:8484):
//   docker run -d -p 8484:8484 -e GRIST_IN_SERVICE=true gristlabs/grist
export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  reporter: process.env.CI ? 'github' : 'list',
  use: { trace: 'retain-on-failure', viewport: { width: 1200, height: 800 } },
  webServer: [
    {
      command: 'firebase emulators:start --only auth --project demo-docs-review',
      url: 'http://127.0.0.1:9099/',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'bun serve.ts',
      url: 'http://localhost:4102/health',
      // Always fresh: each run gets a new Grist doc.
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
