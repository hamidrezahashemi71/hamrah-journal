import { defineConfig } from '@playwright/test'

/**
 * **OPT-0 §7(a) — the visual baseline, outside the gate** (scope-warden's cut: 4 routes × 2 themes × 2 languages ×
 * 2 widths, the rest at 1280 dark Farsi). Its own `testDir` and `testMatch`, so `playwright.config.ts` (`testDir: ./e2e`)
 * never runs it; snapshots and results stay under the git-ignored `opt/out/`.
 *
 *     node node_modules/@playwright/test/cli.js test --config opt/visual/playwright.opt.config.ts --update-snapshots   # baseline, at a slice's base
 *     node node_modules/@playwright/test/cli.js test --config opt/visual/playwright.opt.config.ts                      # compare
 */
export default defineConfig({
  testDir: '.',
  testMatch: /\.opt\.ts$/,
  outputDir: '../out/visual-results',
  snapshotPathTemplate: '{testDir}/../out/visual/{arg}{ext}',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  expect: { toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css' } },
  use: { browserName: 'chromium' },
})
