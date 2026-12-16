import { expect, test, type Page, type TestInfo } from '@playwright/test'

import { LANGUAGE_STORAGE_KEY } from '../client/app/language.ts'
import { THEME_STORAGE_KEY } from '../client/app/theme.ts'
import type { Reconciliation } from '../shared/reconcile/reconcile.ts'
import { expectToolbarRows } from './toolbar-rows.ts'

/**
 * **An account's name never breaks, whatever the reconcile line says** (UX-1 item 7, D-368; seen 2026-10-09, Farsi,
 * dark). The old Alpari account, bound to a login the terminal is not on, carried «تطبیق ممکن نیست · ترمینال روی حساب
 * 53196379 است، نه حساب این ژورنال» in its balance column — and the name, squeezed, broke into four lines mid-word.
 *
 * Measured at the app's **minimum supported width, 640px** (D-368), in both languages and both themes; both projects run
 * it, so both directions. The reconcile answer is stubbed to exactly that refusal: what is under test is the row's
 * layout, not the terminal.
 */

const NAME = 'Alpari-MT5-Demo-53080421'
const MISMATCH: Reconciliation = { state: 'unavailable', unavailable: { reason: 'binding', binding: 'mismatched', terminal_login: 53_196_379 } }

const PROJECT_SLOT: Readonly<Record<string, number>> = { e2e: 0, 'e2e-rtl': 1 }
let sequence = 0
function loginFor(info: TestInfo): number {
  const slot = PROJECT_SLOT[info.project.name] ?? 0
  return 66_000_000 + slot * 1_000_000 + info.workerIndex * 10_000 + (sequence += 1)
}

test.use({ viewport: { width: 640, height: 720 } })

async function openAccounts(page: Page, info: TestInfo, language: 'en' | 'fa', theme: 'dark' | 'light'): Promise<void> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name: NAME, account_type: 'DEMO', broker: 'Alpari', currency: 'USD', opened_on: '2026-09-01',
      initial_balance_minor: 1_000_000, risk_pct_max_bp: null, rr_min_hundredths: null, mt5_account_number: loginFor(info),
    },
  })
  expect(response.ok(), await response.text()).toBe(true)
  await page.route('**/api/terminal/reconciliation*', (route) => route.fulfill({ json: MISMATCH }))
  await page.addInitScript(
    ([languageKey, themeKey, values]) => {
      window.localStorage.setItem(languageKey, values[0])
      window.localStorage.setItem(themeKey, values[1])
    },
    [LANGUAGE_STORAGE_KEY, THEME_STORAGE_KEY, [language, theme]] as const,
  )
  await page.goto('/#/accounts')
}

for (const language of ['en', 'fa'] as const) {
  for (const theme of ['dark', 'light'] as const) {
    test(`the name stays on one line and the reconcile line gets its own, at 640px (${language}, ${theme})`, async ({ page }, info) => {
      await openAccounts(page, info, language, theme)
      const row = page.locator('li').filter({ has: page.locator('[data-reconcile="unavailable"]') }).last()
      const name = row.locator('[data-account-name]')
      await expect(name).toHaveText(NAME)
      await expect(row.locator('[data-reconcile]')).toBeVisible()

      const geometry = await row.evaluate((item) => {
        const nameBox = item.querySelector('[data-account-name]')?.getBoundingClientRect()
        const line = item.querySelector('[data-account-reconcile]')?.getBoundingClientRect()
        const fontSize = parseFloat(getComputedStyle(item.querySelector('[data-account-name]') ?? item).fontSize)
        return { name: nameBox, line, row: item.getBoundingClientRect(), fontSize }
      })
      expect(geometry.name).toBeDefined()
      expect(geometry.line).toBeDefined()
      /** One line: no taller than one line of its own type (line-height is 1.25–1.5 of it), never two. */
      expect(geometry.name?.height ?? 0).toBeLessThan(geometry.fontSize * 2)
      /** The reconcile line is under the name, not beside it, and spans the row. */
      expect(geometry.line?.top ?? 0).toBeGreaterThanOrEqual(geometry.name?.bottom ?? Infinity)
      expect(geometry.line?.width ?? 0).toBeGreaterThan(geometry.row.width * 0.8)
      /** And nothing scrolls sideways at the minimum width. */
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640)
    })
  }
}

/**
 * **The page's own two presses take a row of their own in a narrow window** (UX-14 item 3, D-1199): at 390 px the archive
 * icon and «حساب جدید» went 69 px past the window in English, 33 in Farsi. Under the bar's row there, on it at 1280 — in
 * both languages, and both projects run it, so both directions.
 */
for (const language of ['en', 'fa'] as const) {
  test(`at 390 px its presses sit on a row under the bar's, at 1280 on the bar's, never a sideways scroll (${language})`, async ({ page }, info) => {
    const presses = [page.locator('[data-toolbar] [data-archived-link]'), page.locator('[data-toolbar] [data-account-new]')]
    await page.setViewportSize({ width: 390, height: 800 })
    await openAccounts(page, info, language, 'dark')
    await expectToolbarRows(page, presses, 'below')
    await page.setViewportSize({ width: 1280, height: 800 })
    await expectToolbarRows(page, presses, 'same')
  })
}
