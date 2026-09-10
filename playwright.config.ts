import { defineConfig } from '@playwright/test'

/**
 * The tripwire, not the test suite.
 *
 * Day 10 owns the four real flows in SPEC.md §6. Today this exists for one reason: a bug that
 * blanked the entire app got through typecheck, lint, 400+ tests and a clean production build,
 * because none of those loads the app in a browser. Three more UI days run through that blind
 * spot before day 10.
 *
 * `webServer` starts the real thing — the API and Vite together, exactly as `pnpm dev` does —
 * so the module graph being served is the one a person actually loads.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
